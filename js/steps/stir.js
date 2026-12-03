// ============================================================================
// Step 4: stir — slow circles with an open hand
// ============================================================================
// Every kind of mapping from experiment E8 is in this step:
//   direct      palm position   → the spoon (x −3…3 → 200…440, y −2…2 → 168…212, smooth 0.12 s)
//   continuous  turning speed   → steam (0.2…1.2 turns/s, power2.out, smooth 0.8 s)
//   accumulate  number of turns → the curry gets thicker and darker, never back
//   state       too fast        → her hand on yours + "Slowly" (after 0.3 s above 1.5 turns/s)
//   state       hand gone       → she puts the lid on (only after 0.8 s: no flicker)
// Circles: the E4 v2.1 tracker, only with an OPEN hand (openness ≥ 1.25).
// FaceMesh starts loading here already, so it is ready for the taste step (E9: one model at a time).
// ============================================================================

import { story } from '../story.js';
import { CircleTracker } from '../gestures/circle.js';
import { openness } from '../gestures/hand.js';
import { HandFollower, mouseToPalms } from '../gestures/follow.js';
import { Mapping } from '../core/mapping.js';
import { loadFaceMesh } from '../input/models.js';
import { showMom } from '../scene/mom.js';
import { pot, spoon, steam, hand, YOU, COLOURS } from '../scene/drawings.js';

const GOAL_TURNS = 6;          // E4: "about 6 turns" (slow circles count up to +0.8 turn)
const TOO_FAST = 1.5;          // turns per second
const TOO_FAST_AFTER = 300;    // ms of stirring too fast before mom reacts (ignores short peaks)
const LID_AFTER = 800;         // ms without a hand before the lid goes on (E8)
const OPEN_FROM = 1.25;        // openness from this value = an open hand (see openness() in hand.js)
const MOUSE_PALM_PX = 40;      // mouse mode: 40 px counts as one palm
const SWIRL_DEGREES_PER_RADIAN = 28.6;   // 1 radian = 57.3°; the swirl turns at half the hand's speed

function buildScene(svg) {
  svg.innerHTML = `
    ${steam(320, 40, 'steam')}
    <g class="sketch">${pot(320, 190, 190, 34, 'curry', '#e6b85c')}</g>
    <path class="swirl" d="M220,194 C260,176 380,176 420,194 C380,212 260,212 250,196" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="4"/>
    <g class="spoon-group">
      ${spoon()}
      <g transform="translate(0 -150) rotate(180) scale(.62)">${hand('open', YOU)}</g>
      <g transform="translate(14 -164) rotate(180) scale(.62)"><g class="mom-on-yours">${hand('open')}</g></g>
    </g>
    <g class="lid" transform="translate(470 -140)">
      <ellipse cx="0" cy="0" rx="196" ry="36" fill="#4a413b" stroke="${COLOURS.ink}" stroke-width="3"/>
      <ellipse cx="0" cy="-30" rx="26" ry="12" fill="#2f2925" stroke="${COLOURS.ink}" stroke-width="3"/>
    </g>`;
  return {
    curry: svg.querySelector('.curry'),
    steamEl: svg.querySelector('.steam'),
    swirl: svg.querySelector('.swirl'),
    spoonGroup: svg.querySelector('.spoon-group'),
    momHand: svg.querySelector('.mom-on-yours'),
    lid: svg.querySelector('.lid')
  };
}

