// ============================================================================
// chop.js — detect one chop (ported from experiments/1-ml5/e2-chop)
// ============================================================================
//
// We follow the WRIST up and down and calculate its vertical speed.
// A chop is a small state machine of its own:
//
//   'ready' ──(hand moves down fast)──▶ 'down' ──(hand moves up again)──▶ 'ready'
//                                                 └─ if it went down far enough: CHOP!
//
// "Too fast": every fast downward stroke is counted. More than `fast` strokes
// within one second → 'too-fast', and no chops count until the visitor slows down.
//
// Units: positions are in PALMS (see hand.js), speed in palms per second.
// The palm size is SLOWLY averaged (3% per frame), like in E4 v2 and E8 v1.1:
// dividing by the current palm size made the position wobble whenever the
// hand tilted (the open issue after E2).
// In image coordinates y grows DOWNWARDS, so a positive speed = moving down.
//
// Usage (steps/chop.js):
//   const detector = new ChopDetector();
//   const event = detector.update(hand);   // every frame → 'chop' | 'too-fast' | null
// ============================================================================

import { palmSize, KP } from './hand.js';

const DEFAULT_OPTIONS = {
  down: 2.5,    // palms/s downwards that starts a chop
  up: 0.5,      // palms/s upwards that ends it
  drop: 2,      // how far (palms) the hand must have gone down to count
  fast: 3.5,    // more strokes than this in 1 s = too fast
  smooth: 0.5   // smoothing: 0 = none, closer to 1 = smoother but slower to react
};

export class ChopDetector {
  constructor(options = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.palmAvg = null;      // slowly averaged palm size (px); kept when the hand is lost
    this.reset();
  }

  reset() {
    this.state = 'ready';     // 'ready' | 'down'
    this.smoothY = null;      // smoothed wrist height (palms)
    this.lastY = null;        // smoothY of the previous frame
    this.lastT = null;        // time of the previous frame (ms)
    this.speed = 0;           // palms per second, + = down
    this.topY = null;         // highest point before the current chop
    this.bottomY = null;      // lowest point during the current chop
    this.strokeTimes = [];    // times of the fast downward strokes in the last second
    this.strokeDir = null;    // 'down' | 'up' — so one stroke is only counted once
    this.tooFast = false;
  }

  // The hand disappeared: start over, but remember the strokes (so "too fast" doesn't reset)
  lose() {
    const strokes = this.strokeTimes;
    this.reset();
    this.strokeTimes = strokes;
  }

  update(hand, now = performance.now()) {
    if (!hand) {
      this.lose();
      return null;
    }
    const options = this.options;
    const keypoints = hand.keypoints;

    // --- 1. Where is the wrist, and how fast is it moving? ---
    const palm = palmSize(keypoints);
    if (this.palmAvg === null) this.palmAvg = palm;
    else this.palmAvg += (palm - this.palmAvg) * 0.03;
    const y = keypoints[KP.WRIST].y / this.palmAvg;

    // Exponential smoothing: mix the new value with the old one (removes camera jitter)
    if (this.smoothY === null) {
      this.smoothY = y;
    } else {
      this.smoothY = this.smoothY * options.smooth + y * (1 - options.smooth);
    }

    // speed = distance / time (time in seconds)
    if (this.lastY !== null && now > this.lastT) {
      const seconds = (now - this.lastT) / 1000;
      this.speed = (this.smoothY - this.lastY) / seconds;
    }
    this.lastY = this.smoothY;
    this.lastT = now;

    // --- 2. Count fast downward strokes (for "too fast") ---
    let event = null;
    const withinLastSecond = time => now - time < 1000;

    if (this.speed > options.down && this.strokeDir !== 'down') {
      // A new fast stroke down
      this.strokeDir = 'down';
      this.strokeTimes = [...this.strokeTimes.filter(withinLastSecond), now];
      if (this.strokeTimes.length > options.fast && !this.tooFast) {
        this.tooFast = true;
        event = 'too-fast';
      }
    } else if (this.speed < -options.down) {
      this.strokeDir = 'up';
    }

    // "Too fast" only switches off once the visitor is clearly below the limit
    this.strokeTimes = this.strokeTimes.filter(withinLastSecond);
    if (this.tooFast && this.strokeTimes.length <= options.fast - 1) {
      this.tooFast = false;
    }
    if (this.tooFast) {
      this.state = 'ready';
      this.topY = this.smoothY;
      return event;
    }

    // --- 3. The chop itself ---
    if (this.state === 'ready') {
      // Remember the highest point (smallest y)
      if (this.topY === null || this.smoothY < this.topY) this.topY = this.smoothY;
      // Moving down fast enough → a chop starts
      if (this.speed > options.down) {
        this.state = 'down';
        this.bottomY = this.smoothY;
      }
    } else if (this.state === 'down') {
      // Remember the lowest point (largest y)
      this.bottomY = Math.max(this.bottomY, this.smoothY);
      // Moving up again → the chop ends. Did it go down far enough?
      if (this.speed < -options.up) {
        if (this.bottomY - this.topY >= options.drop) event = 'chop';
        this.state = 'ready';
        this.topY = this.smoothY;
      }
    }
    return event;
  }
}
