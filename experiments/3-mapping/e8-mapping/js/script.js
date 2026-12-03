// E8 · Mapping — which kinds of mapping make a hand signal feel like cooking?
// Five kinds, all editable live in the table:
//   direct      palm position → spoon position
//   continuous  hand speed → steam
//   accumulate  distance stirred → curry colour
//   event       pinch → a sprinkle of spice (fires once, with hysteresis)
//   state       hand in view → lid off / on

// Helpers from ../../shared/exp.js
const { clamp } = Exp;

// ---------- Elements ----------
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const octx = overlay.getContext('2d');
const scene = document.querySelector('#scene');
const curry = document.querySelector('#curry');
const particles = document.querySelector('#particles');
const mapTable = document.querySelector('#map');
const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const sHand = document.querySelector('#sHand');
const sFps = document.querySelector('#sFps');
const sTotal = document.querySelector('#sTotal');
const resetBtn = document.querySelector('#reset');
const dumpBtn = document.querySelector('#dump');
const copyBtn = document.querySelector('#copy');
const log = Exp.makeLog(document.querySelector('#log'));
const fps = Exp.fpsMeter();

const SVG_NS = 'http://www.w3.org/2000/svg';
const MOUSE_PALM_PX = 50;   // mouse mode: 50 px counts as one palm
const CURVES = ['none', 'power1.in', 'power2.out', 'power3.out', 'sine.inOut', 'expo.in', 'steps(4)'];
const curryColour = gsap.utils.interpolate('#e6b85c', '#9c4a1c');

// ---------- The Mapping: normalise → curve → output range → smoothed setter ----------
// (the same idea is used in the app: js/core/mapping.js)
class Mapping {
  constructor(options) {
    Object.assign(this, { curve: 'none', smooth: 0.2, value: 0, raw: 0 }, options);
    this.setter = this.smooth > 0 && this.target ? this.makeSetter() : null;
  }

  // quickTo = a fast "tween to this value" function, smoothed over `smooth` seconds
  makeSetter() {
    return gsap.quickTo(this.target, this.prop, { duration: this.smooth, ease: 'power2.out' });
  }

  // Called when `smooth` is changed in the table
  rebuild() {
    if (this.target) this.setter = this.smooth > 0 ? this.makeSetter() : null;
  }

  // Input → 0..1 → curve → output
  update(input) {
    this.raw = input;
    const t = clamp((input - this.inMin) / (this.inMax - this.inMin || 1));
    const curved = gsap.parseEase(this.curve)(t);
    this.value = this.outMin + (this.outMax - this.outMin) * curved;
    if (this.apply) this.apply(this.value, curved);
    else if (this.setter) this.setter(this.value);
    else gsap.set(this.target, { [this.prop]: this.value });
    return this.value;
  }
}

// ---------- State ----------
let maps = [];

// signals
let total = 0;             // distance stirred, in palms
let last = null;           // previous palm position { x, y, t }
let speed = 0;             // palms per second (smoothed)

// event mapping
let pinchArmed = true;

// state mapping
let goneSince = null;
let lidOn = true;

// camera
let handPose = null;
let hand = null;
let palmAvg = null;        // slowly averaged palm size

// mouse
let mouse = null;          // { x, y } in palms from the centre, or null
let mouseDown = false;

const init = () => {
  gsap.set('#spoon', { x: 320, y: 190 });
  maps = createMappings();
  buildTable();

  scene.addEventListener('mousemove', mouseMoved);
  scene.addEventListener('mouseleave', () => { mouse = null; });
  scene.addEventListener('mousedown', () => { mouseDown = true; });
  addEventListener('mouseup', () => { mouseDown = false; });
  loop();

  startBtn.addEventListener('click', startCamera);
  resetBtn.addEventListener('click', () => { total = 0; });
  copyBtn.addEventListener('click', () => log.copy());
  dumpBtn.addEventListener('click', logMappings);
}

