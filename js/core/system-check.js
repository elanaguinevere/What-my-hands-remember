// ============================================================================
// system-check.js — find technical problems before and during the experience
// ============================================================================
//
// Used by the app (main.js, setup step, models.js) and by experiment E9
// (experiments/5-limitations/e9-limitations).
//
// Every check returns the same kind of object:
//
//   { id, label, status, detail, fix }
//
//   status 'ok'    everything fine
//   status 'warn'  tell the visitor, but keep going
//   status 'fail'  this won't work; for camera checks this means: use mouse mode
//   detail         what we found (shown in the setup step and the debug panel)
//   fix            what the visitor (or I) can do about it
// ============================================================================

function result(id, label, status, detail, fix = '') {
  return { id, label, status, detail, fix };
}


// ============================================================================
// PART 1 — Before anything loads (instant, no camera permission needed)
// ============================================================================

export async function staticChecks({ minWidth = 1024, minHeight = 600, libs = {} } = {}) {
  const results = [];

  // 1. https / localhost — browsers only give the camera to "secure" pages
  const address = `${location.protocol}//${location.host}`;
  if (location.protocol === 'file:') {
    results.push(result('secure', 'Served over http(s)', 'fail',
      'Opened as a file (file://): the camera and ES modules are blocked.',
      'Run `npx serve` in the project folder and open the localhost URL.'));
  } else if (!window.isSecureContext) {
    results.push(result('secure', 'Secure context', 'fail',
      `${address} is not https.`,
      'Host on https (the school hosting has a certificate) or use localhost.'));
  } else {
    results.push(result('secure', 'Secure context', 'ok', address));
  }

  // 2. Does the browser have the camera API (getUserMedia) at all?
  const hasCameraApi = !!navigator.mediaDevices?.getUserMedia;
  if (hasCameraApi) {
    results.push(result('camera-api', 'Camera API', 'ok', 'getUserMedia available'));
  } else {
    results.push(result('camera-api', 'Camera API', 'fail',
      'This browser has no getUserMedia.',
      'Mouse mode. Suggest a recent Chrome, Edge or Firefox.'));
  }

  // 3. Is there a camera? (Before permission the camera NAMES are empty, but the COUNT is right.)
  if (hasCameraApi && navigator.mediaDevices.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(device => device.kind === 'videoinput');
      if (cameras.length > 0) {
        results.push(result('camera-count', 'Camera present', 'ok', `${cameras.length} camera(s)`));
      } else {
        results.push(result('camera-count', 'Camera present', 'fail',
          'No camera found.',
          'Mouse mode from the start, with a short note why.'));
      }
    } catch {
      results.push(result('camera-count', 'Camera present', 'warn', 'Could not list devices.'));
    }
  }

  // 4. Has the visitor already allowed or blocked the camera?
  //    (Chrome/Edge can tell us; Firefox and Safari may throw here.)
  try {
    const permission = await navigator.permissions.query({ name: 'camera' });
    let status = 'warn';
    let fix = '';
    if (permission.state === 'granted') {
      status = 'ok';
    } else if (permission.state === 'prompt') {
      status = 'ok';
      fix = 'Explain why before the browser asks.';
    } else if (permission.state === 'denied') {
      status = 'fail';
      fix = 'Show how to unblock it (camera icon in the address bar), offer mouse mode.';
    }
    results.push(result('camera-permission', 'Camera permission', status, permission.state, fix));
  } catch {
    results.push(result('camera-permission', 'Camera permission', 'ok',
      'unknown until asked (browser has no permission query)'));
  }

  // 5. GPU: decides how fast the models run.
  //    Measured in E1: WebGPU ≈ 50 fps, WebGL ≈ 22 fps, CPU ≈ 0.5 fps.
  let hasWebGpu = false;
  let hasWebGl2 = false;
  let renderer = '';   // name of the graphics card, if the browser tells us
  try {
    hasWebGpu = !!(navigator.gpu && await navigator.gpu.requestAdapter());
  } catch { /* not available */ }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    hasWebGl2 = !!gl;
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info');
    renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();   // free this test context again
  } catch { /* not available */ }

  // "Software" renderers pretend to be a GPU but run on the CPU (very slow)
  const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(renderer);
  const rendererText = renderer ? ' · ' + renderer : '';
  if (hasWebGpu) {
    results.push(result('gpu', 'GPU for the models', 'ok', `WebGPU${rendererText}`));
  } else if (hasWebGl2 && !isSoftwareGl) {
    results.push(result('gpu', 'GPU for the models', 'warn',
      `WebGL only${rendererText} (≈ 20 fps in E1)`,
      'Use HandPose "lite" and detect a bit less often.'));
  } else {
    results.push(result('gpu', 'GPU for the models', 'fail',
      isSoftwareGl ? `Software rendering (${renderer})` : 'No WebGPU or WebGL2',
      'TF.js falls back to CPU (0.5 fps in E1): offer mouse mode, or turn on hardware acceleration in the browser settings.'));
  }

  // 6. Processor cores and memory (not every browser reports these; 0 = unknown)
  const cores = navigator.hardwareConcurrency || 0;
  const memoryGb = navigator.deviceMemory || 0;
  const fewCores = cores > 0 && cores < 4;
  const littleMemory = memoryGb > 0 && memoryGb < 4;
  results.push(result('hardware', 'Processor / memory',
    (fewCores || littleMemory) ? 'warn' : 'ok',
    `${cores || '?'} cores · ${memoryGb ? memoryGb + ' GB+' : '? GB'} memory`,
    fewCores ? 'Load one model at a time and unload the previous one.' : ''));

  // 7. Screen size: this is a desktop experience
  const width = innerWidth;
  const height = innerHeight;
  if (width >= minWidth && height >= minHeight) {
    results.push(result('screen', 'Screen size', 'ok', `${width} × ${height}`));
  } else {
    results.push(result('screen', 'Screen size', 'warn',
      `${width} × ${height} (made for ≥ ${minWidth} × ${minHeight})`,
      'Show "best on a laptop or desktop" with a "continue anyway" button.'));
  }

  // 8. Reduced motion (an accessibility setting): use calmer animations
  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion) {
    results.push(result('motion', 'Reduced motion', 'warn',
      'Visitor prefers reduced motion',
      'gsap.matchMedia → shorter, calmer tweens (see E7).'));
  } else {
    results.push(result('motion', 'Reduced motion', 'ok', 'no preference'));
  }

  // 9. Libraries (GSAP + plugins). ml5 is checked later, because it only loads after "Use my camera".
  for (const [name, loaded] of Object.entries(libs)) {
    if (loaded) {
      results.push(result('lib-' + name, name, 'ok', 'loaded'));
    } else {
      results.push(result('lib-' + name, name, 'fail', 'did not load',
        name === 'gsap' ? 'Show the static text version of the story.' : 'Skip that effect, keep the story going.'));
    }
  }

  return results;
}


