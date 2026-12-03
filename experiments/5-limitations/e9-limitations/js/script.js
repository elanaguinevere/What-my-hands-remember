// E9 · Technical limitations — what can go wrong, can the page notice it, and what does it do then?
// Uses the same checks as the app (js/core/system-check.js).
// This file is a module (type="module" in index.html) because it imports those checks.

// Import paths are relative to THIS file (js/script.js), so one ../ more than in index.html
import { staticChecks, measureLight, checkHandFraming, fpsVerdict, backendCheck, watchCamera, loadScript, withTimeout, explainError } from '../../../../js/core/system-check.js';

// loadScript() adds a <script> tag, so ITS path is relative to the page (index.html), not to this file
const ML5_SRC = '../../../js/lib/ml5.min.js';

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const checksTable = document.querySelector('#checks');
const liveTable = document.querySelector('#live');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const liteCheckbox = document.querySelector('#lite');
const unplugBtn = document.querySelector('#unplug');
const snapshotBtn = document.querySelector('#snapshot');
const copyBtn = document.querySelector('#copy');
const log = Exp.makeLog(document.querySelector('#log'));
const fps = Exp.fpsMeter();

// The slider value: settings.Skip (simulate a slow device by skipping results)
const settings = Exp.bindSliders(['Skip'], {});

// ---------- State ----------
let lastStatic = [];       // results of the checks before anything loads
const live = {};           // results of the live checks, by id
let handPose = null;
let hand = null;
let stream = null;
let frame = 0;
let paused = false;

const init = () => {
  runStaticChecks();
  document.addEventListener('visibilitychange', pauseWhenHidden);
  setInterval(liveChecks, 250);
  loop();

  startBtn.addEventListener('click', startClicked);
  unplugBtn.addEventListener('click', simulateUnplug);
  snapshotBtn.addEventListener('click', logSnapshot);
  copyBtn.addEventListener('click', () => log.copy());
}

// One table row per check result (CSS colours it by status)
const row = (r) => `<tr class="${r.status}"><td><span class="dot"></span>${r.label}</td><td>${r.detail}</td><td>${r.fix || ''}</td></tr>`;

// ---------- Before anything loads ----------
const runStaticChecks = async () => {
  let rows = await staticChecks({ libs: { gsap: !!window.gsap, ScrollTrigger: !!window.ScrollTrigger, ml5: true } });
  rows = rows.filter(r => r.id !== 'lib-ml5');   // ml5 is checked when it is lazy-loaded
  lastStatic = rows;
  checksTable.tBodies[0].innerHTML = rows.map(row).join('');
}

// Add or replace one live check, and redraw the live table
const setLive = (result) => {
  live[result.id] = result;
  liveTable.tBodies[0].innerHTML = Object.values(live).map(row).join('');
}

// ---------- Start: ml5 → camera → HandPose, each step timed ----------
const start = async () => {
  setLive({ id: 'load', label: 'Loading', status: 'warn', detail: 'ml5 script…' });
  const t0 = performance.now();
  await loadScript(ML5_SRC);
  const t1 = performance.now();

  if (!window.isSecureContext) {
    const err = new Error('insecure');
    err.name = 'InsecureContext';
    throw err;
  }
  stream = await Exp.startCamera(video, overlay);
  const t2 = performance.now();

  watchCamera(stream, (reason) => {
    setLive({ id: 'camera', label: 'Camera', status: 'fail', detail: `lost (${reason})`, fix: 'Pause the story, show "camera lost" with Retry / Continue with mouse.' });
    log.line(`camera lost: ${reason} @ ${new Date().toLocaleTimeString()}`);
  });
  setLive({ id: 'camera', label: 'Camera', status: 'ok', detail: `${video.videoWidth}×${video.videoHeight} · ${stream.getVideoTracks()[0].label}` });

  handPose = await withTimeout(ml5.handPose({ maxHands: 1, flipped: true, modelType: liteCheckbox.checked ? 'lite' : 'full' }), 45000, 'HandPose');
  const t3 = performance.now();

  const slow = t3 - t0 > 15000;
  const sec = ms => (ms / 1000).toFixed(1);
  setLive({
    id: 'load',
    label: 'Loading',
    status: slow ? 'warn' : 'ok',
    detail: `ml5 ${sec(t1 - t0)} s · camera ${sec(t2 - t1)} s · HandPose ${sec(t3 - t2)} s`,
    fix: slow ? 'Start loading the model during the intro, before it is needed.' : ''
  });
  setLive(backendCheck());
  startDetection();
  unplugBtn.disabled = false;
  statusText.textContent = 'Running. Try the situations in the test plan.';
}

const startClicked = async () => {
  startBtn.disabled = true;
  try {
    await start();
  } catch (err) {
    startBtn.disabled = false;
    setLive({ id: 'camera', label: 'Camera / model', status: 'fail', detail: `${err.name}: ${err.message}`, fix: explainError(err) });
    log.line(`start failed: ${err.name} · ${err.message}`);
    statusText.textContent = explainError(err);
  }
}

const startDetection = () => {
  handPose.detectStart(video, (results) => {
    // "slow device": only every (Skip + 1)th result counts
    if (settings.Skip && (frame++ % (settings.Skip + 1))) return;
    fps.tick();
    hand = results[0] || null;
  });
}

// Pause detection when the tab is hidden (saves battery, avoids a burst of stale results)
const pauseWhenHidden = () => {
  if (!handPose) return;
  if (document.hidden) {
    handPose.detectStop();
    paused = true;
    log.line(`tab hidden → detection paused @ ${new Date().toLocaleTimeString()}`);
  } else if (paused) {
    startDetection();
    paused = false;
    log.line('tab visible → detection resumed');
  }
}

// ---------- Live checks, 4× per second ----------
const liveChecks = () => {
  if (!handPose) return;
  const light = measureLight(video);
  if (light) setLive({ id: 'light', label: 'Light', ...light });
  setLive(checkHandFraming(hand, video.videoWidth, video.videoHeight));
  setLive(fpsVerdict(fps.value));
}

// Every animation frame: draw the hand
const loop = () => {
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (hand) Exp.drawHand(octx, hand.keypoints);
  requestAnimationFrame(loop);
}

// "Unplug" the camera: stop it, and fire the same event a real unplug would
const simulateUnplug = () => {
  stream?.getVideoTracks().forEach((track) => {
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
}

// Write every check (before + live) to the log
const logSnapshot = () => {
  const browser = navigator.userAgent.match(/(Chrome|Firefox|Safari|Edg)\/[\d.]+/g)?.join(' ') || navigator.userAgent;
  log.line(`snapshot @ ${new Date().toLocaleTimeString()} · ${browser}`);
  [...lastStatic, ...Object.values(live)].forEach(r => log.line(`  [${r.status}] ${r.label}: ${r.detail}${r.fix ? ' → ' + r.fix : ''}`));
}

init();
