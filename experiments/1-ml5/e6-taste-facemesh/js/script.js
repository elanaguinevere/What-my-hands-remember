// E6 · Taste with FaceMesh
// Question: after a neutral calibration, can FaceMesh tell a smile ("it's right")
// from a "too spicy" face?
// v3 rule (16 Nov): smile = wide mouth AND corners up; too spicy = eyes scrunched AND brows down.
// Same rule as the app: js/gestures/taste.js

// Helpers from ../../shared/exp.js
const { clamp, median } = Exp;

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const graph = document.querySelector('#graph');
const gctx = graph.getContext('2d');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const recalBtn = document.querySelector('#recal');
const badge = document.querySelector('#badge');
const verdictText = document.querySelector('#verdict');
const notSmilingCheckbox = document.querySelector('#notSmiling');

// stats
const sCal = document.querySelector('#sCal');
const sRatio = document.querySelector('#sRatio');
const sOpen = document.querySelector('#sOpen');
const sEye = document.querySelector('#sEye');
const sWarm = document.querySelector('#sWarm');
const sSpicy = document.querySelector('#sSpicy');
const sFps = document.querySelector('#sFps');

// log
const roundTypeSelect = document.querySelector('#roundType');
const logRoundBtn = document.querySelector('#logRound');
const copyBtn = document.querySelector('#copy');
const saveRecBtn = document.querySelector('#saveRec');
const log = Exp.makeLog(document.querySelector('#log'));
const fps = Exp.fpsMeter();

const CAL_FRAMES = 40;
const STALE_AFTER = 300;   // seconds: warn when the calibration is older than 5 minutes

// The slider values: settings.SWidth, .SLift, .WarmHold, .SEyes, .SBrow, .SpicyHold
const settings = Exp.bindSliders(['SWidth', 'SLift', 'WarmHold', 'SEyes', 'SBrow', 'SpicyHold'], {});
settings.Warm = 0.99;   // v3: smile = both smile features fully reached

// A smooth setter for the warm glow
const glowTo = gsap.quickTo('#glow', 'opacity', { duration: 0.3 });

// ---------- State ----------
let faceMesh = null;
let faces = [];

// Calibration: the median of 40 neutral frames
let cal = null;
let calFrames = [];
let calibratedAt = 0;

// Scores + events
let warmth = 0;            // 0..1 how much you smile
let spicy = 0;             // 0..1 how much you pull a "too spicy" face
let warmSince = null;      // since when warmth has been high, or null
let spicySince = null;
let cooldownUntil = 0;
// v2 (16 Nov): after "right" or "too spicy" the face must return to neutral before the next one counts
// (v1 counted a long smile again every 3 s: 7 "right" for 5 smiles).
let rearmed = true;
const counts = { right: 0, spicy: 0 };
const history = [];        // for the graph

// "Why" diagnostics per round (v2: spicy never fired in the first camera test)
let st = null;
let rec = [];              // every frame of this round (can be saved)
let lastRec = null;
let roundStart = performance.now();

// Mouse/keyboard mode: which keys are held
const keys = {};

const init = () => {
  gsap.registerPlugin(MotionPathPlugin);
  setInterval(updateCalibrationAge, 1000);
  resetStats();

  addEventListener('keydown', (e) => { keys[e.key] = true; });
  addEventListener('keyup', (e) => { keys[e.key] = false; });
  loop();

  startBtn.addEventListener('click', startCamera);
  recalBtn.addEventListener('click', startCalibration);
  copyBtn.addEventListener('click', () => log.copy());
  saveRecBtn.addEventListener('click', saveRecording);
  logRoundBtn.addEventListener('click', logRound);
}

