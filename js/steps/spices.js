// ============================================================================
// Step 3: add spices — mom shows how many pinches, you copy: one pinch = one spice
// ============================================================================
// Uses the 'shape' events from the self-trained classifier
// (or from the distance rule, when the visitor skipped training).
//
// Findings used here (E5):
//   the network recognised new frames 100 / 100 / 99%; the distance rule failed
//   2 of 7 rounds (hand out of view, pinch not tight enough)
//   v2 counter (gestures/pinch.js): re-arm only after 3 results of another
//   shape, at least 0.5 s between spices → no double counts since v2
//   mom shows a different number each round (1–3 in E5; 2–3 here)
//   the pinching hand is lost often (fingers hide each other) → the coach says so
// E8: your hand follows your palm sideways (direct) and closes with the pinch
//     confidence (continuous); each spice = one cloud of grains (event)
// ============================================================================

import { story } from '../story.js';
import { values } from '../state.js';
import { PinchCounter } from '../gestures/pinch.js';
import { HandFollower, mouseToPalms } from '../gestures/follow.js';
import { Mapping } from '../core/mapping.js';
import { showMom } from '../scene/mom.js';
import { pot, hand, YOU } from '../scene/drawings.js';

const SPICE_COLOURS = ['#c4623a', '#d9a03a', '#8a3b1a'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const FINISH_AFTER = 2200;   // ms after the last pinch before moving on (room for one too many)

function buildScene(svg) {
  svg.innerHTML = `
    <g class="sketch">${pot(320, 200, 170, 30, 'curry', '#e8c27a')}</g>
    <g class="particles"></g>
    <g class="your-hand">
      <g class="pose-open" transform="rotate(180) scale(.7)">${hand('open', YOU)}</g>
      <g class="pose-pinch" transform="scale(.7)" opacity="0">${hand('pinch', YOU)}</g>
    </g>`;
  return {
    particles: svg.querySelector('.particles'),
    yourHand: svg.querySelector('.your-hand'),
    poseOpen: svg.querySelector('.pose-open'),
    posePinch: svg.querySelector('.pose-pinch'),
    curry: svg.querySelector('.curry')
  };
}

export default {
  id: 'spices',
  detector: 'hand',
  shapes: true,                   // ask models.js to classify the hand shape ('shape' events)

  enter(ctx) {
    const text = story.spices;
    const target = 2 + Math.floor(Math.random() * 2);   // 2 or 3 pinches
    ctx.say(text.mom(target));
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);

    const mom = showMom(ctx.$('.mom-art'), 'spices', { count: target });
    ctx.cleanup(mom.stop);

    const scene = ctx.$('.scene');
    const { particles, yourHand, poseOpen, posePinch, curry } = buildScene(scene);
    const pinchesText = ctx.$('.pinches');

    const counter = new PinchCounter();
    const follower = new HandFollower();
    let added = 0;
    let finishAt = null;          // when to move on (set after the last pinch)
    let laughed = false;          // she laughed at one pinch too many
    values.set({ spicesAdded: 0 });

    // Your hand follows your palm left/right above the pot (E8 direct mapping: x −3…3 palms → 200…440)
    gsap.set(yourHand, { x: 320, y: 96 });
    const handX = new Mapping({ inMin: -3, inMax: 3, outMin: 200, outMax: 440, target: yourHand, prop: 'x', smooth: 0.12, type: 'direct' });
    // …and closes as the pinch gets stronger
    const showPinch = (amount) => {
      gsap.set(posePinch, { opacity: amount });
      gsap.set(poseOpen, { opacity: 1 - amount });
    };

    const renderDots = () => {
      const dots = [];
      for (let i = 0; i < Math.max(target, added); i++) {
        const cls = i < Math.min(added, target) ? 'full' : i < added ? 'extra' : '';
        dots.push(`<span class="dot ${cls}"></span>`);
      }
      pinchesText.innerHTML = `${dots.join('')} <span>${added} / ${target}</span>`;
    };
    renderDots();

    // A little cloud of spice falls from your fingers into the pot
    const dropParticles = () => {
      const fromX = gsap.getProperty(yourHand, 'x') - 17;
      for (let i = 0; i < 18; i++) {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('r', 2 + Math.random() * 2.5);
        dot.setAttribute('cx', fromX);
        dot.setAttribute('cy', 134);
        dot.setAttribute('fill', gsap.utils.random(SPICE_COLOURS));
        particles.appendChild(dot);
        gsap.to(dot, {
          attr: { cx: fromX + gsap.utils.random(-40, 40), cy: 205 + gsap.utils.random(-6, 6) },   // spread out while falling
          duration: gsap.utils.random(0.45, 0.7),
          ease: 'power2.in',                                                                     // speeds up, like gravity
          onComplete: () => gsap.to(dot, { opacity: 0, duration: 0.6, onComplete: () => dot.remove() })
        });
      }
    };

    const addSpice = () => {
      added += 1;
      values.set({ spicesAdded: added });
      renderDots();
      ctx.progress(Math.min(1, added / target));
      dropParticles();

      // The curry gets redder with every pinch
      const curryColour = gsap.utils.interpolate('#e8c27a', '#b5521f', Math.min(1, added / 4));
      gsap.to(curry, { attr: { fill: curryColour }, duration: 0.8, delay: 0.5 });

      if (added === target) {
        ctx.say(text.done);
        finishAt = performance.now() + FINISH_AFTER;
      }
      // One too many: she laughs, and we wait a moment longer, but only once
      // (otherwise someone who keeps pinching would never leave this step)
      if (added > target && !laughed) {
        laughed = true;
        ctx.say(text.tooMuch);
        finishAt = performance.now() + FINISH_AFTER;
      }
    };

    // Move on a moment after the last pinch (so one too many still gets her laugh)
    ctx.every(() => {
      if (finishAt !== null && performance.now() > finishAt) {
        finishAt = null;
        ctx.next();
      }
    }, 200);

    // Camera: the hand position, and the PinchCounter decides when a pinch counts
    ctx.on('hand', hand => {
      const position = follower.update(hand);
      if (position) handX.update(position.x);
    });
    ctx.on('shape', confidences => {
      showPinch(confidences.pinch);
      if (counter.update(confidences)) addSpice();
    });

    // Mouse: the hand follows the mouse; press = pinch, one click = one pinch
    ctx.listen(scene, 'mousemove', event => {
      if (ctx.mode === 'mouse') handX.update(mouseToPalms(event, scene, 60).x);
    });
    ctx.listen(scene, 'pointerdown', () => { if (ctx.mode === 'mouse') showPinch(1); });
    ctx.listen(scene, 'pointerup', () => { if (ctx.mode === 'mouse') showPinch(0); });
    ctx.listen(scene, 'click', () => { if (ctx.mode === 'mouse') addSpice(); });
  }
};
