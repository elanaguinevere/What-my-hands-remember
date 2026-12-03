// E2 · Chop the onion
// Question: can a fast down-and-up movement of the wrist become one slice per chop,
// and can it tell when you chop too fast?
// Pass: 8 chops give 8 slices; resting or slowly moving hands give no slices.

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const graph = document.querySelector('#graph');
const gctx = graph.getContext('2d');
const onion = document.querySelector('#onion');
const board = document.querySelector('.board');
const tooFastBadge = document.querySelector('#tooFast');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');

// stats
const sSlices = document.querySelector('#sSlices');
const sState = document.querySelector('#sState');
const sSpeed = document.querySelector('#sSpeed');
const sRate = document.querySelector('#sRate');
const sIgnored = document.querySelector('#sIgnored');
const sFps = document.querySelector('#sFps');

// buttons + log
const resetBtn = document.querySelector('#reset');
const falseChopBtn = document.querySelector('#falseChop');
const missedChopBtn = document.querySelector('#missedChop');
const roundTypeSelect = document.querySelector('#roundType');
const logRoundBtn = document.querySelector('#logRound');
const copyBtn = document.querySelector('#copy');
const logBox = document.querySelector('#log');

const SLICES = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';

// The slider values: settings.Down, settings.Up, settings.Drop, settings.Fast, settings.Smooth
const settings = {};

// ---------- State ----------
let sliceEls = [];
let slicesCut = 0;
let roundStart = performance.now();

// Chop detection: ready → (fast down) → down → (fast up) → count a chop → ready
let state = 'ready';
let smoothY = null;          // smoothed wrist height (palms)
let lastY = null;            // smoothY of the previous frame
let lastT = null;            // time of the previous frame
let speed = 0;               // palms per second, + = moving down on screen
let topY = null;             // highest point before going down (to measure the drop)
let bottomY = null;          // lowest point reached during the chop
let chopTimes = [];          // timestamps of the chops (for the chops/second rate)
let ignored = 0;
let falseChops = 0;
let missedChops = 0;
let tooFast = false;
// "Too fast" is measured separately from chops: every fast downward stroke counts,
// even a small one that doesn't drop far enough to cut a slice.
let strokeTimes = [];
let strokeDir = null;
const history = [];          // { t, speed, mark } for the graph

// Camera + HandPose
let handPose = null;
let hands = [];
let resultTimes = [];

const init = () => {
  bindSliders(['Down', 'Up', 'Drop', 'Fast', 'Smooth']);

  startBtn.addEventListener('click', startClicked);
  resetBtn.addEventListener('click', newOnion);
  falseChopBtn.addEventListener('click', () => { falseChops += 1; });
  missedChopBtn.addEventListener('click', () => { missedChops += 1; });
  logRoundBtn.addEventListener('click', logRound);
  copyBtn.addEventListener('click', copyLog);
  board.addEventListener('click', mouseChop);

  buildOnion();
  loop();   // runs from the start, so mouse mode works before the camera is on
}

// Each slider <input id="tDown"> has a <span id="vDown"> that shows its value
const bindSliders = (keys) => {
  for (const key of keys) {
    const input = document.querySelector('#t' + key);
    const valueText = document.querySelector('#v' + key);
    const read = () => {
      settings[key] = parseFloat(input.value);
      valueText.textContent = input.value;
    };
    input.addEventListener('input', read);
    read();
  }
}

