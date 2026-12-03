// E5 · Pinch classifier
// Question: can a network trained on the visitor's own hands (open / fist / pinch)
// make one pinch = one spice?
// Steps on the page: 1 · collect samples → 2 · train → 3 · test (confusion matrix) → count pinches.

// Helpers from ../../shared/exp.js
const { clamp } = Exp;

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const classButtons = document.querySelectorAll('.classes button');
const nOpen = document.querySelector('#nOpen');
const nFist = document.querySelector('#nFist');
const nPinch = document.querySelector('#nPinch');

// train
const trainBtn = document.querySelector('#train');
const restoreBtn = document.querySelector('#restore');
const saveDataBtn = document.querySelector('#saveData');
const loadDataInput = document.querySelector('#loadData');
const lossCanvas = document.querySelector('#loss');
const sModel = document.querySelector('#sModel');

// test
const testLabelSelect = document.querySelector('#testLabel');
const testBtn = document.querySelector('#test');
const matrixTable = document.querySelector('#matrix');

// pinch round
const heuristicCheckbox = document.querySelector('#heuristic');
const modeNote = document.querySelector('#modeNote');
const timelineCanvas = document.querySelector('#timeline');
const particles = document.querySelector('#particles');
const targetText = document.querySelector('#target');
const countText = document.querySelector('#count');
const badge = document.querySelector('#badge');
const startRoundBtn = document.querySelector('#startRound');
const countdownText = document.querySelector('#countdown');
const newTargetBtn = document.querySelector('#newTarget');
const logRoundBtn = document.querySelector('#logRound');
const copyBtn = document.querySelector('#copy');
const sArm = document.querySelector('#sArm');
const sDist = document.querySelector('#sDist');
const sFps = document.querySelector('#sFps');

const log = Exp.makeLog(document.querySelector('#log'));
const fps = Exp.fpsMeter();

const LABELS = ['open', 'fist', 'pinch'];
const MIN_SAMPLES = 15;
const SVG_NS = 'http://www.w3.org/2000/svg';

// The slider values: settings.Epochs, .Pinch, .Row, .Arm, .ArmRow, .Gap, .Dist
const settings = Exp.bindSliders(['Epochs', 'Pinch', 'Row', 'Arm', 'ArmRow', 'Gap', 'Dist'], {});

// ---------- State ----------
let handPose = null;
let hand = null;                  // the latest hand, or null
let samples = [];                 // { label, features } — kept ourselves so they can be saved/loaded
let recordingLabel = null;        // while recording: which shape
let nn = null;
let trained = false;
const lossHistory = [];

let conf = { open: 0, fist: 0, pinch: 0 };   // the latest confidences
let busy = false;                            // waiting for the network's answer

// Confusion matrix: matrix[shown][predicted] = count
const matrix = {};
LABELS.forEach(shown => { matrix[shown] = { open: 0, fist: 0, pinch: 0 }; });
let testingLabel = null;          // while testing: which shape is shown

// One pinch = one spice (debounce + re-arm)
// v2 (16 Nov): the first camera test gave 9 spices for 3 pinches. While a pinch is held, the network
// can flicker to fist/open for one result, and v1 took that single result as "you let go".
// Now re-arming also needs `ArmRow` results in a row, and two spices are at least `Gap` s apart.
let armed = true;
let inARow = 0;                   // results in a row with a confident pinch
let armStreak = 0;                // results in a row with a confident other shape
let added = 0;
let target = 3;                   // pinches mom asks for
let lastSpiceAt = -1e9;
let stats = null;                 // why a round did or didn't work (see logRound)
let timeline = [];                // pinch confidence over time, for the graph
let keyPinch = false;             // mouse/keyboard mode: P is held

const init = () => {
  classButtons.forEach(button => button.addEventListener('click', () => recordShape(button.dataset.label)));
  trainBtn.addEventListener('click', trainClicked);
  saveDataBtn.addEventListener('click', saveSamples);
  loadDataInput.addEventListener('change', loadSamples);
  setInterval(classifyNow, 70);

  testBtn.addEventListener('click', testShape);
  resetStats();
  newTargetBtn.addEventListener('click', newTarget);
  startRoundBtn.addEventListener('click', startRound);
  logRoundBtn.addEventListener('click', logRound);
  copyBtn.addEventListener('click', () => log.copy());

  // Mouse/keyboard mode: holding P = pinch, releasing = open
  addEventListener('keydown', (e) => { if (e.key === 'p' && !handPose) keyPinch = true; });
  addEventListener('keyup', (e) => { if (e.key === 'p' && !handPose) keyPinch = false; });
  setInterval(keyboardConfidences, 70);

  startBtn.addEventListener('click', startCamera);
  loop();
  drawMatrix();
  offerRestore();
}

