// E4 · Circles — can circling become turns + speed, with a fist (grind) or an open hand (stir)?
// Uses the same tracker as the app (js/gestures/circle.js), so what is tested here is what runs there.
// This file is a module (type="module" in index.html) because it imports the tracker.

import { CircleTracker } from '../../../../js/gestures/circle.js';

// Helpers from ../../shared/exp.js
const { clamp, lerp } = Exp;

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const pathCanvas = document.querySelector('#path');
const pctx = pathCanvas.getContext('2d');
const scene = document.querySelector('#scene');
const mortar = document.querySelector('#mortar');
const pot = document.querySelector('#pot');
const seedsGroup = document.querySelector('#seeds');
const curry = document.querySelector('#curry');
const swirl = document.querySelector('#swirl');
const badge = document.querySelector('#badge');
const modeButtons = document.querySelectorAll('.modes button');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const startRoundBtn = document.querySelector('#startRound');
const countdownText = document.querySelector('#countdown');

// stats
const sTime = document.querySelector('#sTime');
const sTurns = document.querySelector('#sTurns');
const sSpeed = document.querySelector('#sSpeed');
const sDir = document.querySelector('#sDir');
const sLocked = document.querySelector('#sLocked');
const sRadius = document.querySelector('#sRadius');
const sCv = document.querySelector('#sCv');
const sFlat = document.querySelector('#sFlat');
const sShape = document.querySelector('#sShape');
const sProgress = document.querySelector('#sProgress');
const sFps = document.querySelector('#sFps');

// rounds + log
const roundTypeSelect = document.querySelector('#roundType');
const resetBtn = document.querySelector('#reset');
const logRoundBtn = document.querySelector('#logRound');
const copyBtn = document.querySelector('#copy');
const saveRecBtn = document.querySelector('#saveRec');
const replayInput = document.querySelector('#replay');
const log = Exp.makeLog(document.querySelector('#log'));
const fps = Exp.fpsMeter();

const SEEDS = 14;
const SVG_NS = 'http://www.w3.org/2000/svg';
const MOUSE_PALM_PX = 40;   // mouse mode: 40 px counts as one palm

// The slider values: settings.Radius, .Cv, .Flat, .Fist, .Goal, .Fast
const settings = Exp.bindSliders(['Radius', 'Cv', 'Flat', 'Fist', 'Goal', 'Fast'], {});

// Smooth setters for the pestle, the spoon and the steam
const pestleRot = gsap.quickTo('#pestle', 'rotation', { duration: 0.15 });
const spoonRot = gsap.quickTo('#spoon', 'rotation', { duration: 0.15 });
const steamOpacity = gsap.quickTo('#steam', 'opacity', { duration: 0.6 });

// ---------- State ----------
const emptyStats = () => ({ frames: 0, noHand: 0, shapeOk: 0, round: 0, locked: 0, radius: [], cv: [], flat: [] });

let mode = 'grind';          // 'grind' | 'stir'
let tracker = null;
const seeds = [];

// The current round
let roundStart = performance.now();
let counting = true;         // false during the 3-2-1 countdown
let recording = [];          // every frame of this round (can be saved + replayed)
let peakSpeed = 0;
let flashes = [];            // blue dots on the path graph, one per whole turn
let tooFastSince = null;
let lastWhole = 0;           // whole turns at the previous frame
let lastRound = null;        // the last logged round, for "Save recording"
// Why a round did or didn't count: per frame, was the hand seen, the right shape, round, locked?
let stats = emptyStats();

// Camera
let handPose = null;
let hands = [];
let shape = '–';