// ---------- The onion: 8 slices that fall off + the root end ----------
const buildOnion = () => {
  onion.innerHTML = '';
  sliceEls = [];
  for (let i = 0; i < SLICES; i++) {
    const x = 220 + i * 26;
    const h = 92 - Math.abs(i - 3.5) * 8;   // tallest in the middle → a round onion
    const slice = document.createElementNS(SVG_NS, 'g');
    slice.innerHTML =
      `<path d="M${x},200 L${x},${200 - h} Q${x + 13},${196 - h} ${x + 26},${200 - h + 4} L${x + 26},200 Z"
             fill="#f4ead6" stroke="#2b2622" stroke-width="2.5" stroke-linejoin="round"/>
       <path d="M${x + 13},200 L${x + 13},${206 - h}" stroke="#d9c7a3" stroke-width="2"/>`;
    onion.appendChild(slice);
    sliceEls.push(slice);
  }
  sliceEls.reverse();   // the first chop takes the right-most slice, so the knife works its way in

  // The root end that stays on the board
  const root = document.createElementNS(SVG_NS, 'path');
  root.setAttribute('d', 'M220,200 L220,130 C200,128 168,150 168,176 C168,192 180,200 196,200 Z');
  root.setAttribute('fill', '#f4ead6');
  root.setAttribute('stroke', '#2b2622');
  root.setAttribute('stroke-width', '2.5');
  onion.appendChild(root);
}

const cutSlice = () => {
  if (slicesCut >= SLICES) return;
  const slice = sliceEls[slicesCut];
  slicesCut += 1;
  // The slice tips over and lands next to the board line
  gsap.to(slice, {
    x: 40 + slicesCut * 4,
    y: 6,
    rotation: 18 + Math.random() * 12,
    transformOrigin: '0% 100%',
    duration: 0.35,
    ease: 'back.out(2)'
  });
  sSlices.textContent = `${slicesCut} / ${SLICES}`;
  if (slicesCut === SLICES) statusText.textContent = 'Onion chopped! Press "Log this onion", then "New onion".';
}

// ---------- Chop detection ----------
const onHand = (hand, now) => {
  const wrist = hand.keypoints[0];
  const middleBase = hand.keypoints[9];
  const palm = Math.hypot(middleBase.x - wrist.x, middleBase.y - wrist.y) || 1;
  // Work in "palms" so the distance to the camera doesn't matter
  const y = wrist.y / palm;

  // Smoothing: mix the new value with the old one (removes camera jitter)
  smoothY = smoothY === null ? y : smoothY * settings.Smooth + y * (1 - settings.Smooth);
  if (lastY !== null && now > lastT) {
    speed = (smoothY - lastY) / ((now - lastT) / 1000);   // + = moving down on screen
  }
  lastY = smoothY;
  lastT = now;

  let mark = null;

  // Count strokes: a new stroke starts each time the hand turns from fast up to fast down
  if (speed > settings.Down && strokeDir !== 'down') {
    strokeDir = 'down';
    strokeTimes.push(now);
    strokeTimes = strokeTimes.filter(t => now - t < 1000);
    if (strokeTimes.length > settings.Fast) {
      if (!tooFast) mark = 'ignored';
      tooFast = true;
      ignored += 1;
      sIgnored.textContent = ignored;
    }
  } else if (speed < -settings.Down) {
    strokeDir = 'up';
  }

  // While "too fast" is on, nothing gets cut: mom's hand is on yours
  if (tooFast) {
    state = 'ready';
    topY = smoothY;
    history.push({ t: now, speed, mark });
    return;
  }

  if (state === 'ready') {
    if (topY === null || smoothY < topY) topY = smoothY;   // remember the highest point
    if (speed > settings.Down) {
      state = 'down';
      bottomY = smoothY;
    }
  } else if (state === 'down') {
    bottomY = Math.max(bottomY, smoothY);   // remember the lowest point of this chop
    if (speed < -settings.Up) {
      // How far the hand dropped; registerChop ignores drops that are too small
      mark = registerChop(now, bottomY - topY);
      state = 'ready';
      topY = smoothY;
    }
  }
  history.push({ t: now, speed, mark });
}

// Returns 'chop', 'ignored' (too fast) or null (didn't drop far enough)
const registerChop = (now, drop) => {
  if (drop < settings.Drop) return null;
  chopTimes.push(now);
  chopTimes = chopTimes.filter(t => now - t < 1000);
  const chopsLastSecond = chopTimes.length;
  if (chopsLastSecond > settings.Fast) {
    tooFast = true;
    ignored += 1;
    sIgnored.textContent = ignored;
    return 'ignored';
  }
  cutSlice();
  return 'chop';
}

