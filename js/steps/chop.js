// ============================================================================
// Step 1: chop the onion — one chop = one slice; too fast = mom slows you down
// ============================================================================
// This step's own small state ("sub-state"):
//   'chopping' ⇄ 'too-fast'  …  → 'done'
//
// Findings used here:
//   E2  one chop = a fast stroke down + back up, dropping ≥ 2 palms
//       "too fast" counts every fast stroke (> 3.5 per second), not only chops,
//       because fast chops are too small to count (the E2 "as fast as I can" fail)
//       + the palm-size fix (gestures/chop.js)
//   E8  direct mapping: the knife (with your hand on the handle) follows your hand down;
//       state mapping: too fast → her hand appears on yours
// ============================================================================

import { story } from '../story.js';
import { ChopDetector } from '../gestures/chop.js';
import { showMom } from '../scene/mom.js';
import { board } from '../scene/drawings.js';
import { elanaGrip, elanaFlatHand, ELANA_YOU } from '../scene/elana-drawings.js';

const SLICES = 8;
const SLICE_W = 26;
const BOARD_Y = 270;                 // top of the board = where the knife edge lands
const KNIFE_UP = 96;                 // how high the knife is lifted when your hand is up
const MAX_CLICKS_PER_SECOND = 3.5;   // mouse mode: more = too fast (same limit as E2)
const SVG_NS = 'http://www.w3.org/2000/svg';

// The scene: board, onion root, the slices (separate shapes so each can fall), the knife
function buildScene(svg) {
  svg.innerHTML = `
    <g class="sketch">${board(60, BOARD_Y, 520)}</g>
    <g class="onion"></g>
    <path class="slice" d="M220,${BOARD_Y} L220,${BOARD_Y - 70} C200,${BOARD_Y - 72} 168,${BOARD_Y - 50} 168,${BOARD_Y - 24} C168,${BOARD_Y - 8} 180,${BOARD_Y} 196,${BOARD_Y} Z"/>
    <g class="knife-group">
      ${elanaGrip({ colours: ELANA_YOU })}   <!-- your hand: tan, blue sleeve -->
      <g transform="translate(14 -60) scale(.55)"><g class="mom-on-yours">${elanaFlatHand()}</g></g>
    </g>`;

  const onion = svg.querySelector('.onion');
  const slices = [];
  for (let i = 0; i < SLICES; i++) {
    const x = 220 + i * SLICE_W;
    const height = 92 - Math.abs(i - 3.5) * 8;   // tallest in the middle → a round onion
    const slice = document.createElementNS(SVG_NS, 'path');
    // A rectangle with a curved top (Q = quadratic curve)
    slice.setAttribute('d', `M${x},${BOARD_Y} L${x},${BOARD_Y - height} Q${x + 13},${BOARD_Y - 4 - height} ${x + SLICE_W},${BOARD_Y + 4 - height} L${x + SLICE_W},${BOARD_Y} Z`);
    slice.setAttribute('class', 'slice');
    onion.appendChild(slice);
    slices.push(slice);
  }
  // The first chop takes the right-most slice, so the knife works its way in
  return { slices: slices.reverse(), knifeGroup: svg.querySelector('.knife-group'), momHand: svg.querySelector('.mom-on-yours') };
}

export default {
  id: 'chop',
  detector: 'hand',

  enter(ctx) {
    const text = story.chop;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);
    ctx.$('.too-fast-note').textContent = text.tooFast;

    const mom = showMom(ctx.$('.mom-art'), 'chop');
    ctx.cleanup(mom.stop);

    const scene = ctx.$('.scene');
    const { slices, knifeGroup, momHand } = buildScene(scene);
    let slicesCut = 0;
    let subState = 'chopping';   // 'chopping' | 'too-fast' | 'done'
    const detector = new ChopDetector();

    // Where the knife cuts: the left edge of the next slice (the blade's middle is ~100 px left of the handle)
    const cutX = () => 220 + (SLICES - 1 - Math.min(slicesCut, SLICES - 1)) * SLICE_W + 100;
    gsap.set(knifeGroup, { x: cutX(), y: BOARD_Y - KNIFE_UP });
    const knifeY = gsap.quickTo(knifeGroup, 'y', { duration: 0.08, ease: 'power2.out' });

    // depth 0 = knife up, 1 = knife on the board
    const setDepth = depth => knifeY(BOARD_Y - KNIFE_UP * (1 - Math.min(1, Math.max(0, depth))));

    const chop = () => {
      if (subState !== 'chopping' || slicesCut >= SLICES) return;
      // The knife hits the board, the slice tips over to the right
      gsap.fromTo(knifeGroup, { y: BOARD_Y - 30 }, { y: BOARD_Y, duration: 0.07, ease: 'power3.in' });
      gsap.to(slices[slicesCut], {
        x: 40 + slicesCut * 4,
        y: 6,
        rotation: 18 + Math.random() * 12,
        transformOrigin: '0% 100%',   // rotate around the bottom-left corner
        duration: 0.35,
        delay: 0.05,
        ease: 'back.out(2)'
      });
      slicesCut += 1;
      ctx.progress(slicesCut / SLICES);
      // The knife moves on to the next slice
      gsap.to(knifeGroup, { x: cutX(), duration: 0.3, delay: 0.25, ease: 'power2.inOut' });

      if (slicesCut === SLICES) {
        subState = 'done';
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 1800);
      }
    };

    const setTooFast = isTooFast => {
      if (subState === 'done') return;
      if ((subState === 'too-fast') === isTooFast) return;
      subState = isTooFast ? 'too-fast' : 'chopping';
      ctx.el.classList.toggle('too-fast', isTooFast);   // shows the "Slowly…" note, red border
      ctx.say(isTooFast ? text.tooFast : text.mom);
      // Her hand comes down on yours, and lifts off again when you slow down
      gsap.to(momHand, { opacity: isTooFast ? 1 : 0, y: isTooFast ? 0 : -30, duration: 0.35, ease: 'power2.out' });
    };
    gsap.set(momHand, { y: -30 });

    // Camera: the detector decides when it's a chop; the knife follows your hand down
    ctx.on('hand', hand => {
      const event = detector.update(hand);
      if (hand && detector.topY !== null) {
        const depth = (detector.smoothY - detector.topY) / detector.options.drop;
        if (subState !== 'too-fast') setDepth(depth);
      }
      if (event === 'chop') chop();
      if (event === 'too-fast') setTooFast(true);
      if (subState === 'too-fast' && !detector.tooFast) setTooFast(false);
    });

    // Mouse: the knife follows the mouse up and down; a click = one chop
    ctx.listen(scene, 'mousemove', event => {
      if (ctx.mode !== 'mouse' || subState === 'too-fast') return;
      const box = scene.getBoundingClientRect();
      const y = (event.clientY - box.top) / box.height * 360;   // in scene units
      setDepth((y - (BOARD_Y - KNIFE_UP - 40)) / KNIFE_UP);
    });
    let clickTimes = [];
    ctx.listen(scene, 'click', () => {
      if (ctx.mode !== 'mouse') return;
      const now = performance.now();
      clickTimes = [...clickTimes.filter(time => now - time < 1000), now];   // clicks in the last second
      if (clickTimes.length > MAX_CLICKS_PER_SECOND) {
        setTooFast(true);
        ctx.later(() => setTooFast(false), 1400);
        return;
      }
      chop();
    });
  },

  exit(ctx) {
    ctx.el.classList.remove('too-fast');
  }
};