const init = () => {
  tracker = makeTracker();
  gsap.set(['#pestle', '#spoon'], { x: 320, y: 175, transformOrigin: '50% 100%' });

  // The first three sliders change the running tracker's options directly
  for (const id of ['#tRadius', '#tCv', '#tFlat']) {
    document.querySelector(id).addEventListener('input', updateTrackerOptions);
  }
  startRoundBtn.addEventListener('click', startRound);
  scene.addEventListener('mousemove', mouseMoved);
  scene.addEventListener('mouseleave', mouseLeft);
  startBtn.addEventListener('click', startCamera);
  modeButtons.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
  resetBtn.addEventListener('click', reset);
  copyBtn.addEventListener('click', () => log.copy());
  logRoundBtn.addEventListener('click', logRound);
  saveRecBtn.addEventListener('click', saveRecording);
  replayInput.addEventListener('change', replayRecording);

  buildSeeds();
  loop();
}

const makeTracker = () => {
  return new CircleTracker({ minRadius: settings.Radius, maxCv: settings.Cv, minFlat: settings.Flat });
}

const updateTrackerOptions = () => {
  Object.assign(tracker.options, { minRadius: settings.Radius, maxCv: settings.Cv, minFlat: settings.Flat });
}

// ---------- Round: countdown, timer, recording ----------
const reset = () => {
  tracker = makeTracker();
  buildSeeds();
  recording = [];
  peakSpeed = 0;
  lastWhole = 0;
  stats = emptyStats();
  curry.setAttribute('fill', '#e6b85c');
  roundStart = performance.now();
}

const startRound = async () => {
  counting = false;
  startRoundBtn.disabled = true;
  for (const n of [3, 2, 1]) {
    countdownText.textContent = n;
    await new Promise(resolve => setTimeout(resolve, 700));
  }
  countdownText.textContent = 'go';
  reset();
  counting = true;
  startRoundBtn.disabled = false;
  setTimeout(() => { countdownText.textContent = ''; }, 800);
}

const setMode = (newMode) => {
  mode = newMode;
  modeButtons.forEach(button => button.classList.toggle('active', button.dataset.mode === newMode));
  mortar.style.display = newMode === 'grind' ? '' : 'none';
  pot.style.display = newMode === 'stir' ? '' : 'none';
  reset();
}

// ---------- Mapping: turns + speed → animation ----------
const buildSeeds = () => {
  seedsGroup.innerHTML = '';
  seeds.length = 0;
  for (let i = 0; i < SEEDS; i++) {
    const angle = (i / SEEDS) * Math.PI * 2;
    const ring = i % 3;
    const seed = document.createElementNS(SVG_NS, 'ellipse');
    seed.setAttribute('cx', 320 + Math.cos(angle) * (40 + ring * 30));
    seed.setAttribute('cy', 175 + Math.sin(angle) * (10 + ring * 6));
    seed.setAttribute('rx', 9);
    seed.setAttribute('ry', 6);
    seed.setAttribute('fill', '#6b3f1f');
    seed.setAttribute('stroke', '#2b2622');
    seed.setAttribute('stroke-width', 1.5);
    seedsGroup.appendChild(seed);
    seeds.push(seed);
  }
}

const render = (now) => {
  const progress = clamp(tracker.turns / settings.Goal);
  sProgress.textContent = Math.round(progress * 100) + '%';

  // Lean the pestle / spoon towards where the hand is on the circle
  const last = tracker.pts.at(-1);
  const lean = last ? Math.atan2(last.y - tracker.cy, last.x - tracker.cx) : 0;

  if (mode === 'grind') {
    seeds.forEach((seed, i) => {
      const crushed = clamp(progress * SEEDS - i * 0.6, 0, 1);   // each seed cracks at its own moment
      seed.setAttribute('rx', lerp(9, 16, crushed));
      seed.setAttribute('ry', lerp(6, 3, crushed));
      seed.setAttribute('fill', gsap.utils.interpolate('#6b3f1f', '#d9a03a', crushed));
      seed.setAttribute('stroke-width', lerp(1.5, 0, crushed));
    });
    pestleRot(Math.cos(lean) * 18);
  } else {
    curry.setAttribute('fill', gsap.utils.interpolate('#e6b85c', '#9c4a1c', progress));
    swirl.setAttribute('stroke', `rgba(255,255,255,${lerp(.45, .12, progress)})`);
    gsap.set('#swirl', { rotation: tracker.total * 57.3 * 0.5, svgOrigin: '320 170' });   // 57.3° = 1 radian
    spoonRot(Math.cos(lean) * 14);
    steamOpacity(clamp(tracker.speed / 1.2) * lerp(0.3, 1, progress));
  }

  // "Too fast" badge after 0.3 s above the limit
  const fast = tracker.speed > settings.Fast;
  if (fast && tooFastSince === null) tooFastSince = now;
  if (!fast) tooFastSince = null;
  badge.classList.toggle('show', tooFastSince !== null && now - tooFastSince > 300);

  // Flash a dot on the path every time a whole turn is completed
  const whole = Math.floor(tracker.turns);
  if (whole > lastWhole && last) flashes.push({ x: last.x, y: last.y, t: now });
  lastWhole = whole;
}

