// ============================================================================
// Step 1: chop the onion — one chop = one slice; too fast = mom slows you down
// ============================================================================
// This step's own small state ("sub-state"):
//   'chopping' ⇄ 'too-fast'  …  → 'done'
// ============================================================================

import { story } from '../story.js';
import { ChopDetector } from '../gestures/chop.js';

const SLICES = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';   // needed to create SVG elements from JavaScript
const MAX_CLICKS_PER_SECOND = 3.5;             // mouse mode: more = too fast

// Draw the onion as SLICES separate <path> elements, so each can fall away on its own.
// Returns them in the order they should fall (right to left).
function buildOnion(group) {
  group.innerHTML = '';
  const slices = [];
  for (let i = 0; i < SLICES; i++) {
    const x = 220 + i * 26;                          // each slice is 26 wide
    const height = 92 - Math.abs(i - 3.5) * 8;       // tallest in the middle → a round onion
    const slice = document.createElementNS(SVG_NS, 'path');
    // A rectangle with a curved top (Q = quadratic curve)
    slice.setAttribute('d', `M${x},200 L${x},${200 - height} Q${x + 13},${196 - height} ${x + 26},${204 - height} L${x + 26},200 Z`);
    slice.setAttribute('class', 'slice');
    group.appendChild(slice);
    slices.push(slice);
  }
  return slices.reverse();
}

export default {
  id: 'chop',
  detector: 'hand',

  enter(ctx) {
    const text = story.chop;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);

    const slices = buildOnion(ctx.$('.onion'));
    let slicesCut = 0;
    let subState = 'chopping';   // 'chopping' | 'too-fast' | 'done'
    const detector = new ChopDetector();

    const chop = () => {
      if (subState !== 'chopping' || slicesCut >= SLICES) return;
      // The slice tips over to the right
      gsap.to(slices[slicesCut], {
        x: 40 + slicesCut * 4,
        y: 6,
        rotation: 18 + Math.random() * 12,
        transformOrigin: '0% 100%',   // rotate around the bottom-left corner
        duration: 0.35,
        ease: 'back.out(2)'
      });
      slicesCut += 1;
      ctx.progress(slicesCut / SLICES);
      if (slicesCut === SLICES) {
        subState = 'done';
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 1800);
      }
    };

    const setTooFast = isTooFast => {
      if (subState === 'done') return;
      subState = isTooFast ? 'too-fast' : 'chopping';
      ctx.el.classList.toggle('too-fast', isTooFast);   // CSS styles .step.too-fast
      ctx.say(isTooFast ? text.tooFast : text.mom);
    };

    // Camera: let the detector decide
    ctx.on('hand', hand => {
      const event = detector.update(hand);
      if (event === 'chop') chop();
      if (event === 'too-fast') setTooFast(true);
      if (subState === 'too-fast' && !detector.tooFast) setTooFast(false);
    });

    // Mouse: one click = one chop; too many clicks per second = too fast
    let clickTimes = [];
    ctx.listen(ctx.$('.scene'), 'click', () => {
      if (ctx.mode !== 'mouse') return;
      const now = performance.now();
      clickTimes = [...clickTimes.filter(time => now - time < 1000), now];   // clicks in the last second
      if (clickTimes.length > MAX_CLICKS_PER_SECOND) {
        setTooFast(true);
        ctx.later(() => setTooFast(false), 1200);
        return;
      }
      chop();
    });
  },

  exit(ctx) {
    ctx.el.classList.remove('too-fast');
    // Put the slices back (in case the visitor comes back to this step)
    gsap.set(ctx.el.querySelectorAll('.slice'), { clearProps: 'all' });
  }
};