// ---------- 1 · Collect ----------
// Count the samples per shape, show them, and enable "Train" when there are enough
const counts = () => {
  const c = { open: 0, fist: 0, pinch: 0 };
  samples.forEach(sample => c[sample.label]++);
  nOpen.textContent = c.open;
  nFist.textContent = c.fist;
  nPinch.textContent = c.pinch;
  trainBtn.disabled = !LABELS.every(label => c[label] >= MIN_SAMPLES);
  return c;
}

// 3-2-1, then record for 2.5 s (gotHands adds a sample for every frame)
const recordShape = async (label) => {
  classButtons.forEach(button => { button.disabled = true; });
  for (const n of [3, 2, 1]) {
    statusText.textContent = `Show "${label}" in ${n}…`;
    await wait(700);
  }
  statusText.textContent = `Recording "${label}"… move your hand a little`;
  recordingLabel = label;
  await wait(2500);
  recordingLabel = null;

  const c = counts();
  statusText.textContent = c[label] < MIN_SAMPLES
    ? `Only ${c[label]} samples of "${label}" — was your hand in view? Record again.`
    : `Got ${c[label]} samples of "${label}".`;
  classButtons.forEach(button => { button.disabled = !handPose; });
}

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ---------- 2 · Train ----------
const train = async () => {
  trainBtn.disabled = true;
  sModel.textContent = 'training…';
  // Without HandPose loaded first, TF.js hasn't picked a backend yet → wait for it (found 16 Nov)
  if (ml5.tf?.ready) await ml5.tf.ready();

  nn = ml5.neuralNetwork({ task: 'classification', debug: false });   // NOT a promise (unlike handPose)
  for (const sample of samples) nn.addData(sample.features, [sample.label]);
  nn.normalizeData();
  lossHistory.length = 0;
  const t0 = performance.now();

  // ml5's train() uses callbacks: wrap it in a promise so we can await it
  await new Promise(resolve => nn.train(
    { epochs: settings.Epochs, batchSize: 16 },
    (epoch, logs) => {
      lossHistory.push(typeof logs === 'number' ? logs : logs?.loss ?? 0);
      drawLoss();
      sModel.textContent = `training… epoch ${epoch + 1}/${settings.Epochs}`;
    },
    resolve
  ));

  trained = true;
  const seconds = ((performance.now() - t0) / 1000).toFixed(1);
  const finalLoss = (lossHistory.at(-1) ?? 0).toFixed(3);
  sModel.textContent = `trained · ${samples.length} samples · ${seconds} s · final loss ${finalLoss}`;
  testBtn.disabled = false;
  trainBtn.disabled = false;
  statusText.textContent = 'Trained. Pinch to add spice.';
  try {
    localStorage.setItem('e5-samples', JSON.stringify(samples));
  } catch { /* storage full or blocked */ }
  log.line(`trained · ${JSON.stringify(counts())} · ${settings.Epochs} epochs · ${seconds} s · loss ${finalLoss}`);
}

const trainClicked = () => {
  train().catch((err) => {
    sModel.textContent = 'training failed';
    statusText.textContent = err.message;
    console.error(err);
    trainBtn.disabled = false;
  });
}

// The loss (error) per epoch: it should go down while the network learns
const drawLoss = () => {
  const ctx = lossCanvas.getContext('2d');
  ctx.clearRect(0, 0, lossCanvas.width, lossCanvas.height);
  if (lossHistory.length < 2) return;
  const max = Math.max(...lossHistory);
  ctx.strokeStyle = '#c4623a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  lossHistory.forEach((loss, i) => {
    const x = (i / (settings.Epochs - 1)) * lossCanvas.width;
    const y = lossCanvas.height - 10 - (loss / max) * (lossCanvas.height - 20);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

// Save / load the raw samples (so a good set can be reused during the consultation)
const saveSamples = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(samples)], { type: 'application/json' }));
  link.download = 'hand-shapes.json';
  link.click();
}

const loadSamples = async (e) => {
  try {
    samples = JSON.parse(await e.target.files[0].text());
    counts();
    statusText.textContent = `Loaded ${samples.length} samples. Press Train.`;
  } catch {
    statusText.textContent = 'That file is not a samples file.';
  }
}