// Losing the hand resets everything, so a hand coming back into view isn't a chop
const noHand = (now) => {
  state = 'ready';
  smoothY = null;
  lastY = null;
  topY = null;
  speed = 0;
  history.push({ t: now, speed: 0, mark: null });
}

// "Too fast" stays on until you've slowed down to clearly below the limit
const updateTooFast = (now) => {
  chopTimes = chopTimes.filter(t => now - t < 1000);
  strokeTimes = strokeTimes.filter(t => now - t < 1000);
  const rate = Math.max(chopTimes.length, strokeTimes.length);
  if (tooFast && rate <= settings.Fast - 1) tooFast = false;
  tooFastBadge.classList.toggle('show', tooFast);
  sRate.textContent = `${strokeTimes.length} strokes · ${chopTimes.length} chops`;
}

// Mouse mode: a click on the board is one chop (also tests the "too fast" rule)
const mouseChop = () => {
  const now = performance.now();
  const mark = registerChop(now, Infinity);
  history.push({ t: now, speed: 0, mark });
}

// ---------- Graph of the last 6 seconds ----------
const drawGraph = (now) => {
  const W = graph.width;
  const H = graph.height;
  const span = 6000;
  while (history.length && now - history[0].t > span) history.shift();
  gctx.clearRect(0, 0, W, H);

  const maxSpeed = 15;
  const yOf = v => H / 2 - (v / maxSpeed) * (H / 2 - 10);   // down (positive) is drawn upwards
  const xOf = t => W - ((now - t) / span) * W;              // now = right edge

  // threshold lines
  gctx.lineWidth = 2;
  gctx.setLineDash([8, 8]);
  gctx.strokeStyle = '#c4623a';
  drawLine(0, yOf(settings.Down), W, yOf(settings.Down));
  gctx.strokeStyle = '#0088FF';
  drawLine(0, yOf(-settings.Up), W, yOf(-settings.Up));
  gctx.setLineDash([]);
  gctx.strokeStyle = 'rgba(43,38,34,.2)';
  drawLine(0, H / 2, W, H / 2);

  // the speed line
  gctx.strokeStyle = '#2b2622';
  gctx.lineWidth = 3;
  gctx.beginPath();
  history.forEach((p, i) => {
    if (i === 0) gctx.moveTo(xOf(p.t), yOf(p.speed));
    else gctx.lineTo(xOf(p.t), yOf(p.speed));
  });
  gctx.stroke();

  // dots for chops, crosses for ignored chops
  for (const p of history) {
    if (!p.mark) continue;
    const x = xOf(p.t);
    const y = yOf(p.speed);
    if (p.mark === 'chop') {
      gctx.fillStyle = '#3f7d4e';
      gctx.beginPath();
      gctx.arc(x, y, 9, 0, Math.PI * 2);
      gctx.fill();
    } else {
      gctx.strokeStyle = '#b8402a';
      gctx.lineWidth = 4;
      gctx.beginPath();
      gctx.moveTo(x - 9, y - 9); gctx.lineTo(x + 9, y + 9);
      gctx.moveTo(x + 9, y - 9); gctx.lineTo(x - 9, y + 9);
      gctx.stroke();
    }
  }
}

const drawLine = (x1, y1, x2, y2) => {
  gctx.beginPath();
  gctx.moveTo(x1, y1);
  gctx.lineTo(x2, y2);
  gctx.stroke();
}

