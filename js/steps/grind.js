// ============================================================================
// Step 2: grind the spices — circles with a fist above the mortar
// ============================================================================
// Findings used here:
//   E4 v2.1  the circle tracker (gestures/circle.js): least-squares circle fit,
//            short gaps bridged, still/chop/wave/wrong shape never count.
//            Slow circles count 0.15–0.8 turn too many → "about 6 turns until
//            it smells" is the goal, not an exact number.
//            Only turns made with a FIST count (openness < 1.25).
//   E7       MorphSVG: the heap of seeds turns into powder
//   E8       accumulate mapping: turns → seeds crack one by one, colour shifts,
//            never goes back (like real grinding)
// ============================================================================

import { story } from '../story.js';
import { CircleTracker } from '../gestures/circle.js';
import { openness } from '../gestures/hand.js';
import { showMom } from '../scene/mom.js';
import { mortar, pestle, hand, YOU } from '../scene/drawings.js';

const GOAL_TURNS = 6;
const SEEDS = 16;
const FIST_BELOW = 1.25;     // openness below this = a fist (see openness() in hand.js)
const MOUSE_PALM_PX = 40;    // mouse mode: 40 px counts as one palm
const SVG_NS = 'http://www.w3.org/2000/svg';
const CENTRE = { x: 320, y: 178 };

// The heap in the mortar: whole seeds (start) → fine powder (end), for MorphSVG
const HEAP_SEEDS = 'M250,190 C262,176 276,186 288,174 C300,164 312,178 324,168 C338,160 350,176 362,170 C376,166 384,182 392,190 C360,196 280,196 250,190 Z';
const HEAP_POWDER = 'M222,192 C250,170 286,162 320,162 C354,162 392,170 418,192 C380,200 260,200 222,192 Z';

function buildScene(svg) {
  svg.innerHTML = `
    <g class="sketch">${mortar(320, 170)}</g>
    <path class="heap" d="${HEAP_SEEDS}" fill="#6b3f1f" opacity=".85"/>
    <g class="seeds"></g>
    <g class="pestle-group">
      ${pestle()}
      <g transform="translate(0 -122) rotate(180) scale(.62)">${hand('fist', YOU)}</g>
    </g>`;

  const seedsGroup = svg.querySelector('.seeds');
  const seeds = [];
  for (let i = 0; i < SEEDS; i++) {
    const angle = (i / SEEDS) * Math.PI * 2;
    const ring = i % 3;   // 3 rings: 0 = inner, 2 = outer
    const seed = document.createElementNS(SVG_NS, 'ellipse');
    seed.setAttribute('cx', CENTRE.x + Math.cos(angle) * (30 + ring * 32));
    seed.setAttribute('cy', 180 + Math.sin(angle) * (6 + ring * 5));   // flat: we look at the mortar from the side
    seed.setAttribute('rx', 8);
    seed.setAttribute('ry', 5);
    seed.setAttribute('class', 'seed');
    seedsGroup.appendChild(seed);
    seeds.push(seed);
  }
  return { seeds, heap: svg.querySelector('.heap'), pestleGroup: svg.querySelector('.pestle-group') };
}

export default {
  id: 'grind',
  detector: 'hand',

  enter(ctx) {
    const text = story.grind;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);

    const mom = showMom(ctx.$('.mom-art'), 'grind');
    ctx.cleanup(mom.stop);

    const scene = ctx.$('.scene');
    const { seeds, heap, pestleGroup } = buildScene(scene);
    const colourAt = gsap.utils.interpolate('#6b3f1f', '#d9a03a');   // 0 = dark seed, 1 = golden powder
    const tracker = new CircleTracker();
    let done = false;

    // MorphSVG: one paused tween from seeds to powder; we set its progress ourselves
    const morph = gsap.to(heap, { morphSVG: HEAP_POWDER, fill: '#d9a03a', opacity: 1, ease: 'none', paused: true });
    ctx.cleanup(() => morph.kill());

    // The pestle leans towards where your hand is on its circle (like the E4 page)
    gsap.set(pestleGroup, { x: CENTRE.x, y: CENTRE.y });
    const pestleX = gsap.quickTo(pestleGroup, 'x', { duration: 0.15 });
    const pestleY = gsap.quickTo(pestleGroup, 'y', { duration: 0.15 });
    const pestleRot = gsap.quickTo(pestleGroup, 'rotation', { duration: 0.15 });

    const render = () => {
      const progress = Math.min(1, tracker.turns / GOAL_TURNS);
      ctx.progress(progress);
      morph.progress(progress);

      seeds.forEach((seed, i) => {
        // Seed i starts cracking a bit later than seed i − 1, and disappears into the powder
        const crushed = Math.min(1, Math.max(0, progress * SEEDS * 0.8 - i * 0.55));
        seed.setAttribute('rx', 8 + 6 * crushed);
        seed.setAttribute('ry', 5 - 3 * crushed);
        seed.setAttribute('fill', colourAt(crushed));
        seed.setAttribute('opacity', 1 - crushed * 0.9);
      });

      const last = tracker.pts.at(-1);
      if (last && tracker.locked) {
        const lean = Math.atan2(last.y - tracker.cy, last.x - tracker.cx);
        pestleX(CENTRE.x + Math.cos(lean) * 70);
        pestleY(CENTRE.y + Math.sin(lean) * 14);
        pestleRot(Math.cos(lean) * 16);
      }

      if (progress >= 1 && !done) {
        done = true;
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 2000);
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
    ctx.listen(scene, 'mousemove', event => {
      if (ctx.mode !== 'mouse') return;
      // Position inside the scene. (Not event.offsetX: that is unreliable on SVG children.)
      const box = scene.getBoundingClientRect();
      tracker.add(event.clientX - box.left, event.clientY - box.top, performance.now(), true, MOUSE_PALM_PX);
      render();
    });
  }
};