// A page reload (or a live-reload server reacting to a saved file) throws the trained network away.
// The last trained samples are kept in this browser, so retraining is one click (≈ 4 s, no camera needed).
const offerRestore = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('e5-samples') || 'null');
    if (!Array.isArray(saved) || !saved.length) return;
    restoreBtn.hidden = false;
    restoreBtn.textContent = `Restore last ${saved.length} samples + train`;
    restoreBtn.addEventListener('click', () => {
      samples = saved;
      counts();
      restoreBtn.hidden = true;
      train().catch((err) => {
        sModel.textContent = 'training failed';
        statusText.textContent = err.message;
        console.error(err);
      });
    });
  } catch { /* storage blocked */ }
}

// ---------- Classification (every 70 ms) ----------
const classifyNow = () => {
  if (!hand) {
    conf = { open: 0, fist: 0, pinch: 0 };
    if (handPose) {
      stats.lost++;
      timeline.push({ t: performance.now(), lost: true });
    }
    return;
  }

  // Baseline without the network: thumb tip ↔ index tip distance in palms
  if (heuristicCheckbox.checked || !trained) {
    const distance = Exp.pinchDistance(hand.keypoints);
    const pinch = clamp(1 - (distance - settings.Dist * 0.5) / settings.Dist);
    const open = Exp.openness(hand.keypoints) > 1.25 ? 1 : 0;
    conf = { pinch, open: (1 - pinch) * open, fist: (1 - pinch) * (1 - open) };
    onConfidences();
    return;
  }

  // The trained network (skip if it's still busy with the previous frame)
  if (busy) return;
  busy = true;
  nn.classify(Exp.handFeatures(hand.keypoints), (a, b) => {
    busy = false;
    // ml5 1.x passes the results first; handle (err, results) too, just in case
    const results = Array.isArray(a) ? a : b;
    if (!results) return;
    conf = { open: 0, fist: 0, pinch: 0 };
    results.forEach(result => { conf[result.label] = result.confidence; });
    onConfidences();
  });
}

// Mouse/keyboard mode: P held = pinch, otherwise an open hand
const keyboardConfidences = () => {
  if (handPose) return;
  conf = keyPinch ? { pinch: .95, open: .03, fist: .02 } : { pinch: .02, open: .95, fist: .03 };
  onConfidences();
}

// ---------- 3 · Test → confusion matrix ----------
const testShape = async () => {
  const label = testLabelSelect.value;
  matrix[label] = { open: 0, fist: 0, pinch: 0 };
  testBtn.disabled = true;
  for (const n of [3, 2, 1]) {
    statusText.textContent = `Show "${label}" in ${n}…`;
    await wait(700);
  }
  testingLabel = label;
  statusText.textContent = `Testing "${label}" for 5 s…`;
  await wait(5000);
  testingLabel = null;
  testBtn.disabled = false;

  const row = matrix[label];
  const total = LABELS.reduce((sum, l) => sum + row[l], 0);
  const percent = total ? Math.round(row[label] / total * 100) : 0;
  log.line(`test "${label}" · ${total} results · ${LABELS.map(l => `${l} ${row[l]}`).join(' · ')} · ${percent}% correct ${row[label] / total >= 0.9 ? 'PASS' : 'FAIL'}`);
  drawMatrix();
}

const drawMatrix = () => {
  let html = '<tr><th>shown ↓ / predicted →</th>' + LABELS.map(l => `<th>${l}</th>`).join('') + '<th>correct</th></tr>';
  for (const shown of LABELS) {
    const row = matrix[shown];
    const total = LABELS.reduce((sum, l) => sum + row[l], 0);
    const correct = total ? Math.round(row[shown] / total * 100) + '%' : '–';
    html += `<tr><th>${shown}</th>` + LABELS.map(l => `<td>${row[l]}</td>`).join('') + `<td>${correct}</td></tr>`;
  }
  matrixTable.innerHTML = html;
}

// ---------- One pinch = one spice ----------
const resetStats = () => {
  stats = { results: 0, lost: 0, top: { open: 0, fist: 0, pinch: 0 }, maxPinch: 0, above: 0, rearms: 0, quick: 0, blockedByGap: 0, start: performance.now(), lastRearm: -1e9 };
}

