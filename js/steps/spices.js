// ============================================================================
// Step 3: add spices — mom shows a number of pinches, you copy: one pinch = one spice
// ============================================================================
// Uses the 'shape' events from the self-trained classifier
// (or from the distance rules, when the visitor skipped training).
// ============================================================================

import { story } from '../story.js';
import { values } from '../state.js';
import { PinchCounter } from '../gestures/pinch.js';

const TARGET = 3;                 // pinches mom asks for
const PARTICLES_PER_PINCH = 16;
const SPICE_COLOURS = ['#c4623a', '#d9a03a', '#8a3b1a'];
const SVG_NS = 'http://www.w3.org/2000/svg';

export default {
  id: 'spices',
  detector: 'hand',
  shapes: true,                   // ask models.js to classify the hand shape ('shape' events)

  enter(ctx) {
    const text = story.spices;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);
    ctx.$('.target').textContent = TARGET;

    const counter = new PinchCounter();
    let added = 0;
    let done = false;
    values.set({ spicesAdded: 0 });

    // A little cloud of spice dots falls from the fingers into the pot
    const dropParticles = () => {
      const box = ctx.$('.particles');
      for (let i = 0; i < PARTICLES_PER_PINCH; i++) {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('r', 2 + Math.random() * 2.5);
        dot.setAttribute('cx', 320);
        dot.setAttribute('cy', 80);
        dot.setAttribute('fill', gsap.utils.random(SPICE_COLOURS));
        box.appendChild(dot);
        gsap.to(dot, {
          attr: { cx: 320 + gsap.utils.random(-50, 50), cy: 190 },   // spread out while falling
          duration: gsap.utils.random(0.5, 0.8),
          ease: 'power2.in',                                          // speeds up, like gravity
          onComplete: () => dot.remove()
        });
      }
    };

    const addSpice = () => {
      if (done) return;
      added += 1;
      values.set({ spicesAdded: added });
      ctx.$('.count').textContent = added;
      ctx.progress(Math.min(1, added / TARGET));

      dropParticles();

      // The curry gets redder with every pinch
      const curryColour = gsap.utils.interpolate('#e8c27a', '#b5521f', Math.min(1, added / 4));
      gsap.to(ctx.$('.curry'), { attr: { fill: curryColour }, duration: 0.8, delay: 0.5 });

      if (added === TARGET) {
        done = true;
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 2000);
      }
    };

    // Camera: the PinchCounter decides when a pinch counts
    ctx.on('shape', confidences => {
      if (counter.update(confidences)) addSpice();
    });

    // Mouse: one click = one pinch
    ctx.listen(ctx.$('.scene'), 'click', () => {
      if (ctx.mode === 'mouse') addSpice();
    });
  }
};