export default {
  id: 'stir',
  detector: 'hand',

  enter(ctx) {
    const text = story.stir;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);
    ctx.$('.too-fast-note').textContent = text.tooFast;
    if (ctx.mode === 'camera') {
      loadFaceMesh().catch(err => console.warn('FaceMesh preload failed', err));
    }

    const mom = showMom(ctx.$('.mom-art'), 'stir');
    ctx.cleanup(mom.stop);

    const scene = ctx.$('.scene');
    const { curry, steamEl, swirl, spoonGroup, momHand, lid } = buildScene(scene);
    const tracker = new CircleTracker();
    const follower = new HandFollower();
    const colourAt = gsap.utils.interpolate('#e6b85c', '#9c4a1c');   // 0 = thin and light, 1 = thick and dark

    gsap.set(steamEl, { opacity: 0 });
    gsap.set(spoonGroup, { x: 320, y: 190 });
    gsap.set(momHand, { opacity: 0, y: -30 });

    // ---- The mappings (E8) ----
    const spoonX = new Mapping({ inMin: -3, inMax: 3, outMin: 200, outMax: 440, target: spoonGroup, prop: 'x', smooth: 0.12, type: 'direct' });
    const spoonY = new Mapping({ inMin: -2, inMax: 2, outMin: 168, outMax: 212, target: spoonGroup, prop: 'y', smooth: 0.12, type: 'direct' });
    const steamMap = new Mapping({ inMin: 0.2, inMax: 1.2, curve: 'power2.out', target: steamEl, prop: 'opacity', smooth: 0.8, type: 'continuous' });
    const thickness = new Mapping({
      inMin: 0, inMax: GOAL_TURNS, curve: 'sine.inOut', type: 'accumulate',
      apply: value => {
        curry.setAttribute('fill', colourAt(value));
        swirl.setAttribute('stroke', `rgba(255,255,255,${0.45 - 0.3 * value})`);   // thicker curry: the swirl fades
      }
    });

    let done = false;
    let tooFastSince = null;   // when the visitor started stirring too fast, or null
    let isTooFast = false;
    let goneSince = null;      // when the hand (or mouse) left, or null
    let lidOn = false;

    const setTooFast = (on) => {
      if (on === isTooFast) return;
      isTooFast = on;
      ctx.el.classList.toggle('too-fast', on);
      ctx.say(on ? text.tooFast : text.mom);
      gsap.to(momHand, { opacity: on ? 1 : 0, y: on ? 0 : -30, duration: 0.35 });
    };

    // State mapping: the lid goes on only after the hand is gone for a moment
    const updateLid = (present) => {
      const now = performance.now();
      if (present) {
        goneSince = null;
        if (lidOn) {
          lidOn = false;
          gsap.to(lid, { x: 470, y: -140, rotation: 0, duration: 0.6, ease: 'power2.inOut' });
          ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);
        }
      } else {
        goneSince = goneSince ?? now;
        if (!lidOn && !done && now - goneSince > LID_AFTER) {
          lidOn = true;
          gsap.to(lid, { x: 320, y: 186, rotation: 0, duration: 0.6, ease: 'power2.inOut' });
          ctx.hint(text.lid);
        }
      }
    };

    const render = () => {
      const now = performance.now();
      thickness.update(tracker.turns);
      steamMap.update(tracker.speed);
      gsap.set(swirl, { rotation: tracker.total * SWIRL_DEGREES_PER_RADIAN, svgOrigin: '320 194' });
      ctx.progress(Math.min(1, tracker.turns / GOAL_TURNS));

      // Too fast, for longer than TOO_FAST_AFTER ms?
      if (tracker.speed > TOO_FAST) tooFastSince = tooFastSince ?? now;
      else tooFastSince = null;
      setTooFast(tooFastSince !== null && now - tooFastSince > TOO_FAST_AFTER);

      if (tracker.turns >= GOAL_TURNS && !done) {
        done = true;
        setTooFast(false);
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 1800);
      }
    };

    // Camera: the spoon follows your palm; turns only count with an open hand
    ctx.on('hand', hand => {
      const isOpen = hand && openness(hand.keypoints) >= OPEN_FROM;
      tracker.updateHand(hand, performance.now(), isOpen);
      const position = follower.update(hand);
      if (position) {
        spoonX.update(position.x);
        spoonY.update(position.y);
      }
      updateLid(!!hand);
      if (!lidOn) ctx.hint(hand && !isOpen ? text.wrongShape : text.hint);
      render();
    });

    // Mouse: circles with the pointer; leaving the pot = taking your hand away
    ctx.listen(scene, 'mousemove', event => {
      if (ctx.mode !== 'mouse') return;
      // Position inside the scene. (Not event.offsetX: that is unreliable on SVG children.)
      const box = scene.getBoundingClientRect();
      tracker.add(event.clientX - box.left, event.clientY - box.top, performance.now(), true, MOUSE_PALM_PX);
      const position = mouseToPalms(event, scene, 60);
      spoonX.update(position.x);
      spoonY.update(position.y);
      updateLid(true);
      render();
    });
    ctx.listen(scene, 'mouseleave', () => {
      if (ctx.mode !== 'mouse') return;
      tracker.lose();
      ctx.later(() => updateLid(false), LID_AFTER + 50);
      goneSince = performance.now();
    });

    ctx.cleanup(() => ctx.el.classList.remove('too-fast'));
  }
};
