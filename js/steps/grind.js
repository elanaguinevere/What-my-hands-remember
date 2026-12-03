// ============================================================================
// Step 2: grind the spices — circles with a fist above the mortar
// ============================================================================
// Mapping (type 'accumulate', see core/mapping.js): the more turns, the more
// the seeds crack into powder and turn golden. Each seed cracks at its own moment.
// ============================================================================

import { story } from '../story.js';
import { CircleTracker } from '../gestures/circle.js';
import { openness } from '../gestures/hand.js';

const GOAL_TURNS = 6;
const SEEDS = 14;
const SVG_NS = 'http://www.w3.org/2000/svg';
const FIST_BELOW = 1.25;     // openness below this = a fist (see openness() in hand.js)
const MOUSE_PALM_PX = 40;    // mouse mode: 40 px counts as one palm

// Scatter SEEDS ellipses in rings around the middle of the mortar
function buildSeeds(group) {
  group.innerHTML = '';
  const seeds = [];
  for (let i = 0; i < SEEDS; i++) {
    const angle = (i / SEEDS) * Math.PI * 2;
    const ring = i % 3;   // 3 rings: 0 = inner, 2 = outer
    const seed = document.createElementNS(SVG_NS, 'ellipse');
    seed.setAttribute('cx', 320 + Math.cos(angle) * (40 + ring * 30));
    seed.setAttribute('cy', 175 + Math.sin(angle) * (10 + ring * 6));   // flatter: we look at the mortar from the side
    seed.setAttribute('rx', 9);
    seed.setAttribute('ry', 6);
    seed.setAttribute('class', 'seed');
    group.appendChild(seed);
    seeds.push(seed);
  }
  return seeds;
}

export default {
  id: 'grind',
  detector: 'hand',

  enter(ctx) {
    const text = story.grind;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);

    const seeds = buildSeeds(ctx.$('.seeds'));
    const colourAt = gsap.utils.interpolate('#6b3f1f', '#d9a03a');   // 0 = dark seed, 1 = golden powder
    const tracker = new CircleTracker();
    let done = false;

    const render = () => {
      const progress = Math.min(1, tracker.turns / GOAL_TURNS);
      ctx.progress(progress);

      seeds.forEach((seed, i) => {
        // Seed i starts cracking a bit later than seed i − 1
        const crushed = Math.min(1, Math.max(0, progress * SEEDS - i * 0.6));
        seed.setAttribute('rx', 9 + 7 * crushed);   // wider…
        seed.setAttribute('ry', 6 - 3 * crushed);   // …and flatter = powder
        seed.setAttribute('fill', colourAt(crushed));
      });

      if (progress >= 1 && !done) {
        done = true;
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 1800);
      }
    };

    // Camera: only count turns while the hand is a fist
    ctx.on('hand', hand => {
      const isFist = hand && openness(hand.keypoints) < FIST_BELOW;
      tracker.updateHand(hand, performance.now(), isFist);
      ctx.hint(hand && !isFist ? text.wrongShape : text.hint);
      render();
    });

    // Mouse: circles with the pointer
    ctx.listen(ctx.$('.scene'), 'mousemove', event => {
      if (ctx.mode !== 'mouse') return;
      // Position inside the scene. (Not event.offsetX: that is unreliable on SVG children.)
      const box = ctx.$('.scene').getBoundingClientRect();
      tracker.add(event.clientX - box.left, event.clientY - box.top, performance.now(), true, MOUSE_PALM_PX);
      render();
    });
  }
};