// ---------- Camera + HandPose ----------
const startClicked = async () => {
  startBtn.disabled = true;
  try {
    await startCamera();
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
  video.width = video.videoWidth;     // without these, the model sees nothing
  video.height = video.videoHeight;
  overlay.width = video.videoWidth;
  overlay.height = video.videoHeight;

  statusText.textContent = 'Loading HandPose…';
  // Without p5.js, ml5 1.4 returns a promise here, so we wait for the model itself
  handPose = await ml5.handPose({ maxHands: 1, flipped: true, modelType: 'full' });
  handPose.detectStart(video, gotHands);
  statusText.textContent = 'Hold a flat hand above the board and chop up and down.';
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

// Called by ml5 for every result
const gotHands = (results) => {
  hands = results;
  const now = performance.now();
  resultTimes.push(now);
  while (now - resultTimes[0] > 2000) resultTimes.shift();
  if (results.length) onHand(results[0], now);
  else noHand(now);
}

// Every animation frame: draw the keypoints, update the stats and the graph
const loop = () => {
  const now = performance.now();
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (hands.length) {
    octx.fillStyle = '#0088FF';
    hands[0].keypoints.forEach((p, i) => {
      octx.beginPath();
      octx.arc(p.x, p.y, i === 0 ? 9 : 4, 0, Math.PI * 2);
      octx.fill();
    });
  }
  const n = resultTimes.length;
  sFps.textContent = n > 1 ? ((n - 1) / ((resultTimes[n - 1] - resultTimes[0]) / 1000)).toFixed(1) : '–';
  sState.textContent = hands.length ? state : 'no hand';
  sSpeed.textContent = `${speed.toFixed(1)} palms/s`;
  updateTooFast(now);
  drawGraph(now);
  requestAnimationFrame(loop);
}

// ---------- Rounds + log ----------
// What counts as a pass depends on the test
const ROUNDS = {
  normal: { label: 'normal chopping', pass: () => slicesCut === SLICES && ignored === 0 && falseChops === 0 && missedChops === 0, rule: '8/8 slices, 0 ignored, 0 false, 0 missed' },
  still:  { label: 'hand still',      pass: () => slicesCut === 0, rule: '0 slices' },
  slow:   { label: 'slow up and down', pass: () => slicesCut === 0, rule: '0 slices' },
  fast:   { label: 'as fast as I can', pass: () => ignored > 0, rule: '"too fast" ignores chops' },
  tuning: { label: 'tuning', pass: null, rule: '' }
};

const logRound = () => {
  // Rounds shorter than 3 s are almost always a double click, not a real test
  if (performance.now() - roundStart < 3000) {
    statusText.textContent = 'That round was shorter than 3 seconds, so it was not logged.';
    return;
  }
  const round = ROUNDS[roundTypeSelect.value];
  const seconds = ((performance.now() - roundStart) / 1000).toFixed(0);
  let verdict = 'no verdict (tuning)';
  if (round.pass) verdict = (round.pass() ? 'PASS' : 'FAIL') + ` (expected ${round.rule})`;

  log([
    `${round.label} · ${new Date().toLocaleTimeString()} · ${seconds} s`,
    `  ${slicesCut}/${SLICES} slices · ${ignored} ignored as too fast · ${falseChops} false · ${missedChops} missed`,
    `  thresholds: down ${settings.Down} · up ${settings.Up} · drop ${settings.Drop} · too fast > ${settings.Fast}/s · smoothing ${settings.Smooth}`,
    `  detection ${sFps.textContent} fps`,
    `  ${verdict}`
  ].join('\n'));
  newOnion();   // start a fresh onion, so the same round can't be logged twice
}

const newOnion = () => {
  slicesCut = 0;
  ignored = 0;
  falseChops = 0;
  missedChops = 0;
  chopTimes = [];
  strokeTimes = [];
  strokeDir = null;
  tooFast = false;
  roundStart = performance.now();
  statusText.textContent = handPose ? 'New onion. Chop away.' : 'New onion. Click the board to chop with the mouse.';
  sSlices.textContent = `0 / ${SLICES}`;
  sIgnored.textContent = '0';
  buildOnion();
}

const log = (line) => {
  if (logBox.dataset.started !== '1') {
    logBox.textContent = '';   // remove the test plan placeholder
    logBox.dataset.started = '1';
  }
  logBox.textContent += line + '\n';
  logBox.scrollTop = logBox.scrollHeight;
}

const copyLog = () => navigator.clipboard.writeText(logBox.textContent);

init();
