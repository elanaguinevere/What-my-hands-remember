// ============================================================================
// pinch.js — one pinch = one spice (from experiments/1-ml5/e5-pinch-classifier, v2 — 16 Nov)
// ============================================================================
//
// The classifier sends a result ~14 times per second: { open, fist, pinch },
// each a confidence from 0 to 1. Turning that stream into "one pinch, two
// pinches, three…" needs care, because the network sometimes flickers.
//
// The counter is either ARMED (ready to count) or DISARMED (just counted):
//
//   armed:    pinch ≥ minConf for `inARow` results in a row → count 1, disarm
//   disarmed: another shape (open or fist) ≥ rearm for `rearmRow` results in a row → arm again
//
// So the visitor has to pinch, let go, and pinch again. On top of that, two
// pinches must be at least `minGap` ms apart.
//
// Why v2: v1 re-armed after ONE non-pinch result. While a pinch was held, the
// network sometimes flickered to fist/open for a single result, and the same
// pinch counted again (camera test: 9 spices for 3 pinches).
//
// Usage (steps/spices.js):
//   const counter = new PinchCounter();
//   if (counter.update(confidences)) addSpice();
// ============================================================================

const DEFAULT_OPTIONS = {
  minConf: 0.75,   // pinch confidence needed
  inARow: 3,       // … for this many results in a row
  rearm: 0.6,      // confidence of another shape needed to re-arm
  rearmRow: 3,     // … for this many results in a row
  minGap: 500      // ms between two counted pinches
};

export class PinchCounter {
  constructor(options = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.reset();
  }

  reset() {
    this.armed = true;
    this.streak = 0;       // results in a row with a confident pinch
    this.armStreak = 0;    // results in a row with a confident other shape
    this.count = 0;        // pinches counted so far
    this.lastAt = -1e9;    // time of the last counted pinch ("very long ago")
  }

  // confidences = { open, fist, pinch } → returns true when a pinch was counted
  update(confidences, now = performance.now()) {
    const options = this.options;

    // The shape with the highest confidence
    const topShape = Object.keys(confidences).reduce((best, shape) =>
      (confidences[best] >= confidences[shape] ? best : shape));

    if (this.armed) {
      if (confidences.pinch >= options.minConf) this.streak += 1;
      else this.streak = 0;

      if (this.streak >= options.inARow) {
        this.streak = 0;
        if (now - this.lastAt < options.minGap) return false;   // too soon after the last one
        this.armed = false;
        this.armStreak = 0;
        this.count += 1;
        this.lastAt = now;
        return true;
      }
    } else {
      const otherShapeIsClear = topShape !== 'pinch' && confidences[topShape] >= options.rearm;
      if (otherShapeIsClear) this.armStreak += 1;
      else this.armStreak = 0;

      if (this.armStreak >= options.rearmRow) {
        this.armed = true;
        this.armStreak = 0;
      }
    }
    return false;
  }
}
