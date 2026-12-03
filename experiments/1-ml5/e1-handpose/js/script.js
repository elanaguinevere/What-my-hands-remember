// E1 · HandPose basics
// Question: can ml5 HandPose track one hand fast and steadily enough to drive the cooking steps?
// Pass: stable tracking at about 20 fps or more.

// ---------- Elements ----------
const video = document.querySelector('#video');
const canvas = document.querySelector('#overlay');
const ctx = canvas.getContext('2d');
const stage = document.querySelector('#stage');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');

// settings
const backendSelect = document.querySelector('#backend');
const modelTypeSelect = document.querySelector('#modelType');
const flippedCheckbox = document.querySelector('#flipped');
const dimCheckbox = document.querySelector('#dim');
const dimSlider = document.querySelector('#dimAmount');
const dimValue = document.querySelector('#dimValue');

// stats
const sBackend = document.querySelector('#sBackend');
const sLoad = document.querySelector('#sLoad');
const sSize = document.querySelector('#sSize');
const sFps = document.querySelector('#sFps');
const sInterval = document.querySelector('#sInterval');
const sFound = document.querySelector('#sFound');
const sJitter = document.querySelector('#sJitter');
const sVerdict = document.querySelector('#sVerdict');

// log
const snapshotBtn = document.querySelector('#snapshot');
const copyBtn = document.querySelector('#copy');
const logBox = document.querySelector('#log');

// Which keypoints connect to each other (the 21 HandPose points)
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],          // thumb
  [0, 5], [5, 6], [6, 7], [7, 8],          // index
  [5, 9], [9, 10], [10, 11], [11, 12],     // middle
  [9, 13], [13, 14], [14, 15], [15, 16],   // ring
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20] // pinky + palm edge
];

// ---------- State ----------
let handPose = null;
let hands = [];
let running = false;

// Measurement data
let resultTimes = [];      // timestamps of each detection result (last 2 s)
let foundFlags = [];       // true/false per result (last 2 s)
let wristHistory = [];     // wrist positions of the last second (for jitter)
let measuring = null;      // collects data during a 10 s measurement

// Dim light: the model must see the darker image too, so in dim mode we feed it
// a canvas with a brightness filter instead of the raw video.
const dimCanvas = document.createElement('canvas');
const dimCtx = dimCanvas.getContext('2d');
let dimLoop = null;

const init = () => {
  startBtn.addEventListener('click', start);

  // Changing backend, model or flipped reloads the model
  for (const select of [backendSelect, modelTypeSelect, flippedCheckbox]) {
    select.addEventListener('change', reloadModel);
  }
  dimCheckbox.addEventListener('change', applyDim);
  dimSlider.addEventListener('input', updateDimSlider);
  snapshotBtn.addEventListener('click', measure);
  copyBtn.addEventListener('click', copyLog);
}

// ---------- 1. Start: camera + model ----------
const start = async () => {
  startBtn.disabled = true;
  try {
    statusText.textContent = 'Asking for camera permission…';
    await startCamera();
    await loadModel();
    running = true;
    draw();
  } catch (err) {
    startBtn.disabled = false;
    statusText.textContent = cameraMessage(err);
    console.error(err);
  }
}

const startCamera = async () => {
  if (!window.isSecureContext) throw new Error('insecure');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
  video.srcObject = stream;
  await video.play();
  // Important: without real width/height attributes, the model sees a 0×0 image and finds nothing
  video.width = video.videoWidth;
  video.height = video.videoHeight;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  sSize.textContent = `${video.videoWidth}×${video.videoHeight}`;
}

const cameraMessage = (err) => {
  const messages = {
    insecure: 'This page is not on https or localhost, so the browser blocks the camera.',
    NotAllowedError: 'You blocked the camera. Allow it via the camera icon in the address bar.',
    NotFoundError: 'No camera was found.',
    NotReadableError: 'The camera is busy in another app (Zoom, Teams…).'
  };
  const key = err.message === 'insecure' ? 'insecure' : err.name;
  return messages[key] || `Something went wrong: ${err.name}: ${err.message}`;
}