// Runs for every new set of confidences (camera or keyboard)
const onConfidences = () => {
  const now = performance.now();
  const top = LABELS.reduce((a, b) => (conf[a] >= conf[b] ? a : b));   // the most confident shape
  if (testingLabel && hand) {
    matrix[testingLabel][top]++;
    drawMatrix();
  }
  updateBars();

  stats.results++;
  stats.top[top]++;
  stats.maxPinch = Math.max(stats.maxPinch, conf.pinch);
  if (conf.pinch >= settings.Pinch) stats.above++;

  const point = { t: now, pinch: conf.pinch };
  if (armed) {
    inARow = conf.pinch >= settings.Pinch ? inARow + 1 : 0;
    if (inARow >= settings.Row) {
      if (now - lastSpiceAt < settings.Gap * 1000) {
        stats.blockedByGap++;
        inARow = 0;
      } else {
        armed = false;
        inARow = 0;
        armStreak = 0;
        lastSpiceAt = now;
        point.spice = true;
        if (now - stats.lastRearm < 600) stats.quick++;   // re-armed and pinched again within 0.6 s: probably a flicker
        addSpice();
      }
    }
  } else {
    armStreak = top !== 'pinch' && conf[top] >= settings.Arm ? armStreak + 1 : 0;
    if (armStreak >= settings.ArmRow) {
      armed = true;
      armStreak = 0;
      stats.rearms++;
      stats.lastRearm = now;
      point.rearm = true;
    }
  }
  timeline.push(point);

  sArm.textContent = armed
    ? `armed (${inARow}/${settings.Row})`
    : `waiting for you to let go (${armStreak}/${settings.ArmRow})`;

  // Mom's two fingertips move together as the pinch gets stronger
  gsap.to('#fingers > ellipse:first-child', { attr: { cx: -10 + conf.pinch * 8 }, duration: 0.1 });
  gsap.to('#fingers > ellipse:last-child', { attr: { cx: 10 - conf.pinch * 8 }, duration: 0.1 });
}

// The three confidence bars (#bOpen + #cOpen, #bFist + #cFist, #bPinch + #cPinch)
const updateBars = () => {
  for (const label of LABELS) {
    const name = label[0].toUpperCase() + label.slice(1);
    document.querySelector('#b' + name).style.width = (conf[label] * 100) + '%';
    document.querySelector('#c' + name).textContent = conf[label].toFixed(2);
  }
}

const addSpice = () => {
  added += 1;
  countText.textContent = `${added} / ${target}`;

  // A little cloud of spice falls from the fingers into the pot
  for (let i = 0; i < 18; i++) {
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('r', 2 + Math.random() * 2.5);
    dot.setAttribute('fill', gsap.utils.random(['#c4623a', '#d9a03a', '#8a3b1a']));
    dot.setAttribute('cx', 320);
    dot.setAttribute('cy', 80);
    particles.appendChild(dot);
    gsap.to(dot, {
      attr: { cx: 320 + gsap.utils.random(-50, 50), cy: 190 + gsap.utils.random(-8, 8) },
      duration: gsap.utils.random(.5, .8),
      ease: 'power2.in',
      onComplete: () => gsap.to(dot, { opacity: 0, duration: .8, onComplete: () => dot.remove() })
    });
  }

  // Each pinch warms the colour of the curry a bit
  gsap.to('#curry', { attr: { fill: gsap.utils.interpolate('#e8c27a', '#b5521f', clamp(added / 4)) }, duration: 0.8, delay: 0.5 });

  if (added > target) badge.classList.add('show');
  else if (added === target) statusText.textContent = 'That\'s it. The food tells you what it needs.';
}

// Mom asks for 1, 2 or 3 pinches
const newTarget = () => {
  target = 1 + Math.floor(Math.random() * 3);
  added = 0;
  armed = true;
  inARow = 0;
  armStreak = 0;
  lastSpiceAt = -1e9;
  resetStats();
  targetText.textContent = target;
  countText.textContent = `0 / ${target}`;
  badge.classList.remove('show');
  gsap.set('#curry', { attr: { fill: '#e8c27a' } });
}

const startRound = async () => {
  startRoundBtn.disabled = true;
  for (const n of [3, 2, 1]) {
    countdownText.textContent = n;
    await wait(700);
  }
  newTarget();
  countdownText.textContent = `go: ${target} pinch${target > 1 ? 'es' : ''}`;
  startRoundBtn.disabled = false;
}

