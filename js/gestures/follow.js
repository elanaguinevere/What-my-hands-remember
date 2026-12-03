// ============================================================================
// follow.js — where is the hand? (for tools that follow your hand)
// ============================================================================
//
// The "direct" mapping from experiment E8: palm position → tool position.
// It feels like holding the spoon instead of using a remote control.
//
//   const follower = new HandFollower();
//   const pos = follower.update(hand);   // → { x, y } in palms from the image centre, or null
//
// x: −3 … 3 is about the width of the camera image, y: −2 … 2 the height.
//
// The E8 finding (v1.1): divide by a SLOWLY averaged palm size. The palm size
// wobbles when the hand tilts; dividing by the current value made the spoon
// shake and the "distance stirred" grow on its own.
// ============================================================================

import { palmSize, palmCentre } from './hand.js';

const PALM_AVERAGING = 0.03;   // how fast the averaged palm size follows the real one (3% per frame)

export class HandFollower {
  constructor({ width = 640, height = 480 } = {}) {
    this.width = width;      // camera image size in pixels
    this.height = height;
    this.palmAvg = null;     // slowly averaged palm size (px)
    this.present = false;
    this.x = 0;
    this.y = 0;
  }

  update(hand) {
    if (!hand) {
      this.present = false;
      return null;
    }
    const keypoints = hand.keypoints;
    const palm = palmSize(keypoints);
    if (this.palmAvg === null) this.palmAvg = palm;
    else this.palmAvg += (palm - this.palmAvg) * PALM_AVERAGING;

    const centre = palmCentre(keypoints);
    this.x = (centre.x - this.width / 2) / this.palmAvg;
    this.y = (centre.y - this.height / 2) / this.palmAvg;
    this.present = true;
    return { x: this.x, y: this.y };
  }
}

// Mouse version: the position inside an element, in "palms" from its centre
// (pixelsPerPalm: how many screen pixels count as one palm)
export function mouseToPalms(event, element, pixelsPerPalm = 50) {
  const box = element.getBoundingClientRect();
  return {
    x: (event.clientX - box.left - box.width / 2) / pixelsPerPalm,
    y: (event.clientY - box.top - box.height / 2) / pixelsPerPalm
  };
}