// ============================================================================
// PART 2 — While the camera runs
// ============================================================================

// ---------- Light ----------
// We draw the video frame onto a tiny 32 × 24 canvas and average the pixels.
// That's fast enough to do twice per second.
const LIGHT_W = 32;
const LIGHT_H = 24;
const lightCanvas = document.createElement('canvas');
lightCanvas.width = LIGHT_W;
lightCanvas.height = LIGHT_H;
const lightContext = lightCanvas.getContext('2d', { willReadFrequently: true });

// Returns { avg, status, detail, fix } — avg is the brightness, 0 (black) to 255 (white)
export function measureLight(video) {
  if (!video.videoWidth) return null;   // the video isn't playing yet

  lightContext.drawImage(video, 0, 0, LIGHT_W, LIGHT_H);
  const pixels = lightContext.getImageData(0, 0, LIGHT_W, LIGHT_H).data;   // [r, g, b, a, r, g, b, a, …]

  let total = 0;
  let centreTotal = 0, centreCount = 0;   // the middle of the image (where the visitor is)
  let edgeTotal = 0, edgeCount = 0;       // the rest (where a bright window would be)

  for (let y = 0; y < LIGHT_H; y++) {
    for (let x = 0; x < LIGHT_W; x++) {
      const i = (y * LIGHT_W + x) * 4;   // 4 numbers per pixel
      // Perceived brightness: our eyes are most sensitive to green, least to blue
      const brightness = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      total += brightness;

      const inCentre = x > 8 && x < 24 && y > 6 && y < 18;
      if (inCentre) { centreTotal += brightness; centreCount++; }
      else          { edgeTotal += brightness;   edgeCount++; }
    }
  }

  const avg = total / (LIGHT_W * LIGHT_H);
  const centre = centreTotal / centreCount;
  const edge = edgeTotal / edgeCount;

  let status = 'ok';
  let detail = `brightness ${avg.toFixed(0)}/255`;
  let fix = '';
  if (avg < 50) {
    status = 'warn'; detail += ' · too dark';
    fix = 'Turn on a light in front of you (not behind you).';
  } else if (avg > 225) {
    status = 'warn'; detail += ' · overexposed';
    fix = 'Too much light straight into the camera.';
  } else if (edge - centre > 60) {
    // Edges much brighter than the middle: probably a window behind the visitor
    status = 'warn'; detail += ' · backlit (window behind you?)';
    fix = 'Turn so the light falls on your hands, not into the camera.';
  }
  return { avg, status, detail, fix };
}

// ---------- Hand framing: too far, too close, or cut off at the edge ----------
const WRIST = 0;
const MIDDLE_FINGER_BASE = 9;