// key = which signal goes in (see signals() below)
const createMappings = () => [
  new Mapping({ key: 'x', label: 'palm x (palms from centre)', inMin: -3, inMax: 3, outMin: 200, outMax: 440, target: '#spoon', prop: 'x', smooth: 0.12, type: 'direct', anim: 'spoon left/right' }),
  new Mapping({ key: 'y', label: 'palm y (palms from centre)', inMin: -2, inMax: 2, outMin: 150, outMax: 215, target: '#spoon', prop: 'y', smooth: 0.12, type: 'direct', anim: 'spoon depth' }),
  new Mapping({ key: 'speed', label: 'hand speed (palms/s)', inMin: 0.3, inMax: 5, outMin: 0, outMax: 1, target: '#steam', prop: 'opacity', curve: 'power2.out', smooth: 0.8, type: 'continuous', anim: 'steam' }),
  new Mapping({ key: 'total', label: 'distance stirred (palms)', inMin: 0, inMax: 120, outMin: 0, outMax: 1, curve: 'sine.inOut', smooth: 0, type: 'accumulate', anim: 'curry colour',
                apply: v => curry.setAttribute('fill', curryColour(v)) }),
  new Mapping({ key: 'pinch', label: 'thumb–index (palms)', inMin: 0.25, inMax: 0.6, outMin: 1, outMax: 0, smooth: 0, type: 'event', anim: 'a pinch of spice', apply: v => pinchEvent(v) }),
  new Mapping({ key: 'present', label: 'hand in view (0/1)', inMin: 0, inMax: 1, outMin: 0, outMax: 1, smooth: 0, type: 'state', anim: 'lid off / on', apply: v => lidState(v) })
];

// ---------- Event mapping: fire once above 0.9, re-arm under 0.3 (hysteresis) ----------
const pinchEvent = (v) => {
  if (pinchArmed && v > 0.9) {
    pinchArmed = false;
    sprinkle();
  } else if (!pinchArmed && v < 0.3) {
    pinchArmed = true;
  }
}

const sprinkle = () => {
  const spoonX = gsap.getProperty('#spoon', 'x');
  for (let i = 0; i < 14; i++) {
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('r', 2 + Math.random() * 2);
    dot.setAttribute('fill', gsap.utils.random(['#c4623a', '#d9a03a', '#8a3b1a']));
    dot.setAttribute('cx', spoonX);
    dot.setAttribute('cy', 70);
    particles.appendChild(dot);
    gsap.to(dot, {
      attr: { cx: spoonX + gsap.utils.random(-40, 40), cy: 190 },
      duration: gsap.utils.random(.4, .7),
      ease: 'power2.in',
      onComplete: () => dot.remove()
    });
  }
}

// ---------- State mapping: the lid goes on only after the hand is gone for 800 ms (no flicker) ----------
const lidState = (v) => {
  const now = performance.now();
  if (v > 0.5) {
    goneSince = null;
    if (lidOn) {
      lidOn = false;
      gsap.to('#lid', { y: -140, x: 160, rotation: 20, opacity: 0, duration: 0.6, ease: 'power2.inOut' });
    }
  } else {
    goneSince = goneSince ?? now;
    if (!lidOn && now - goneSince > 800) {
      lidOn = true;
      gsap.to('#lid', { y: 0, x: 0, rotation: 0, opacity: 1, duration: 0.6, ease: 'power2.inOut' });
    }
  }
}

