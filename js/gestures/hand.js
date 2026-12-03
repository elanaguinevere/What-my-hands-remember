// ============================================================================
// hand.js — helpers for every hand gesture
// ============================================================================
//
// HandPose gives 21 "keypoints" per hand: { x, y } positions in video pixels.
// Their order is always the same, so keypoints[0] is always the wrist and
// keypoints[8] is always the tip of the index finger:
//
//             8   12  16  20     ← fingertips
//             7   11  15  19
//         4   6   10  14  18
//         3   5    9  13  17     ← finger bases       thumb  1–4
//          2                                          index  5–8
//           1                                         middle 9–12
//                0               ← wrist              ring   13–16
//                                                     pinky  17–20
//
// THE "PALM" UNIT
// A hand close to the camera is big in pixels, a hand far away is small. To
// make gestures work at any distance, most measurements are divided by the
// palm size (wrist → base of the middle finger). "2 palms" means the same
// movement whether you stand close or far away.
// ============================================================================

// Names for the keypoint numbers, so the code says KP.INDEX_TIP instead of 8
export const KP = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_BASE: 5,  INDEX_TIP: 8,
  MIDDLE_BASE: 9, MIDDLE_TIP: 12,
  RING_BASE: 13,  RING_TIP: 16,
  PINKY_BASE: 17, PINKY_TIP: 20
};

// Distance between two points (Pythagoras)
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Palm size in pixels: wrist → base of the middle finger.
// (`|| 1` avoids dividing by zero later on.)
export function palmSize(keypoints) {
  return distance(keypoints[KP.MIDDLE_BASE], keypoints[KP.WRIST]) || 1;
}

// Centre of the palm: the average of the wrist and the four finger bases.
// Steadier than following one single point.
export function palmCentre(keypoints) {
  const ids = [KP.WRIST, KP.INDEX_BASE, KP.MIDDLE_BASE, KP.RING_BASE, KP.PINKY_BASE];
  let sumX = 0;
  let sumY = 0;
  for (const id of ids) {
    sumX += keypoints[id].x;
    sumY += keypoints[id].y;
  }
  return { x: sumX / 5, y: sumY / 5 };
}

// The 42 numbers the self-trained network learns from:
// for each of the 21 keypoints, its x and y relative to the wrist, in palms.
// (Relative to the wrist = it doesn't matter WHERE in the image the hand is.
//  In palms = it doesn't matter how far from the camera.)
export function handFeatures(keypoints) {
  const palm = palmSize(keypoints);
  const wrist = keypoints[KP.WRIST];
  const features = [];
  for (const point of keypoints) {
    features.push((point.x - wrist.x) / palm, (point.y - wrist.y) / palm);
  }
  return features;
}

// How open is the hand? The average distance from the 4 fingertips to the wrist, in palms.
// About 0.9 for a fist, about 1.9 for an open hand.
export function openness(keypoints) {
  const tips = [KP.INDEX_TIP, KP.MIDDLE_TIP, KP.RING_TIP, KP.PINKY_TIP];
  let total = 0;
  for (const tip of tips) {
    total += distance(keypoints[tip], keypoints[KP.WRIST]);
  }
  return total / 4 / palmSize(keypoints);
}

// Distance between the thumb tip and the index tip, in palms (small = pinching)
export function pinchDistance(keypoints) {
  return distance(keypoints[KP.THUMB_TIP], keypoints[KP.INDEX_TIP]) / palmSize(keypoints);
}

// Guess the hand shape with simple rules, without the trained network.
// Used until the classifier is trained, and when the visitor skips training.
// Returns a "confidence" per shape, like the network does: { open, fist, pinch }, each 0..1.
export function heuristicShape(keypoints, { pinchBelow = 0.32, fistBelow = 1.25 } = {}) {
  // Pinch: 1 when the fingertips are closer than half of pinchBelow, sliding to 0 at 1.5 × pinchBelow
  const gap = pinchDistance(keypoints);
  const pinch = Math.min(1, Math.max(0, 1 - (gap - pinchBelow * 0.5) / pinchBelow));

  // Open or fist: a simple yes/no
  const open = openness(keypoints) > fistBelow ? 1 : 0;

  // Whatever isn't pinch is shared between open and fist
  return {
    pinch,
    open: (1 - pinch) * open,
    fist: (1 - pinch) * (1 - open)
  };
}