// ---------- Face measurements (MediaPipe FaceMesh landmark numbers) ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const measure = (k) => {
  const faceW = dist(k[234], k[454]);   // cheek to cheek
  const faceH = dist(k[10], k[152]);    // forehead to chin
  const mouthW = dist(k[61], k[291]);   // mouth corner to mouth corner
  const centreY = (k[13].y + k[14].y) / 2;
  const cornerLift = (centreY - (k[61].y + k[291].y) / 2) / faceH;   // + = corners higher than the middle
  const eye = (dist(k[159], k[145]) / dist(k[33], k[133]) + dist(k[386], k[374]) / dist(k[362], k[263])) / 2;
  return {
    ratio: mouthW / faceW + 0.8 * cornerLift,   // smile score from the previous version
    open: dist(k[13], k[14]) / faceH,           // gap between the inner lips
    eye,                                        // eye height ÷ eye width
    // v2.1: measured separately, to find what tells a smile from a grimace
    width: mouthW / faceW,                      // mouth width
    lift: cornerLift,                           // mouth corners above (+) / below (−) the middle of the lips
    brow: (dist(k[105], k[159]) + dist(k[334], k[386])) / 2 / faceH   // eyebrow → upper eyelid (smaller = brows pulled down)
  };
}

// ---------- Calibration ----------
const startCalibration = () => {
  cal = null;
  calFrames = [];
  statusText.textContent = 'Keep a neutral face for a moment…';
}

const calibrationAge = () => (cal ? (performance.now() - calibratedAt) / 1000 : 0);   // seconds

// v3.2: a calibration goes stale (16 Nov: 4 h old → brows read ~5% too high, spicy 1/5).
// Show its age, and turn the button red after 5 minutes.
const updateCalibrationAge = () => {
  if (!cal || !faceMesh) return;
  const age = calibrationAge();
  const stale = age > STALE_AFTER;
  recalBtn.textContent = stale ? `Calibrate again (neutral face) — ${Math.round(age / 60)} min old!` : 'Calibrate again (neutral face)';
  recalBtn.style.background = stale ? 'var(--bad)' : '';
  recalBtn.style.color = stale ? '#fff' : '';
}

// ---------- Scores + events ----------
const resetStats = () => {
  rec = [];
  st = {
    profile: [],                       // the changes on frames where the face moved
    frames: 0,
    maxW: 0, maxL: 0, maxE: 0, maxB: 0, maxWarm: 0,   // the highest values reached
    smileOk: 0, squintOk: 0, browOk: 0, bothOk: 0,    // frames where each part was fully reached
    damped: 0                          // frames where spicy was blocked because you smiled
  };
}

// For every FaceMesh result
const onMeasure = (m, now) => {
  // Still calibrating?
  if (!cal) {
    calFrames.push(m);
    sCal.textContent = `${calFrames.length}/${CAL_FRAMES}`;
    if (calFrames.length >= CAL_FRAMES) finishCalibration();
    return;
  }

  // Change compared with the neutral face, in %
  const delta = {
    width: (m.width / cal.width - 1) * 100,
    lift: (m.lift - cal.lift) * 100,            // in % of the face height
    brow: (m.brow / cal.brow - 1) * 100,         // negative = brows pulled down
    open: (m.open - cal.open) * 100,             // in % of the face height
    eyes: (1 - m.eye / cal.eye) * 100            // positive = scrunched
  };

  // How much of what's needed is reached (0..1); both parts are needed, so take the smallest
  const widthAmt = clamp(delta.width / settings.SWidth);
  const liftAmt = clamp(delta.lift / settings.SLift);
  const eyesAmt = clamp(delta.eyes / settings.SEyes);
  const browAmt = clamp(-delta.brow / settings.SBrow);
  warmth = Math.min(widthAmt, liftAmt);
  spicy = Math.min(eyesAmt, browAmt);
  const rawSpicy = spicy;
  if (notSmilingCheckbox.checked && warmth > 0.5) spicy *= 0.3;   // the eyes also scrunch when smiling

  collectStats(delta, now, { widthAmt, liftAmt, eyesAmt, browAmt, rawSpicy });

  sRatio.textContent = `width ${delta.width.toFixed(0)}% · corners ${delta.lift.toFixed(1)}`;
  sOpen.textContent = `${delta.open.toFixed(1)} · brows ${delta.brow.toFixed(1)}% (${Math.round(browAmt * 100)}% of needed)`;
  sEye.textContent = `${delta.eyes.toFixed(0)}% scrunched (${Math.round(eyesAmt * 100)}% of needed)`;
  score(now, browAmt, eyesAmt);
}

