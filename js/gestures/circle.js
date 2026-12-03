// ============================================================================
// circle.js — count circles (grinding with a fist, stirring with an open hand)
// (from experiments/1-ml5/e4-circles, v2 — 16 Nov)
// ============================================================================
//
// THE IDEA
// Keep the hand positions of the last 2.5 seconds. Find the circle that fits
// those points best. Then, every frame, measure the ANGLE of the hand around
// that circle's centre. Add up how much the angle changed: a full 360°
// (2π radians) is one turn.
//
//           −90°
//             │   ● hand
//             │  /
//    180° ────●──── 0°      angle = Math.atan2(y − centreY, x − centreX)
//          centre
//             │             (y grows DOWNWARDS in an image, so the angle
//            90°             grows when the hand goes clockwise on screen)
//
// The angle changes are added WITH their sign (clockwise +, anticlockwise −),
// so moving back and forth cancels out and doesn't count.
//
// WHEN DOES A MOVEMENT COUNT? Only when it really looks like a circle:
//   - the fitted radius is between minRadius and maxRadius (in palms)
//   - the points lie close to that circle   (cv: how much the distances to the centre vary)
//   - the path is not a straight line        (flat: 0 = a line, 1 = perfectly round)
//
// WHAT CHANGED IN v2 (and why)
// - v1 used the AVERAGE of the points as the centre. That only works when the
//   last 1.5 s contain a whole circle; slow circles (≥ 4 s per turn, which is
//   what mom asks for) stopped counting. v2 fits a circle through the points,
//   so a part of a circle is enough.
// - v1 divided the pixel position by the CURRENT palm size. When the hand
//   tilts while circling, the palm size changes with the circle and the path
//   got extra loops (test 16 Nov: 5 circles → 16 turns). v2 measures angles in
//   plain pixels (an angle doesn't depend on the distance to the camera) and
//   uses the palm size only to check the radius.
//
// Usage (steps/grind.js, steps/stir.js):
//   const tracker = new CircleTracker();
//   tracker.updateHand(hand, now, shapeIsRight);   // every camera frame
//   tracker.add(mouseX, mouseY, now, true, 40);    // or: every mouse move (40 px = 1 palm)
//   tracker.turns   // how many turns so far
//   tracker.speed   // turns per second (over the last second)
//
// Experiment e4 also reads pts, cx, cy, r, scale, cv, flat, round, locked and
// changes `options` live with its sliders, so keep those names.
// ============================================================================

import { palmSize, palmCentre } from './hand.js';


// ---------- Math helpers ----------

// The circle that best fits a list of points ("least squares", Kåsa method).
//
// Every circle can be written as  x² + y² + D·x + E·y + F = 0.
// We look for the D, E and F that make that equation as close to 0 as
// possible for ALL points together. That gives 3 equations with 3 unknowns
// (the "normal equations"), which we solve with Cramer's rule (determinants).
// From D, E, F we get the centre (−D/2, −E/2) and the radius.
//
// You don't need to follow every line: it takes points, it returns
// { cx, cy, r } (or null if the points don't form a circle at all).
function fitCircle(rawPoints) {
  const n = rawPoints.length;

  // Work relative to the average point, so the numbers stay small
  // (pixels around 320, squared and summed, become huge and lose precision)
  const meanX = rawPoints.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = rawPoints.reduce((sum, p) => sum + p.y, 0) / n;
  const points = rawPoints.map(p => ({ x: p.x - meanX, y: p.y - meanY }));

  // Sums we need for the equations (sxx = sum of x·x, sxz = sum of x·z, …)
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  for (const { x, y } of points) {
    const z = x * x + y * y;
    sx += x; sy += y;
    sxx += x * x; syy += y * y; sxy += x * y;
    sxz += x * z; syz += y * z; sz += z;
  }

  // The 3 equations as a matrix:  A · [D, E, F] = b
  const A = [
    [sxx, sxy, sx],
    [sxy, syy, sy],
    [sx,  sy,  n ]
  ];
  const b = [-sxz, -syz, -sz];

  // Determinant of a 3 × 3 matrix
  const det = m =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
    - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

  const detA = det(A);
  if (Math.abs(detA) < 1e-12) return null;   // no unique answer (e.g. all points on one line)

  // Cramer's rule: unknown i = det(A with column i replaced by b) / det(A)
  const withColumnReplaced = i => A.map((row, r) => row.map((value, c) => (c === i ? b[r] : value)));
  const D = det(withColumnReplaced(0)) / detA;
  const E = det(withColumnReplaced(1)) / detA;
  const F = det(withColumnReplaced(2)) / detA;

  const cx = -D / 2;
  const cy = -E / 2;
  const radiusSquared = cx * cx + cy * cy - F;
  if (!(radiusSquared > 0)) return null;   // written this way so NaN also returns null
  return { cx: cx + meanX, cy: cy + meanY, r: Math.sqrt(radiusSquared) };   // shift back to pixels
}

