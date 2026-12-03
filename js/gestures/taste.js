// ============================================================================
// taste.js — read the visitor's face while tasting
// (from experiments/1-ml5/e6-taste-facemesh, v3 — 16 Nov)
// ============================================================================
//
// FaceMesh gives 468 keypoints on the face. We use a few of them to measure
// 5 things: mouth width, how far the mouth corners are lifted, eyebrow height,
// how open the mouth is, and how open the eyes are.
//
// Every face is different, so we first CALIBRATE: the visitor keeps a neutral
// face for 40 frames, and the median of those becomes their personal
// "baseline". After that, everything is measured as a CHANGE from the baseline:
//
//   smile ("just right") = mouth > 15% wider  AND corners > 1.5 higher (% of face height)
//                          held for 1.2 s
//   too spicy            = eyes > 22% more closed AND eyebrows > 4% lower
//                          held for 0.6 s, and not while smiling
//
// Why v3: the concept's rule ("mouth open + eyes scrunched") didn't match how
// people really react. Measured with the camera on 16 Nov:
//   smile → width +38.6%, corners +4.0, brows +2.8%, eyes +44%
//   spicy → width +4–7%,  corners ≈ 0,  brows −5.6 to −7.8%, eyes +35–38%, mouth stays closed
// The eyes scrunch in BOTH reactions, so they only count together with the brows.
//
// Usage (steps/taste.js):
//   const taste = new TasteDetector();
//   const event = taste.update(face);   // every frame → 'calibrated' | 'right' | 'too-spicy' | null
// ============================================================================