const finishCalibration = () => {
  cal = {};
  for (const key of ['ratio', 'open', 'eye', 'width', 'lift', 'brow']) {
    cal[key] = median(calFrames.map(frame => frame[key]));
  }
  calibratedAt = performance.now();
  sCal.textContent = `ratio ${cal.ratio.toFixed(3)} · open ${cal.open.toFixed(3)} · eye ${cal.eye.toFixed(3)}`;
  statusText.textContent = 'Calibrated. Taste the curry: smile if it\'s good, pull a face if it\'s too spicy.';
}

const collectStats = (delta, now, { widthAmt, liftAmt, eyesAmt, browAmt, rawSpicy }) => {
  st.frames++;
  st.maxW = Math.max(st.maxW, widthAmt);
  st.maxL = Math.max(st.maxL, liftAmt);
  st.maxE = Math.max(st.maxE, eyesAmt);
  st.maxB = Math.max(st.maxB, browAmt);
  if (warmth > 0.99) st.smileOk++;
  if (eyesAmt > 0.99) st.squintOk++;
  if (browAmt > 0.99) st.browOk++;
  if (rawSpicy > 0.99) st.bothOk++;
  if (rawSpicy > 0.99 && spicy <= 0.99) st.damped++;
  st.maxWarm = Math.max(st.maxWarm, warmth);
  if (eyesAmt > 0.5 || widthAmt > 0.5 || browAmt > 0.5 || delta.open > 3) st.profile.push(delta);

  // Round every number to 2 decimals for the recording
  const rounded = Object.fromEntries(Object.entries(delta).map(([key, value]) => [key, +value.toFixed(2)]));
  rec.push({ t: Math.round(now), ...rounded, warmth: +warmth.toFixed(2), spicy: +spicy.toFixed(2) });
}

// warmth + spicy → glow, and the "right" / "too spicy" events
const score = (now, browAmt = 0, eyesAmt = 0) => {
  sWarm.textContent = warmth.toFixed(2);
  sSpicy.textContent = spicy.toFixed(2);
  // (the graph field is still called `open`: since v3 it marks "brows down enough")
  history.push({ t: now, warmth, spicy, open: browAmt > 0.99, squint: eyesAmt > 0.99 });

  // Mapping: warmth → warm glow (continuous)
  glowTo(warmth * 0.35);

  if (!rearmed && warmth < 0.5 && spicy < 0.3) rearmed = true;   // v2.1: 0.3 was too strict (3 for 5 smiles)
  if (now < cooldownUntil || !rearmed) return;

  // v3.1: start at full strength, keep going while above 0.7 (a smile flickers around the threshold)
  if (warmSince !== null) warmSince = warmth > 0.7 ? warmSince : null;
  else warmSince = warmth > settings.Warm ? now : null;
  if (spicySince !== null) spicySince = spicy > 0.7 ? spicySince : null;
  else spicySince = spicy > 0.99 ? now : null;

  if (spicySince !== null && now - spicySince > settings.SpicyHold * 1000) {
    tooSpicy();
    cooldownUntil = now + 3000;
    spicySince = null;
    rearmed = false;
  } else if (warmSince !== null && now - warmSince > settings.WarmHold * 1000) {
    itsRight();
    cooldownUntil = now + 3000;
    warmSince = null;
    rearmed = false;
  }
}

// Mapping: discrete event → MotionPath yogurt arc into the pot
const tooSpicy = () => {
  counts.spicy += 1;
  verdictText.textContent = `"Too spicy!" (${counts.spicy})`;
  badge.textContent = 'Mom laughs: "Too spicy? Here, yogurt."';
  badge.classList.remove('good');
  badge.classList.add('show');

  const tl = gsap.timeline({ onComplete: () => badge.classList.remove('show') });
  tl.set('#spoon', { opacity: 1 });
  tl.to('#spoon', { duration: 1.2, ease: 'power1.inOut', motionPath: { path: '#yogurtPath', align: '#yogurtPath', alignOrigin: [0.5, 0.5], autoRotate: false } });
  tl.to('#spoon', { rotation: -70, duration: .3, transformOrigin: '50% 50%' });
  tl.to('#drop', { opacity: 1, duration: .3 }, '<.1');
  tl.to('#curry', { attr: { fill: '#d98a4a' }, duration: 1 }, '<');
  tl.to('#spoon', { opacity: 0, duration: .4 });
  tl.to('#drop', { opacity: 0, duration: 1.2 }, '<');
  tl.set('#spoon', { rotation: 0, x: 0, y: 0 });
}

