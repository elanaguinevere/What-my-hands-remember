// Shared helpers for the experiment pages. Each page loads this file before its own js/script.js
// and uses the helpers as Exp.something (for example Exp.startCamera, Exp.makeLog).
//
// Why is everything wrapped in (() => { ... })()?
// The experiment scripts declare their own top-level names (const clamp, const log, …).
// Without the wrapper, the names in this file would be global too and clash with them.
// Inside the wrapper they stay private; only window.Exp (at the bottom) is shared.
(() => {
  const $ = id => document.getElementById(id);

  // ---------- Camera ----------

  // Start the webcam on a <video>; sets the explicit width/height the TF.js models need.
  const startCamera = async (video, overlay) => {
    if (!window.isSecureContext) throw namedError('InsecureContext', 'insecure');
    if (!navigator.mediaDevices?.getUserMedia) throw namedError('NotSupportedError', 'no getUserMedia');

    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    video.srcObject = stream;
    await video.play();
    video.width = video.videoWidth;      // without these, the model sees a 0×0 image
    video.height = video.videoHeight;
    if (overlay) {
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
    }
    return stream;
  }

  const namedError = (name, message) => {
    const err = new Error(message);
    err.name = name;
    return err;
  }

  // A camera or model error in plain words
  const cameraMessage = (err) => {
    if (err.name === 'TypeError' && /fetch|network/i.test(err.message)) {
      return 'The model files could not be downloaded (no internet, or the CDN is blocked on this network).';
    }
    const messages = {
      InsecureContext: 'This page is not on https or localhost, so the browser blocks the camera.',
      NotSupportedError: 'This browser has no camera API.',
      NotAllowedError: 'You blocked the camera. Allow it via the camera icon in the address bar.',
      NotFoundError: 'No camera was found.',
      NotReadableError: 'The camera is busy in another app (Zoom, Teams…).',
      OverconstrainedError: 'The camera does not support 640×480.',
      TimeoutError: 'The model took too long to load.'
    };
    return messages[err.name] || `Something went wrong: ${err.name}: ${err.message}`;
  }

  // Reject if a promise takes longer than ms (used for model loading)
  const withTimeout = (promise, ms) => {
    const deadline = new Promise((_, reject) => {
      setTimeout(() => reject(namedError('TimeoutError', `timeout after ${ms} ms`)), ms);
    });
    return Promise.race([promise, deadline]);
  }

  // Detection results per second, over the last 2 seconds.
  // Call fps.tick() for every result, read fps.value.
  const fpsMeter = () => {
    const times = [];
    return {
      tick(now = performance.now()) {
        times.push(now);
        while (now - times[0] > 2000) times.shift();
      },
      get value() {
        const n = times.length;
        return n > 1 ? (n - 1) / ((times[n - 1] - times[0]) / 1000) : 0;
      }
    };
  }

  // ---------- Hand measurements ----------
  // kp = the 21 HandPose keypoints. 0 = wrist, 4 = thumb tip, 8 = index tip, 9 = base of the middle finger.

  // Palm size = wrist → base of the middle finger. Everything is measured in palms,
  // so it doesn't matter how far the hand is from the camera.
  const palmSize = (kp) => Math.hypot(kp[9].x - kp[0].x, kp[9].y - kp[0].y) || 1;

  // 42 numbers for the neural network: the 21 keypoints relative to the wrist, divided by palm size
  const handFeatures = (kp) => {
    const palm = palmSize(kp);
    const features = [];
    for (const point of kp) features.push((point.x - kp[0].x) / palm, (point.y - kp[0].y) / palm);
    return features;
  }

  // Average fingertip → wrist distance in palms: ~0.9 for a fist, ~1.9 for an open hand
  const openness = (kp) => {
    const palm = palmSize(kp);
    const tips = [8, 12, 16, 20];
    return tips.reduce((sum, i) => sum + Math.hypot(kp[i].x - kp[0].x, kp[i].y - kp[0].y) / palm, 0) / 4;
  }

  // Thumb tip ↔ index tip in palms (small = pinching)
  const pinchDistance = (kp) => Math.hypot(kp[4].x - kp[8].x, kp[4].y - kp[8].y) / palmSize(kp);

  // Draw the keypoints on a canvas (the wrist bigger)
  const drawHand = (ctx, kp, color = '#0088FF') => {
    ctx.fillStyle = color;
    kp.forEach((point, i) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, i === 0 ? 8 : 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // ---------- Page helpers ----------

  // A log panel you can only add lines to, + copy to the clipboard
  const makeLog = (el) => {
    return {
      line(text) {
        if (el.dataset.started !== '1') {
          el.textContent = '';   // remove the test plan placeholder
          el.dataset.started = '1';
        }
        el.textContent += text + '\n';
        el.scrollTop = el.scrollHeight;
      },
      copy() {
        return navigator.clipboard.writeText(el.textContent);
      }
    };
  }

  // Connect range sliders to a settings object:
  // <input id="tKey"> + <span id="vKey"> → settings.Key (updated live)
  const bindSliders = (keys, settings) => {
    for (const key of keys) {
      const input = $('t' + key);
      const read = () => {
        settings[key] = parseFloat(input.value);
        $('v' + key).textContent = input.value;
      };
      input.addEventListener('input', read);
      read();
    }
    return settings;
  }

  // ---------- Small maths ----------
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));   // keep v between min and max
  const lerp = (a, b, t) => a + (b - a) * t;                                // t = 0 → a, t = 1 → b
  const median = (list) => {                                                // the middle value after sorting
    const sorted = [...list].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  }

  // The only thing this file makes global
  window.Exp = { $, startCamera, cameraMessage, withTimeout, fpsMeter, palmSize, handFeatures, openness, pinchDistance, drawHand, makeLog, bindSliders, clamp, lerp, median };
})();