// ---------- 2. Model ----------
const loadModel = async () => {
  if (handPose) {
    handPose.detectStop();
    handPose = null;
  }
  hands = [];
  resultTimes = [];
  foundFlags = [];
  wristHistory = [];

  // Switch the TensorFlow backend and WAIT until it's really switched.
  // tf.setBackend returns false if this browser can't run that backend.
  const backend = backendSelect.value;
  if (backend !== 'auto') {
    const before = getBackend();
    let ok = false;
    try {
      ok = await ml5.tf.setBackend(backend);
      await ml5.tf.ready();
    } catch (e) {
      log(`could not force ${backend}: ${e.message}`);
    }
    log(`force ${backend}: ${ok ? 'ok' : 'FAILED'} (was ${before}, now ${getBackend()})`);
  }

  statusText.textContent = 'Loading HandPose…';
  const t0 = performance.now();
  // Without p5.js, ml5 1.4 returns a promise here, so we wait for the model itself
  handPose = await ml5.handPose({
    maxHands: 1,
    flipped: flippedCheckbox.checked,
    modelType: modelTypeSelect.value
  });
  const loadMs = Math.round(performance.now() - t0);

  const actual = getBackend();
  sBackend.textContent = actual;
  sLoad.textContent = `${(loadMs / 1000).toFixed(1)} s`;
  stage.classList.toggle('not-flipped', !flippedCheckbox.checked);
  log(`model loaded · backend ${actual} · model ${modelTypeSelect.value} · flipped ${flippedCheckbox.checked} · ${loadMs} ms`);

  handPose.detectStart(video, gotHands);
  statusText.textContent = 'Show one hand to the camera.';
  snapshotBtn.disabled = false;
}

const reloadModel = async () => {
  if (!running) return;
  dimCheckbox.checked = false;
  applyDim();
  await loadModel();
}

const getBackend = () => {
  try {
    return (ml5.tf && ml5.tf.getBackend()) || 'unknown';
  } catch (e) {
    return 'unknown';
  }
}

// Called by ml5 every time it has a new result
const gotHands = (results) => {
  hands = results;
  const now = performance.now();

  // Keep the last 2 seconds of results (for fps and "hand found %")
  resultTimes.push(now);
  foundFlags.push(results.length > 0);
  while (resultTimes.length && now - resultTimes[0] > 2000) {
    resultTimes.shift();
    foundFlags.shift();
  }

  // Keep the last second of wrist positions (for jitter)
  if (results.length) {
    const wrist = results[0].keypoints[0];
    wristHistory.push({ x: wrist.x, y: wrist.y, t: now });
    while (wristHistory.length && now - wristHistory[0].t > 1000) wristHistory.shift();
  }

  if (measuring) {
    measuring.times.push(now);
    measuring.found += results.length ? 1 : 0;
    measuring.total += 1;
  }
}

// ---------- 3. Drawing + stats, every animation frame ----------
const draw = () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (hands.length) drawHand(hands[0]);
  updateStats();
  requestAnimationFrame(draw);
}

const drawHand = (hand) => {
  const kp = hand.keypoints;

  // bones
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  for (const [a, b] of BONES) {
    ctx.beginPath();
    ctx.moveTo(kp[a].x, kp[a].y);
    ctx.lineTo(kp[b].x, kp[b].y);
    ctx.stroke();
  }

  // keypoints (the wrist bigger and orange)
  kp.forEach((point, i) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, i === 0 ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? '#c4623a' : '#0088FF';
    ctx.fill();
  });

  // label: left/right hand + confidence
  ctx.fillStyle = '#fff';
  ctx.font = '16px sans-serif';
  ctx.fillText(`${hand.handedness} · ${(hand.confidence * 100).toFixed(0)}%`, 12, 24);
}

const updateStats = () => {
  if (!handPose) return;
  const n = resultTimes.length;
  const span = n > 1 ? (resultTimes[n - 1] - resultTimes[0]) / 1000 : 0;   // seconds
  const fps = span > 0 ? (n - 1) / span : 0;
  const interval = fps > 0 ? 1000 / fps : 0;
  const found = n ? foundFlags.filter(Boolean).length / n : 0;

  sFps.textContent = fps ? fps.toFixed(1) : '–';
  sInterval.textContent = interval ? `${interval.toFixed(0)} ms` : '–';
  sFound.textContent = n ? `${Math.round(found * 100)}% of results` : '–';
  sJitter.textContent = jitter();

  if (!fps) {
    sVerdict.textContent = '–';
    sVerdict.className = '';
  } else if (fps >= 20) {
    sVerdict.textContent = 'PASS (≥ 20 fps)';
    sVerdict.className = 'pass';
  } else {
    sVerdict.textContent = 'FAIL (< 20 fps)';
    sVerdict.className = 'fail';
  }
}