const itsRight = () => {
  counts.right += 1;
  verdictText.textContent = `"It's right." (${counts.right})`;
  badge.textContent = 'The food tells you what it needs.';
  badge.classList.add('show', 'good');
  setTimeout(() => badge.classList.remove('show', 'good'), 2000);
}

// ---------- Graph of the last 8 seconds ----------
const drawGraph = (now) => {
  const W = graph.width;
  const H = graph.height;
  const span = 8000;
  while (history.length && now - history[0].t > span) history.shift();
  gctx.clearRect(0, 0, W, H);

  const x = t => W - ((now - t) / span) * W;
  const y = v => H - 24 - v * (H - 40);

  // threshold lines (dashed)
  gctx.setLineDash([8, 8]);
  gctx.lineWidth = 2;
  gctx.strokeStyle = '#c4623a';
  gctx.beginPath(); gctx.moveTo(0, y(settings.Warm)); gctx.lineTo(W, y(settings.Warm)); gctx.stroke();
  gctx.strokeStyle = '#b8402a';
  gctx.beginPath(); gctx.moveTo(0, y(0.99)); gctx.lineTo(W, y(0.99)); gctx.stroke();

  // warmth (orange) and spicy (red) lines
  gctx.setLineDash([]);
  gctx.lineWidth = 4;
  for (const [key, colour] of [['warmth', '#c4623a'], ['spicy', '#b8402a']]) {
    gctx.strokeStyle = colour;
    gctx.beginPath();
    history.forEach((p, i) => {
      if (i === 0) gctx.moveTo(x(p.t), y(p[key]));
      else gctx.lineTo(x(p.t), y(p[key]));
    });
    gctx.stroke();
  }

  // ticks at the bottom: blue = brows down enough, dark = eyes scrunched enough
  for (const p of history) {
    if (p.open) { gctx.fillStyle = '#0088FF'; gctx.fillRect(x(p.t), H - 18, 3, 6); }
    if (p.squint) { gctx.fillStyle = '#2b2622'; gctx.fillRect(x(p.t), H - 9, 3, 6); }
  }
}

// ---------- Every animation frame ----------
const loop = () => {
  const now = performance.now();

  // Mouse/keyboard mode: a held key (H or S) raises that face, ~0.5 s to full strength
  // (v3 needs the face fully reached)
  if (!faceMesh) {
    warmth = keys.h ? Math.min(1, warmth + 0.035) : Math.max(0, warmth - 0.07);
    spicy = keys.s ? Math.min(1, spicy + 0.035) : Math.max(0, spicy - 0.07);
    score(now);
  }

  // Draw the face points we use
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (faces[0]) {
    octx.fillStyle = '#0088FF';
    for (const i of [61, 291, 13, 14, 159, 145, 386, 374, 33, 133, 362, 263]) {
      const p = faces[0].keypoints[i];
      octx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
  }
  sFps.textContent = faceMesh ? fps.value.toFixed(1) : '–';
  drawGraph(now);
  requestAnimationFrame(loop);
}

// ---------- Camera + FaceMesh ----------
const startCamera = async () => {
  startBtn.disabled = true;
  try {
    await Exp.startCamera(video, overlay);
    statusText.textContent = 'Loading FaceMesh…';
    faceMesh = await Exp.withTimeout(ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, flipped: true }), 45000);
    startCalibration();
    faceMesh.detectStart(video, gotFaces);
    recalBtn.disabled = false;
  } catch (err) {
    startBtn.disabled = false;
    faceMesh = null;
    statusText.textContent = Exp.cameraMessage(err);
    console.error(err);
  }
}