export function checkHandFraming(hand, width, height) {
  if (!hand) {
    return result('framing', 'Hand', 'warn', 'no hand seen', 'Hold your hand up in front of the camera.');
  }
  const keypoints = hand.keypoints;
  const wrist = keypoints[WRIST];
  const middleBase = keypoints[MIDDLE_FINGER_BASE];
  const palmPx = Math.hypot(middleBase.x - wrist.x, middleBase.y - wrist.y);

  // Is any keypoint within 3% of the image border?
  const margin = 0.03;
  const atEdge = keypoints.some(point =>
    point.x < width * margin || point.x > width * (1 - margin) ||
    point.y < height * margin || point.y > height * (1 - margin));

  if (palmPx < 30)  return result('framing', 'Hand', 'warn', `palm ${palmPx.toFixed(0)} px · too far`, 'Come a bit closer.');
  if (palmPx > 170) return result('framing', 'Hand', 'warn', `palm ${palmPx.toFixed(0)} px · too close`, 'Move your hand a bit back.');
  if (atEdge)       return result('framing', 'Hand', 'warn', 'partly outside the image', 'Keep your hand in the middle.');
  return result('framing', 'Hand', 'ok', `palm ${palmPx.toFixed(0)} px · confidence ${(hand.confidence ?? 0).toFixed(2)}`);
}

// ---------- Detection speed (E1: below 20 fps it feels laggy) ----------
export function fpsVerdict(fps) {
  const text = `${fps.toFixed(1)} fps`;
  if (fps >= 20) return result('fps', 'Detection speed', 'ok', text);
  if (fps >= 10) return result('fps', 'Detection speed', 'warn', `${text} · laggy`, 'Switch to the lite model, close other tabs, plug in the laptop.');
  return result('fps', 'Detection speed', 'fail', `${text} · too slow to play`, 'Offer mouse mode.');
}

// ---------- Which TF.js backend ml5 ended up with ('webgpu' | 'webgl' | 'cpu') ----------
export function backendCheck() {
  let backend = '';
  try {
    backend = window.ml5?.tf?.getBackend?.() || '';
  } catch { /* ml5 not loaded */ }

  if (!backend) return result('backend', 'TF.js backend', 'warn', 'unknown (ml5 not loaded yet)');
  if (backend === 'cpu') return result('backend', 'TF.js backend', 'fail', backend, 'CPU only: way too slow. Offer mouse mode.');
  return result('backend', 'TF.js backend', 'ok', backend, '');
}

// ---------- Notice when the camera disappears (unplugged, taken by another app, revoked) ----------
export function watchCamera(stream, onLost) {
  for (const track of stream.getVideoTracks()) {
    track.addEventListener('ended', () => onLost('ended'));
    track.addEventListener('mute', () => onLost('muted'));
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter(device => device.kind === 'videoinput');
    if (cameras.length === 0) onLost('unplugged');
  });
}


// ============================================================================
// PART 3 — Loading helpers
// ============================================================================

// An Error with a specific name (explainError() below looks at the name)
function namedError(name, message) {
  const err = new Error(message);
  err.name = name;
  return err;
}

// Load a classic <script> only when it's needed.
// (ml5 is 4.5 MB and only needed when the visitor picks the camera.)
export function loadScript(src, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const absoluteUrl = new URL(src, document.baseURI).href;
    const alreadyLoaded = [...document.scripts].some(script => script.src === absoluteUrl);
    if (alreadyLoaded) return resolve();

    const script = document.createElement('script');
    const timer = setTimeout(() => {
      reject(namedError('TimeoutError', `${src} took longer than ${timeoutMs / 1000} s`));
    }, timeoutMs);

    script.src = src;
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(namedError('NetworkError', `could not load ${src}`));
    };
    document.head.appendChild(script);
  });
}

// Give a promise a deadline: whichever finishes first wins (Promise.race).
// Used for model loading, which can hang on a slow connection.
export function withTimeout(promise, ms, what = 'loading') {
  const deadline = new Promise((_, reject) => {
    setTimeout(() => reject(namedError('TimeoutError', `${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, deadline]);
}

// ---------- Turn a camera / model error into a sentence for the visitor ----------
const ERROR_MESSAGES = {
  InsecureContext:      'This page isn\'t on a secure connection, so your browser blocks the camera.',
  NotAllowedError:      'The camera is blocked. You can allow it with the camera icon in the address bar, or continue with your mouse.',
  NotFoundError:        'No camera was found. You can continue with your mouse.',
  NotReadableError:     'Your camera is busy in another app (Zoom, Teams…). Close it and try again, or continue with your mouse.',
  OverconstrainedError: 'Your camera doesn\'t support the needed size.',
  NotSupportedError:    'This browser can\'t use the camera. Try a recent Chrome, Edge or Firefox.',
  TimeoutError:         'Loading took too long. Your connection or computer may be slow.',
  NetworkError:         'Part of the site (the hand or face model) could not be downloaded. Check your connection, or continue with your mouse.'
};
const FALLBACK_MESSAGE = 'Something went wrong with the camera. You can continue with your mouse.';

export function explainError(err) {
  // The model weights are downloaded from a CDN; a failed download shows up as a TypeError
  if (err?.name === 'TypeError' && /fetch|network|load/i.test(err.message)) {
    err = { name: 'NetworkError' };
  }
  return ERROR_MESSAGES[err?.name] || FALLBACK_MESSAGE;
}