// The change between two angles, kept between −π and π.
// (Going from 179° to −179° is a step of 2°, not of −358°.)
// A jump bigger than `limit` radians is a detection glitch, not a real movement → 0.
function angleStep(change, limit = 1.2) {
  if (change > Math.PI) change -= 2 * Math.PI;
  if (change < -Math.PI) change += 2 * Math.PI;
  return Math.abs(change) > limit ? 0 : change;
}

// How round is the cloud of points? Short axis ÷ long axis.
// 0 = all points on a line (e.g. waving), 1 = perfectly round.
// (Math: the square root of the ratio of the two eigenvalues of the 2 × 2 covariance matrix.)
function flatness(points) {
  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;

  // Covariance matrix [[a, b], [b, c]]: how much the points spread in x, in y, and together
  let a = 0, b = 0, c = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    a += dx * dx; b += dx * dy; c += dy * dy;
  }
  a /= n; b /= n; c /= n;

  // Eigenvalues of a 2 × 2 matrix = the spread along the long and the short axis
  const half = (a + c) / 2;
  const root = Math.sqrt(Math.max(0, (a - c) ** 2 / 4 + b * b));
  const longAxis = half + root;
  const shortAxis = half - root;
  return longAxis > 0 ? Math.sqrt(Math.max(0, shortAxis) / longAxis) : 0;
}


// ---------- The tracker ----------

const DEFAULT_OPTIONS = {
  window: 2500,      // ms of points to keep
  minRadius: 0.35,   // palms
  maxRadius: 4,      // palms
  maxCv: 0.3,        // how much the distances to the centre may vary (0.3 = 30%)
  minFlat: 0.25,     // minimum roundness of the point cloud
  lockFrames: 10,    // frames in a row needed to start (or stop) counting
  maxGap: 300        // ms without a hand that are still bridged
};

export class CircleTracker {
  constructor(options = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.reset();
  }

  reset() {
    this.pts = [];            // recent points: { x, y, t (ms), s (palm size) }
    this.total = 0;           // summed angle in radians (+ clockwise, − anticlockwise)
    this.lastAngle = null;    // angle of the previous point
    this.turnLog = [];        // angle steps of the last second, for the speed
    this.scale = 1;           // median palm size in pixels
    this.cx = 0;              // fitted centre (pixels)
    this.cy = 0;
    this.r = 0;               // fitted radius (palms)
    this.cv = 1;              // variation of the distances to the centre
    this.flat = 0;            // roundness of the point cloud
    this.round = false;       // does THIS frame look like a circle?
    this.locked = false;      // are we counting? (round for long enough)
    this.streak = 0;          // frames in a row that disagree with `locked`
    this.countedUntil = 0;    // points up to this time have already been counted
  }

  // Start over (but keep the total)
  lose() {
    this.pts = [];
    this.lastAngle = null;
    this.round = false;
    this.locked = false;
    this.streak = 0;
  }

  // A frame without a hand. Fast movement blurs the hand and HandPose misses
  // it in up to ~40% of frames (E4 test 16 Nov), so short gaps are bridged;
  // only a gap longer than maxGap starts over.
  miss(now = performance.now()) {
    const lastPoint = this.pts.at(-1);
    if (!lastPoint || now - lastPoint.t > this.options.maxGap) this.lose();
  }

  // From a HandPose hand: the palm centre in pixels, the palm size as the scale.
  // counts = false → follow the hand but don't add turns (e.g. wrong hand shape)
  updateHand(hand, now, counts = true) {
    if (!hand) {
      this.miss(now);
      return 0;
    }
    const centre = palmCentre(hand.keypoints);
    return this.add(centre.x, centre.y, now, counts, palmSize(hand.keypoints));
  }