// ---------- Path graph (pixels, centred on the fitted circle) ----------
const drawPath = (now) => {
  const W = pathCanvas.width;
  const H = pathCanvas.height;
  pctx.clearRect(0, 0, W, H);
  if (!tracker.pts.length) return;

  const radiusPx = tracker.r * tracker.scale;
  const zoom = Math.min(4, (H / 2 - 20) / Math.max(radiusPx, settings.Radius * tracker.scale, 1));
  const X = x => W / 2 + (x - tracker.cx) * zoom;
  const Y = y => H / 2 + (y - tracker.cy) * zoom;

  // the fitted circle (grey)
  pctx.strokeStyle = 'rgba(43,38,34,.2)';
  pctx.lineWidth = 3;
  pctx.beginPath();
  pctx.arc(W / 2, H / 2, radiusPx * zoom, 0, Math.PI * 2);
  pctx.stroke();

  // the minimum radius (dashed orange)
  pctx.strokeStyle = 'rgba(196,98,58,.5)';
  pctx.setLineDash([6, 6]);
  pctx.beginPath();
  pctx.arc(W / 2, H / 2, settings.Radius * tracker.scale * zoom, 0, Math.PI * 2);
  pctx.stroke();
  pctx.setLineDash([]);

  // the hand's path: green while counting, red when not
  pctx.strokeStyle = tracker.locked ? '#3f7d4e' : '#b8402a';
  pctx.lineWidth = 4;
  pctx.beginPath();
  tracker.pts.forEach((p, i) => {
    if (i === 0) pctx.moveTo(X(p.x), Y(p.y));
    else pctx.lineTo(X(p.x), Y(p.y));
  });
  pctx.stroke();

  // blue flashes for whole turns (fade out in 0.8 s)
  flashes = flashes.filter(f => now - f.t < 800);
  for (const f of flashes) {
    pctx.fillStyle = `rgba(0,136,255,${1 - (now - f.t) / 800})`;
    pctx.beginPath();
    pctx.arc(X(f.x), Y(f.y), 16, 0, Math.PI * 2);
    pctx.fill();
  }
}

// ---------- Inputs ----------
// One frame = { t, x, y, palm, open } — the same format is recorded and replayed
const feed = (frame) => {
  shape = frame.open < settings.Fist ? 'fist' : 'open';
  const shapeOk = frame.mouse || (mode === 'grind') === (shape === 'fist');
  tracker.add(frame.x, frame.y, frame.t, shapeOk && counting, frame.palm);
  peakSpeed = Math.max(peakSpeed, tracker.speed);

  if (counting) {
    recording.push(frame);
    stats.frames++;
    if (shapeOk) stats.shapeOk++;
    if (tracker.round) stats.round++;
    if (tracker.locked) stats.locked++;
    if (tracker.pts.length >= 10) {
      stats.radius.push(tracker.r);
      stats.cv.push(tracker.cv);
      stats.flat.push(tracker.flat);
    }
  }
  return shapeOk;
}

