// ============================================================================
// mapping.js — turn a hand signal into an animation value (from experiment E8)
// ============================================================================
//
// A "mapping" connects a number from the camera (e.g. stirring speed) to
// something on screen (e.g. how visible the steam is). It goes in 4 steps:
//
//   1. normalise  the input range → 0..1     speed 0.2 → 0,  speed 1.2 → 1
//   2. ease       bend that 0..1 with a GSAP ease curve, so it feels natural
//   3. scale      0..1 → the output range    e.g. opacity 0..1, or a colour
//   4. apply      set it on the element (optionally smoothed with gsap.quickTo)
//
// Example (from steps/stir.js):
//
//   const steam = new Mapping({
//     inMin: 0.2, inMax: 1.2,     // turns per second that matter
//     curve: 'power2.out',        // fast at first, then levelling off
//     target: '#steam', prop: 'opacity',
//     smooth: 0.8                 // seconds to glide to a new value (hides jitter)
//   });
//   steam.update(tracker.speed);  // call this every frame
//
// Instead of target + prop you can pass `apply: (value, curved) => { … }` to
// do anything you like with the result.
//
// `type` is only a label for the reader:
//   'direct' | 'continuous' | 'accumulate' | 'event' | 'state'
// ============================================================================

const DEFAULTS = {
  inMin: 0, inMax: 1,      // input range
  outMin: 0, outMax: 1,    // output range
  curve: 'none',           // GSAP ease name ('none' = straight line)
  smooth: 0.2,             // seconds of smoothing (0 = jump straight to the value)
  type: 'continuous',
  value: 0,                // last output value
  raw: 0                   // last input value
};

export class Mapping {
  constructor(options) {
    // Copy the defaults and then the options onto `this` (options win)
    Object.assign(this, DEFAULTS, options);

    // parseEase turns a name like 'power2.out' into a function: 0..1 → 0..1
    this.ease = window.gsap.parseEase(this.curve);

    // quickTo makes a fast "tween to this value" function for one property
    const canSmooth = this.target && this.smooth > 0;
    this.setter = canSmooth
      ? window.gsap.quickTo(this.target, this.prop, { duration: this.smooth, ease: 'power2.out' })
      : null;
  }

  update(input) {
    this.raw = input;

    // 1. Normalise to 0..1 and clamp (values outside the range stick to 0 or 1).
    //    `|| 1` avoids dividing by zero when inMin === inMax.
    const range = (this.inMax - this.inMin) || 1;
    const t = Math.min(1, Math.max(0, (input - this.inMin) / range));

    // 2. Ease
    const curved = this.ease(t);

    // 3. Scale to the output range
    this.value = this.outMin + (this.outMax - this.outMin) * curved;

    // 4. Apply
    if (this.apply) {
      this.apply(this.value, curved);
    } else if (this.setter) {
      this.setter(this.value);
    } else if (this.target) {
      window.gsap.set(this.target, { [this.prop]: this.value });
    }
    return this.value;
  }
}

// ----------------------------------------------------------------------------
// trigger(): fire ONCE when a value goes above `on`, then wait until it drops
// below `off` before it can fire again.
//
// This is called HYSTERESIS: two different thresholds, so a value that wobbles
// around one threshold (0.89, 0.91, 0.89, 0.91…) doesn't fire again and again.
//
//   const pour = trigger({ on: 0.9, off: 0.3, fire: () => pourSpice() });
//   pour(0.95);  // fires
//   pour(0.92);  // nothing (not re-armed yet)
//   pour(0.2);   // re-armed
//   pour(0.95);  // fires again
// ----------------------------------------------------------------------------
export function trigger({ on = 0.9, off = 0.3, fire }) {
  let armed = true;
  return value => {
    if (armed && value > on) {
      armed = false;
      fire(value);
    } else if (!armed && value < off) {
      armed = true;
    }
    return armed;
  };
}