  // Add one point. x, y in pixels; scale = how many pixels make one palm (mouse mode: 40).
  // Returns the angle step that was counted (radians), or 0.
  add(x, y, now = performance.now(), counts = true, scale = 1) {
    const options = this.options;

    // --- 1. Keep only the points of the last `window` ms ---
    this.pts.push({ x, y, t: now, s: scale });
    while (this.pts.length && now - this.pts[0].t > options.window) this.pts.shift();
    if (this.pts.length < 10) {
      // Too few points to say anything yet
      this.lastAngle = null;
      this.round = false;
      return 0;
    }

    // --- 2. Fit a circle and judge how round the movement is ---
    const fit = fitCircle(this.pts);
    this.flat = flatness(this.pts);

    const palmSizes = this.pts.map(p => p.s).sort((a, b) => a - b);
    this.scale = palmSizes[Math.floor(palmSizes.length / 2)] || 1;   // median palm size

    if (fit) {
      this.cx = fit.cx;
      this.cy = fit.cy;
      this.r = fit.r / this.scale;   // radius in palms
      // cv = standard deviation of the distances to the centre ÷ radius
      const distances = this.pts.map(p => Math.hypot(p.x - fit.cx, p.y - fit.cy));
      const variance = distances.reduce((sum, d) => sum + (d - fit.r) ** 2, 0) / distances.length;
      this.cv = Math.sqrt(variance) / fit.r;
    } else {
      this.r = 0;
      this.cv = 1;
    }

    this.round = !!fit
      && this.r >= options.minRadius
      && this.r <= options.maxRadius
      && this.cv <= options.maxCv
      && this.flat >= options.minFlat;

    // --- 3. Lock on / let go (hysteresis) ---
    // Start counting after `lockFrames` round frames in a row; stop after as
    // many non-round ones. A wave flickers in and out of "round"; a real circle stays round.
    if (this.round === this.locked) this.streak = 0;
    else this.streak += 1;

    const angleOf = point => Math.atan2(point.y - this.cy, point.x - this.cx);

    if (this.streak >= options.lockFrames) {
      this.locked = !this.locked;
      this.streak = 0;

      // Just locked on: also count the arc that's already in the window
      // (otherwise ~0.4 turn is lost at every start). Skip points counted before.
      if (this.locked && counts) {
        for (let i = 1; i < this.pts.length - 1; i++) {
          const previous = this.pts[i - 1];
          if (previous.t >= this.countedUntil) {
            this.total += angleStep(angleOf(this.pts[i]) - angleOf(previous));
          }
        }
        this.lastAngle = angleOf(this.pts.at(-2));
      }
    }

    // --- 4. How far did the angle move since the previous point? ---
    const angle = Math.atan2(y - this.cy, x - this.cx);
    let step = 0;
    if (this.lastAngle !== null) {
      // After missed frames the hand may have moved further, so allow a bigger
      // step: grows with the time since the previous point, from 1.2 up to 2.6 rad
      // (always safely below π, where the direction would become ambiguous)
      const msSincePrevious = now - this.pts.at(-2).t;
      const limit = Math.min(2.6, Math.max(1.2, 1.2 * msSincePrevious / 40));
      step = angleStep(angle - this.lastAngle, limit);
    }
    this.lastAngle = angle;

    // --- 5. Count it ---
    if (!this.locked || !counts) return 0;
    this.total += step;
    this.countedUntil = now;   // never count these points again when re-locking
    this.turnLog.push({ t: now, dA: step });
    while (this.turnLog.length && now - this.turnLog[0].t > 1000) this.turnLog.shift();
    return step;
  }

  // Number of turns (one turn = 2π radians)
  get turns() {
    return Math.abs(this.total) / (2 * Math.PI);
  }

  // Turns per second, over the last second
  get speed() {
    const lastSecond = this.turnLog.reduce((sum, entry) => sum + entry.dA, 0);
    return Math.abs(lastSecond) / (2 * Math.PI);
  }

  get dir() {
    if (this.total === 0) return '–';
    return this.total > 0 ? 'clockwise' : 'anticlockwise';
  }
}