const onHand = (hand, now) => {
  const kp = hand.keypoints;
  const palmIds = [0, 5, 9, 13, 17];   // wrist + the four finger bases
  const shapeOk = feed({
    t: Math.round(now),
    x: +(palmIds.reduce((sum, i) => sum + kp[i].x, 0) / 5).toFixed(1),
    y: +(palmIds.reduce((sum, i) => sum + kp[i].y, 0) / 5).toFixed(1),
    palm: +Exp.palmSize(kp).toFixed(1),
    open: +Exp.openness(kp).toFixed(2)
  });

  sShape.textContent = `${shape}${shapeOk ? '' : ' ← wrong shape'}`;
  if (!shapeOk) {
    statusText.textContent = mode === 'grind' ? 'Make a fist to hold the pestle.' : 'Open your hand to hold the spoon.';
  } else {
    statusText.textContent = mode === 'grind' ? 'Grind in circles above the mortar.' : 'Stir slowly in circles.';
  }
}

const noHand = (now) => {
  tracker.miss(now);
  sShape.textContent = 'no hand';
  if (counting) {
    stats.noHand++;
    recording.push({ t: Math.round(now), lost: true });
  }
}

// Mouse mode: pixels on the scene, 40 px = 1 palm, the shape is always right
const mouseMoved = (e) => {
  if (handPose) return;
  const box = scene.getBoundingClientRect();   // not e.offsetX: on SVG children that is relative to the child
  feed({
    t: Math.round(performance.now()),
    x: e.clientX - box.left,
    y: e.clientY - box.top,
    palm: MOUSE_PALM_PX,
    open: mode === 'grind' ? 1 : 2,
    mouse: true
  });
  sShape.textContent = 'mouse';
}

const mouseLeft = () => {
  if (!handPose) tracker.lose();
}

const startCamera = async () => {
  startBtn.disabled = true;
  try {
    await Exp.startCamera(video, overlay);
    statusText.textContent = 'Loading HandPose…';
    handPose = await Exp.withTimeout(ml5.handPose({ maxHands: 1, flipped: true, modelType: 'full' }), 45000);
    handPose.detectStart(video, gotHands);
    reset();   // don't count anything that happened while the camera was starting
    statusText.textContent = 'Press "Start round", then circle.';
  } catch (err) {
    startBtn.disabled = false;
    handPose = null;
    statusText.textContent = Exp.cameraMessage(err);
    console.error(err);
  }
}

// Called by ml5 for every result
const gotHands = (results) => {
  hands = results;
  const now = performance.now();
  fps.tick(now);
  if (results.length) onHand(results[0], now);
  else noHand(now);
}

// Every animation frame
const loop = () => {
  const now = performance.now();
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (hands.length) Exp.drawHand(octx, hands[0].keypoints);
  render(now);
  drawPath(now);
  updateStats(now);
  requestAnimationFrame(loop);
}

const updateStats = (now) => {
  sTime.textContent = ((now - roundStart) / 1000).toFixed(0) + ' s';
  sTurns.textContent = tracker.turns.toFixed(2);
  sSpeed.textContent = tracker.speed.toFixed(2) + ' turns/s';
  sDir.textContent = tracker.dir;
  if (!counting) sLocked.textContent = 'paused (countdown)';
  else sLocked.textContent = tracker.locked ? 'yes' : 'no';
  sRadius.textContent = tracker.r.toFixed(2) + ' palms';
  sCv.textContent = tracker.cv.toFixed(2) + (tracker.cv <= settings.Cv ? ' ✓' : ' ✗');
  sFlat.textContent = tracker.flat.toFixed(2) + (tracker.flat >= settings.Flat ? ' ✓' : ' ✗');
  sFps.textContent = handPose ? fps.value.toFixed(1) : '–';
}