// Called by ml5 for every result
const gotFaces = (results) => {
  faces = results;
  fps.tick();
  if (results[0]) onMeasure(measure(results[0].keypoints), performance.now());
}

// ---------- Rounds + log ----------
const percent = v => Math.round(v * 100) + '%';
const framesText = n => (st.frames ? `${n} (${Math.round(n / st.frames * 100)}%)` : '–');

// Median and strongest change per feature, over the frames where the face moved
const profileLine = () => {
  const P = st.profile;
  if (!P.length) return '  profile: no expression frames';
  // The value at a fraction of the sorted list: .5 = median, .9 = (almost) the strongest
  const at = (key, fraction) => {
    const sorted = P.map(p => p[key]).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  };
  const signed = v => (v >= 0 ? '+' : '') + v.toFixed(1);
  return `  profile (${P.length} expression frames, median / strongest): width ${signed(at('width', .5))}% / ${signed(at('width', .9))}%` +
         ` · corner lift ${signed(at('lift', .5))} / ${signed(at('lift', .9))}` +
         ` · brows ${signed(at('brow', .5))}% / ${signed(at('brow', .1))}%` +
         ` · mouth open ${signed(at('open', .5))} / ${signed(at('open', .9))}` +
         ` · eyes scrunched ${signed(at('eyes', .5))}% / ${signed(at('eyes', .9))}%`;
}

// What counts as a pass depends on the test: [passed?, expected]
const roundRule = (type) => {
  const rules = {
    smile:   [counts.right >= 5 && counts.spicy === 0, '5 right, 0 spicy'],
    spicy:   [counts.spicy >= 5 && counts.right === 0, '5 spicy, 0 right'],
    neutral: [counts.spicy === 0 && counts.right === 0, 'nothing'],
    laugh:   [counts.spicy === 0, '0 spicy'],
    glasses: [null, ''],
    tuning:  [null, '']
  };
  return rules[type];
}

const logRound = () => {
  const type = roundTypeSelect.value;
  const [passed, expected] = roundRule(type);
  const seconds = ((performance.now() - roundStart) / 1000).toFixed(0);
  const age = calibrationAge();
  const verdict = passed === null ? 'no verdict' : (passed ? 'PASS' : 'FAIL') + ` (expected ${expected})`;

  log.line([
    `v3.2 · ${roundTypeSelect.selectedOptions[0].text} · ${new Date().toLocaleTimeString()} · ${seconds} s · ${faceMesh ? 'camera' : 'keyboard'} · calibrated ${Math.round(age)} s ago${age > STALE_AFTER ? ' (STALE)' : ''}`,
    `  right ${counts.right} · spicy ${counts.spicy} · fps ${fps.value.toFixed(1)}`,
    `  settings: smile = width > +${settings.SWidth}% & corners > +${settings.SLift} for ${settings.WarmHold} s · spicy = eyes > ${settings.SEyes}% & brows < −${settings.SBrow}% for ${settings.SpicyHold} s · not while smiling ${notSmilingCheckbox.checked}`,
    `  why: max reached (of needed): smile width ${percent(st.maxW)} · smile corners ${percent(st.maxL)} · spicy eyes ${percent(st.maxE)} · spicy brows ${percent(st.maxB)}`,
    `       frames: smile ${framesText(st.smileOk)} · eyes enough ${framesText(st.squintOk)} · brows enough ${framesText(st.browOk)} · spicy (both) ${framesText(st.bothOk)} · spicy blocked as a smile ${framesText(st.damped)}`,
    profileLine(),
    `  ${verdict}`
  ].join('\n'));

  // Start the next round
  lastRec = { test: type, frames: rec };
  counts.right = 0;
  counts.spicy = 0;
  roundStart = performance.now();
  verdictText.textContent = '';
  resetStats();
  rearmed = true;
}

// Download every frame of the last round (+ the calibration) as a .json file
const saveRecording = () => {
  const data = lastRec || { test: roundTypeSelect.value, frames: rec };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ calibration: cal, ...data })], { type: 'application/json' }));
  link.download = `e6-${data.test}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.json`;
  link.click();
}

init();