// Jitter: how much the wrist moves while you hold your hand still
// (standard deviation in px over the last second)
const jitter = () => {
  if (wristHistory.length < 5) return '–';
  const n = wristHistory.length;
  const meanX = wristHistory.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = wristHistory.reduce((sum, p) => sum + p.y, 0) / n;
  const sd = Math.sqrt(wristHistory.reduce((sum, p) => sum + (p.x - meanX) ** 2 + (p.y - meanY) ** 2, 0) / n);
  return `${sd.toFixed(1)} px (hold still to read it)`;
}

// ---------- 4. 10-second measurement for the log ----------
const measure = () => {
  snapshotBtn.disabled = true;
  measuring = { times: [], found: 0, total: 0 };
  let secondsLeft = 10;
  statusText.textContent = `Measuring… ${secondsLeft}`;

  const timer = setInterval(() => {
    secondsLeft -= 1;
    statusText.textContent = `Measuring… ${secondsLeft}`;
    if (secondsLeft > 0) return;

    clearInterval(timer);
    const result = measuring;
    measuring = null;
    logMeasurement(result);
    statusText.textContent = 'Done. Try again with other settings.';
    snapshotBtn.disabled = false;
  }, 1000);
}

const logMeasurement = (m) => {
  const t = m.times;
  const fps = t.length > 1 ? (t.length - 1) / ((t[t.length - 1] - t[0]) / 1000) : 0;
  const gaps = t.slice(1).map((time, i) => time - t[i]);   // time between two results
  const worstGap = gaps.length ? Math.max(...gaps) : 0;
  const dim = dimCheckbox.checked ? ` · dim ${dimSlider.value}` : '';

  log([
    `measurement · ${new Date().toLocaleTimeString()}`,
    `  backend ${getBackend()} · model ${modelTypeSelect.value} · flipped ${flippedCheckbox.checked}` + dim,
    `  ${fps.toFixed(1)} fps · avg ${fps ? (1000 / fps).toFixed(0) : '–'} ms per result · worst gap ${worstGap.toFixed(0)} ms`,
    `  hand found in ${m.total ? Math.round(m.found / m.total * 100) : 0}% of results · jitter ${jitter()}`,
    `  ${fps >= 20 ? 'PASS' : 'FAIL'}`
  ].join('\n'));
}

// ---------- 5. Dim light ----------
const applyDim = () => {
  const on = dimCheckbox.checked;
  const amount = dimSlider.value;
  dimValue.textContent = amount;
  stage.style.setProperty('--dim', amount);
  stage.classList.toggle('dim', on);
  if (!handPose) return;

  handPose.detectStop();
  cancelAnimationFrame(dimLoop);
  if (on) {
    dimCanvas.width = video.videoWidth;
    dimCanvas.height = video.videoHeight;
    paintDimFrame();
    handPose.detectStart(dimCanvas, gotHands);
  } else {
    handPose.detectStart(video, gotHands);
  }
}

// Copy the video onto dimCanvas, darker, every frame
const paintDimFrame = () => {
  dimCtx.filter = `brightness(${dimSlider.value})`;
  dimCtx.drawImage(video, 0, 0);
  dimLoop = requestAnimationFrame(paintDimFrame);
}

// The slider only changes the darkness; paintDimFrame reads it live, so no restart needed
const updateDimSlider = () => {
  dimValue.textContent = dimSlider.value;
  stage.style.setProperty('--dim', dimSlider.value);
}

// ---------- Log ----------
const log = (line) => {
  if (logBox.dataset.started !== '1') {
    logBox.textContent = '';   // remove the placeholder text
    logBox.dataset.started = '1';
  }
  logBox.textContent += line + '\n';
  logBox.scrollTop = logBox.scrollHeight;
}

const copyLog = () => navigator.clipboard.writeText(logBox.textContent);

init();
