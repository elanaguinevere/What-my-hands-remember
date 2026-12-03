// ============================================================================
// coach.js — the small camera preview, and a coach that helps when tracking goes wrong
// ============================================================================
//
// Findings this is built on:
//   E5  a round failed because the hand was out of view 77% of the time, and
//       nothing told the visitor → "I can't see your hand" after 1.5 s
//   E9  light and hand-framing checks (measured 2× per second in models.js)
//       → "come closer", "turn on a light in front of you"
//   E1  below ~10 fps it's unplayable → offer the mouse (once)
//
// Only ONE tip is shown at a time, the most important one first:
//   no hand / no face  >  hand too close / far / at the edge  >  light
// A warning has to last a moment before it's shown, so a single bad frame
// doesn't make the tip flicker.
//
// The preview (bottom right) also draws the points the model sees, so the
// visitor can tell at a glance that their hand is being followed.
// ============================================================================

import { machines, values } from '../state.js';
import { bus } from '../core/bus.js';
import { story } from '../story.js';
import { notice } from '../ui.js';
import { getActiveDetector } from './models.js';

const NO_HAND_AFTER = 1500;    // ms without a hand/face before the tip appears
const FRAMING_AFTER = 1000;    // ms a framing warning must last
const LIGHT_AFTER = 3000;      // ms a light warning must last
const SLOW_FPS = 10;           // E1: below this it's too slow to play
const SLOW_AFTER = 5000;       // ms of slow fps before we offer the mouse

const coachEl = document.getElementById('coach');
const canvas = document.getElementById('pip-points');
const ctx = canvas.getContext('2d');

const lastSeen = { hand: 0, face: 0 };   // when the model last found a hand / a face
let lastDetector = null;
let framingSince = null;
let lightSince = null;
let slowSince = null;
let offeredMouse = false;

export function initCoach() {
  bus.on('hand', hand => {
    if (hand) lastSeen.hand = performance.now();
    drawPoints(hand ? hand.keypoints : null, 5);
  });
  bus.on('face', face => {
    if (face) lastSeen.face = performance.now();
    // only the points around the eyes, brows and mouth (the ones the taste step uses)
    drawPoints(face ? [61, 291, 13, 14, 105, 334, 159, 145, 386, 374, 33, 133, 362, 263].map(i => face.keypoints[i]) : null, 3);
  });
  setInterval(update, 250);
}

// Draw the keypoints on the preview. The model gives mirrored coordinates
// (flipped: true), and the preview video is mirrored with CSS, so they line up.
function drawPoints(points, radius) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!points) return;
  ctx.fillStyle = '#ffd27a';
  for (const point of points) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function update() {
  const now = performance.now();
  const detector = getActiveDetector();   // 'hand' | 'face' | null

  // Nothing to coach without a running camera model
  if (!detector || !machines.input.is('camera') || !machines.session.is('running')) {
    show('');
    lastDetector = detector;
    slowSince = null;
    if (!detector) ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  // A model just started: give the visitor a moment before complaining
  if (detector !== lastDetector) {
    lastSeen[detector] = now;
    lastDetector = detector;
  }

  const { framing, light, fps } = values.get();

  framingSince = framing?.status === 'warn' && framing.detail !== 'no hand seen' ? (framingSince ?? now) : null;
  lightSince = light?.status === 'warn' ? (lightSince ?? now) : null;

  let tip = '';
  if (now - lastSeen[detector] > NO_HAND_AFTER) {
    tip = detector === 'hand' ? story.coach.noHand : story.coach.noFace;
  } else if (detector === 'hand' && framingSince !== null && now - framingSince > FRAMING_AFTER) {
    tip = framing.fix;
  } else if (lightSince !== null && now - lightSince > LIGHT_AFTER) {
    tip = light.fix;
  }
  show(tip);

  // Too slow to play? Offer the mouse, once per visit.
  slowSince = fps > 0 && fps < SLOW_FPS ? (slowSince ?? now) : null;
  if (!offeredMouse && slowSince !== null && now - slowSince > SLOW_AFTER) {
    offeredMouse = true;
    offerMouse();
  }
}

function show(text) {
  if (coachEl.textContent === text) return;
  coachEl.textContent = text;
  coachEl.classList.toggle('show', !!text);
}

async function offerMouse() {
  const choice = await notice({
    title: story.coach.slowTitle,
    text: story.coach.slowText,
    actions: { camera: story.coach.keepCamera, mouse: story.coach.useMouse }
  });
  if (choice === 'mouse') machines.input.send('MOUSE');
}