// ---------- Log ----------
// What counts as a pass depends on the test
const ROUNDS = {
  five:   { label: 'five slow circles', pass: () => Math.abs(tracker.turns - 5) <= 0.5, rule: '5 ± 0.5 turns' },
  still:  { label: 'hand still', pass: () => tracker.turns < 0.5, rule: '< 0.5 turns' },
  chop:   { label: 'chop up and down', pass: () => tracker.turns < 0.5, rule: '< 0.5 turns' },
  wave:   { label: 'wave side to side', pass: () => tracker.turns < 0.5, rule: '< 0.5 turns' },
  wrong:  { label: 'wrong hand shape', pass: () => tracker.turns < 0.5, rule: '< 0.5 turns' },
  fast:   { label: 'as fast as I can', pass: () => peakSpeed > settings.Fast, rule: '"too fast" badge shows' },
  tuning: { label: 'tuning', pass: null, rule: '' }
};

// One line that explains WHY a round did or didn't count
const diagnose = () => {
  const percent = n => (stats.frames ? Math.round(n / stats.frames * 100) + '%' : '–');
  const median = list => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(2) : '–');
  const allFrames = stats.frames + stats.noHand;
  const lostPercent = allFrames ? Math.round(stats.noHand / allFrames * 100) : 0;
  return `  why: hand lost ${lostPercent}% of frames · right shape ${percent(stats.shapeOk)} · round ${percent(stats.round)} · counting ${percent(stats.locked)} · median radius ${median(stats.radius)} palms · CV ${median(stats.cv)} · flat ${median(stats.flat)}`;
}

const logRound = () => {
  const seconds = (performance.now() - roundStart) / 1000;
  if (seconds < 3) {
    statusText.textContent = 'That round was shorter than 3 s, not logged.';
    return;
  }
  const test = roundTypeSelect.value;
  const round = ROUNDS[test];
  let verdict = 'no verdict (tuning)';
  if (round.pass) verdict = (round.pass() ? 'PASS' : 'FAIL') + ` (expected ${round.rule})`;
  const longRoundNote = seconds > 40 && test === 'five' ? ' · note: long round, did you press "Start round" first?' : '';

  log.line([
    `v2.1 · ${mode} · ${round.label} · ${new Date().toLocaleTimeString()} · ${seconds.toFixed(0)} s`,
    `  ${tracker.turns.toFixed(2)} turns · peak ${peakSpeed.toFixed(2)} turns/s · ${tracker.dir} · ${handPose ? 'camera' : 'mouse'}`,
    `  settings: radius ≥ ${settings.Radius} · CV ≤ ${settings.Cv} · flat ≥ ${settings.Flat} · fist < ${settings.Fist} · fps ${fps.value.toFixed(1)}`,
    diagnose(),
    `  ${verdict}${longRoundNote}`
  ].join('\n'));

  lastRound = currentRoundData();
  reset();
}

const currentRoundData = () => {
  return { mode, test: roundTypeSelect.value, turns: +tracker.turns.toFixed(2), settings: { ...settings }, frames: recording };
}

// Download every frame of the last round as a .json file
const saveRecording = () => {
  const data = lastRound || currentRoundData();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  link.download = `e4-${data.mode}-${data.test}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.json`;
  link.click();
}

// Replay: run a recording through the current tracker + settings, without a camera
const replayRecording = async (e) => {
  try {
    const file = e.target.files[0];
    const rec = JSON.parse(await file.text());
    setMode(rec.mode);
    const wasCounting = counting;
    counting = true;
    for (const frame of rec.frames) {
      if (frame.lost) tracker.miss(frame.t);
      else feed(frame);
    }
    counting = wasCounting;
    log.line(diagnose());
    log.line(`replay ${file.name} · ${rec.frames.length} frames · recorded ${rec.turns} turns → now ${tracker.turns.toFixed(2)} turns with the current settings`);
  } catch (err) {
    statusText.textContent = 'That is not an E4 recording.';
    console.error(err);
  }
}

init();