// FaceMesh keypoint numbers we use ("right"/"left" = the person's own right/left)
const FACE = {
  RIGHT_CHEEK: 234, LEFT_CHEEK: 454,          // face width
  FOREHEAD: 10, CHIN: 152,                    // face height
  MOUTH_RIGHT: 61, MOUTH_LEFT: 291,           // mouth corners
  UPPER_LIP: 13, LOWER_LIP: 14,               // middle of the lips (inner edge)
  RIGHT_BROW: 105, LEFT_BROW: 334,
  RIGHT_EYE_TOP: 159, RIGHT_EYE_BOTTOM: 145, RIGHT_EYE_OUTER: 33, RIGHT_EYE_INNER: 133,
  LEFT_EYE_TOP: 386,  LEFT_EYE_BOTTOM: 374,  LEFT_EYE_INNER: 362, LEFT_EYE_OUTER: 263
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp01 = value => Math.min(1, Math.max(0, value));
// The middle value after sorting (unlike the average, one weird frame doesn't pull it away)
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// Measure one face. Everything is divided by the face size, so distance to the camera doesn't matter.
export function measureFace(k) {
  const faceWidth = dist(k[FACE.RIGHT_CHEEK], k[FACE.LEFT_CHEEK]);
  const faceHeight = dist(k[FACE.FOREHEAD], k[FACE.CHIN]);

  // Remember: y grows DOWNWARDS, so "lips middle y − corners y" is positive when the corners are higher
  const lipsMiddleY = (k[FACE.UPPER_LIP].y + k[FACE.LOWER_LIP].y) / 2;
  const cornersY = (k[FACE.MOUTH_RIGHT].y + k[FACE.MOUTH_LEFT].y) / 2;

  // Eye openness = eye height ÷ eye width (so it doesn't depend on the eye's size)
  const rightEye = dist(k[FACE.RIGHT_EYE_TOP], k[FACE.RIGHT_EYE_BOTTOM]) / dist(k[FACE.RIGHT_EYE_OUTER], k[FACE.RIGHT_EYE_INNER]);
  const leftEye = dist(k[FACE.LEFT_EYE_TOP], k[FACE.LEFT_EYE_BOTTOM]) / dist(k[FACE.LEFT_EYE_INNER], k[FACE.LEFT_EYE_OUTER]);

  return {
    width: dist(k[FACE.MOUTH_RIGHT], k[FACE.MOUTH_LEFT]) / faceWidth,                  // mouth width
    lift: (lipsMiddleY - cornersY) / faceHeight,                                       // corners above the middle of the lips
    brow: (dist(k[FACE.RIGHT_BROW], k[FACE.RIGHT_EYE_TOP]) + dist(k[FACE.LEFT_BROW], k[FACE.LEFT_EYE_TOP])) / 2 / faceHeight,  // eyebrow → upper eyelid
    open: dist(k[FACE.UPPER_LIP], k[FACE.LOWER_LIP]) / faceHeight,                     // gap between the lips
    eye: (rightEye + leftEye) / 2
  };
}

const DEFAULT_OPTIONS = {
  calFrames: 40,      // neutral frames for the baseline
  smileWidth: 15,     // % wider mouth for a full smile
  smileLift: 1.5,     // corners up (% of face height) for a full smile
  warmHold: 1200,     // ms the smile must be held
  spicyEyes: 22,      // % more closed eyes for full "spicy"
  spicyBrow: 4,       // % lower brows for full "spicy"
  spicyHold: 600,     // ms the spicy face must be held
  cooldown: 3000      // ms after an event before the next one can happen
};

// Keeps track of since when a level has been "on".
// It switches on at full strength (> 0.99) and stays on while above 0.7.
// (Two thresholds = hysteresis, see core/mapping.js. v3.1: a smile flickers around one threshold.)
function holdingSince(since, level, now) {
  if (since !== null) return level > 0.7 ? since : null;
  return level > 0.99 ? now : null;
}

export class TasteDetector {
  constructor(options = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.recalibrate();
  }

  recalibrate() {
    this.baseline = null;     // the neutral face, once calibrated
    this.frames = [];         // neutral frames collected so far
    this.warmth = 0;          // 0..1, how much the visitor smiles
    this.spicy = 0;           // 0..1, how much they pull a "too spicy" face
    this.warmSince = null;    // since when they've been smiling (ms), or null
    this.spicySince = null;
    this.until = 0;           // no new event before this time (cooldown)
    this.rearmed = true;      // false right after an event, until the face relaxes
    this.changes = null;      // the last changes compared with the baseline, in % (for diagnostics)
  }

  get calibrated() { return !!this.baseline; }
  get progress() { return this.baseline ? 1 : this.frames.length / this.options.calFrames; }

  update(face, now = performance.now()) {
    if (!face) {
      this.warmSince = null;
      this.spicySince = null;
      return null;
    }
    const options = this.options;
    const m = measureFace(face.keypoints);

    // --- Calibrating: collect neutral frames, then take the median of each measurement ---
    if (!this.baseline) {
      this.frames.push(m);
      if (this.frames.length < options.calFrames) return null;
      this.baseline = {};
      for (const key of Object.keys(m)) {
        this.baseline[key] = median(this.frames.map(frame => frame[key]));
      }
      return 'calibrated';
    }

    // --- Compare with the baseline (all in %) ---
    const base = this.baseline;
    const widthChange = (m.width / base.width - 1) * 100;   // + = wider mouth
    const liftChange = (m.lift - base.lift) * 100;          // + = corners higher
    const browChange = (m.brow / base.brow - 1) * 100;      // − = brows lower
    const eyesClosing = (1 - m.eye / base.eye) * 100;       // + = eyes more closed
    this.changes = { width: widthChange, lift: liftChange, brow: browChange, eyes: eyesClosing };

    // Both parts of a reaction must be there, so take the SMALLEST of the two
    this.warmth = Math.min(clamp01(widthChange / options.smileWidth), clamp01(liftChange / options.smileLift));
    this.spicy = Math.min(clamp01(eyesClosing / options.spicyEyes), clamp01(-browChange / options.spicyBrow));
    if (this.warmth > 0.5) this.spicy *= 0.3;   // the eyes also scrunch when smiling

    return this.decide(now);
  }

  // Turns warmth / spicy into an event. Mouse mode sets warmth and spicy itself and calls this directly.
  decide(now = performance.now()) {
    const options = this.options;

    // After an event, the face must relax before the next one
    // (in v1 a long smile counted again every 3 s)
    if (!this.rearmed && this.warmth < 0.5 && this.spicy < 0.3) this.rearmed = true;
    if (now < this.until || !this.rearmed) return null;

    this.warmSince = holdingSince(this.warmSince, this.warmth, now);
    this.spicySince = holdingSince(this.spicySince, this.spicy, now);

    if (this.spicySince !== null && now - this.spicySince > options.spicyHold) {
      this.until = now + options.cooldown;
      this.spicySince = null;
      this.rearmed = false;
      return 'too-spicy';
    }
    if (this.warmSince !== null && now - this.warmSince > options.warmHold) {
      this.until = now + options.cooldown;
      this.warmSince = null;
      this.rearmed = false;
      return 'right';
    }
    return null;
  }
}