// ---------- Editable table: one row per mapping ----------
const buildTable = () => {
  mapTable.tBodies[0].innerHTML = maps.map((m, i) => `
    <tr>
      <td>${m.label}</td>
      <td><input type="number" step="0.05" data-i="${i}" data-k="inMin" value="${m.inMin}"></td>
      <td><input type="number" step="0.05" data-i="${i}" data-k="inMax" value="${m.inMax}"></td>
      <td><select data-i="${i}" data-k="curve">${CURVES.map(c => `<option ${c === m.curve ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
      <td><input type="number" step="0.05" min="0" data-i="${i}" data-k="smooth" value="${m.smooth}" ${m.apply ? 'disabled' : ''}></td>
      <td>${m.anim}</td><td>${m.type}</td><td class="live" id="live${i}">–</td>
    </tr>`).join('');

  // data-i = which mapping, data-k = which setting
  mapTable.querySelectorAll('input, select').forEach((field) => {
    field.addEventListener('change', () => {
      const m = maps[field.dataset.i];
      m[field.dataset.k] = field.tagName === 'SELECT' ? field.value : parseFloat(field.value);
      if (field.dataset.k === 'smooth') m.rebuild();
    });
  });
}

// ---------- Signals: palm position (in palms) → every mapping ----------
const signals = ({ x, y, pinch, present }, now) => {
  if (present && last) {
    const seconds = (now - last.t) / 1000;
    const step = Math.hypot(x - last.x, y - last.y);
    // a jump of more than 2 palms is a glitch, not stirring
    if (seconds > 0 && step < 2) {
      speed = speed * 0.6 + (step / seconds) * 0.4;
      total += step;
    }
  }
  if (!present) speed *= 0.85;   // slow down gently when the hand is gone
  last = present ? { x, y, t: now } : null;

  const input = { x, y, speed, total, pinch, present: present ? 1 : 0 };
  maps.forEach((m, i) => {
    if (!present && m.type === 'direct') return;   // the spoon stays where you left it
    m.update(input[m.key]);
    document.querySelector('#live' + i).textContent = `${(+m.raw).toFixed(2)} → ${(+m.value).toFixed(2)}`;
  });
  sTotal.textContent = total.toFixed(1) + ' palms';
}

// Camera: palm centre in palms, relative to the image centre
const fromHand = (now) => {
  if (!hand) return signals({ x: 0, y: 0, pinch: 1, present: false }, now);

  // Slowly averaged palm size (same fix as E4 v2): the palm size wobbles when the hand tilts, and dividing
  // by the current value made the spoon shake and the "distance stirred" grow on its own
  const kp = hand.keypoints;
  palmAvg = palmAvg === null ? Exp.palmSize(kp) : palmAvg + (Exp.palmSize(kp) - palmAvg) * 0.03;

  const palmIds = [0, 5, 9, 13, 17];   // wrist + the four finger bases
  const centreX = palmIds.reduce((sum, i) => sum + kp[i].x, 0) / 5;
  const centreY = palmIds.reduce((sum, i) => sum + kp[i].y, 0) / 5;
  signals({ x: (centreX - 320) / palmAvg, y: (centreY - 240) / palmAvg, pinch: Exp.pinchDistance(kp), present: true }, now);
}

// Mouse: 50 px = 1 palm, holding the button down = pinch
const mouseMoved = (e) => {
  const box = scene.getBoundingClientRect();
  mouse = {
    x: (e.clientX - box.left - box.width / 2) / MOUSE_PALM_PX,
    y: (e.clientY - box.top - box.height / 2) / MOUSE_PALM_PX
  };
}

const fromMouse = (now) => {
  if (mouse) signals({ ...mouse, pinch: mouseDown ? 0.1 : 1, present: true }, now);
  else signals({ x: 0, y: 0, pinch: 1, present: false }, now);
}

// ---------- Every animation frame ----------
const loop = () => {
  const now = performance.now();
  if (handPose) fromHand(now);
  else fromMouse(now);

  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (hand) Exp.drawHand(octx, hand.keypoints);

  if (handPose) sHand.textContent = hand ? 'seen' : 'not seen';
  else sHand.textContent = mouse ? 'mouse' : 'mouse gone';
  sFps.textContent = handPose ? fps.value.toFixed(1) : '–';
  requestAnimationFrame(loop);
}

// ---------- Camera + HandPose ----------
const startCamera = async () => {
  startBtn.disabled = true;
  try {
    await Exp.startCamera(video, overlay);
    statusText.textContent = 'Loading HandPose…';
    handPose = await Exp.withTimeout(ml5.handPose({ maxHands: 1, flipped: true, modelType: 'full' }), 45000);
    handPose.detectStart(video, (results) => {
      fps.tick();
      hand = results[0] || null;
    });
    statusText.textContent = 'Hold your hand over the pot and stir. Pinch to add spice. Take your hand away and the lid goes on.';
  } catch (err) {
    startBtn.disabled = false;
    handPose = null;
    statusText.textContent = Exp.cameraMessage(err);
    console.error(err);
  }
}

// Write the current settings of every mapping to the log
const logMappings = () => {
  log.line(`mapping @ ${new Date().toLocaleTimeString()} (${handPose ? 'camera' : 'mouse'})`);
  maps.forEach(m => log.line(`  ${m.label} [${m.inMin}..${m.inMax}] ${m.curve} smooth ${m.smooth}s → ${m.anim} (${m.type})`));
}

init();