const logRound = () => {
  const st = stats;
  const percent = n => (st.results ? Math.round(n / st.results * 100) + '%' : '–');
  const lostPercent = st.results + st.lost ? Math.round(st.lost / (st.results + st.lost) * 100) : 0;
  const seconds = ((performance.now() - st.start) / 1000).toFixed(0);

  let countedWith = 'distance rule (network NOT trained)';
  if (heuristicCheckbox.checked) countedWith = 'distance rule';
  else if (trained) countedWith = 'network';

  log.line([
    `v2 · pinch round · ${new Date().toLocaleTimeString()} · ${seconds} s · mom showed ${target} · added ${added} · ${countedWith} · ${added === target ? 'PASS' : 'FAIL'}`,
    `  settings: pinch ≥ ${settings.Pinch} × ${settings.Row} · re-arm ≥ ${settings.Arm} × ${settings.ArmRow} · gap ${settings.Gap} s`,
    `  why: hand lost ${lostPercent}% · top shape open ${percent(st.top.open)} / fist ${percent(st.top.fist)} / pinch ${percent(st.top.pinch)} · max pinch conf ${st.maxPinch.toFixed(2)} · pinch ≥ threshold ${percent(st.above)} · re-arms ${st.rearms} · quick re-pinch (< 0.6 s) ${st.quick} · blocked by gap ${st.blockedByGap}`
  ].join('\n'));
  newTarget();
}

// ---------- Timeline graph: pinch confidence over the last 10 s ----------
const drawTimeline = () => {
  const ctx = timelineCanvas.getContext('2d');
  const W = timelineCanvas.width;
  const H = timelineCanvas.height;
  const now = performance.now();
  const span = 10000;
  while (timeline.length && now - timeline[0].t > span) timeline.shift();
  ctx.clearRect(0, 0, W, H);

  const x = t => W - (now - t) / span * W;
  const y = v => H - 16 - v * (H - 32);

  // grey bands where the hand was lost
  ctx.fillStyle = 'rgba(43,38,34,.12)';
  timeline.forEach(p => { if (p.lost) ctx.fillRect(x(p.t) - 3, 0, 6, H); });

  // the pinch threshold (dashed)
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = '#c4623a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, y(settings.Pinch));
  ctx.lineTo(W, y(settings.Pinch));
  ctx.stroke();
  ctx.setLineDash([]);

  // the pinch confidence line (broken where the hand was lost)
  ctx.strokeStyle = '#c4623a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  let first = true;
  timeline.forEach((p) => {
    if (p.lost) {
      first = true;
      return;
    }
    if (first) ctx.moveTo(x(p.t), y(p.pinch));
    else ctx.lineTo(x(p.t), y(p.pinch));
    first = false;
  });
  ctx.stroke();

  // green dots = spice added, blue ticks = re-armed
  timeline.forEach((p) => {
    if (p.spice) {
      ctx.fillStyle = '#3f7d4e';
      ctx.beginPath();
      ctx.arc(x(p.t), y(p.pinch), 10, 0, Math.PI * 2);
      ctx.fill();
    }
    if (p.rearm) {
      ctx.fillStyle = '#0088FF';
      ctx.fillRect(x(p.t) - 2, H - 14, 4, 14);
    }
  });
}

// ---------- Camera + HandPose ----------
const startCamera = async () => {
  startBtn.disabled = true;
  try {
    await Exp.startCamera(video, overlay);
    statusText.textContent = 'Loading HandPose…';
    handPose = await Exp.withTimeout(ml5.handPose({ maxHands: 1, flipped: true, modelType: 'full' }), 45000);
    handPose.detectStart(video, gotHands);
    classButtons.forEach(button => { button.disabled = false; });
    statusText.textContent = 'Record each hand shape. Until you train, the distance rule is used.';
  } catch (err) {
    startBtn.disabled = false;
    handPose = null;
    statusText.textContent = Exp.cameraMessage(err);
    console.error(err);
  }
}

// Called by ml5 for every result
const gotHands = (results) => {
  fps.tick();
  hand = results[0] || null;
  if (hand && recordingLabel) samples.push({ label: recordingLabel, features: Exp.handFeatures(hand.keypoints) });
}

// Every animation frame
const loop = () => {
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (hand) {
    Exp.drawHand(octx, hand.keypoints, recordingLabel ? '#b8402a' : '#0088FF');   // red while recording
    sDist.textContent = Exp.pinchDistance(hand.keypoints).toFixed(2) + ' palms';
  }
  sFps.textContent = handPose ? fps.value.toFixed(1) : '–';
  drawTimeline();

  if (heuristicCheckbox.checked) modeNote.textContent = 'counting with: distance rule';
  else if (trained) modeNote.textContent = 'counting with: your trained network';
  else modeNote.textContent = 'counting with: distance rule — the network is not trained yet (load samples + Train)';

  requestAnimationFrame(loop);
}

init();
