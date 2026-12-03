// ============================================================================
// Step 4: stir — slow circles with an open hand
// ============================================================================
// Three kinds of mapping (see core/mapping.js):
//   number of turns  → the curry gets thicker and darker   ('accumulate')
//   turning speed    → more steam                          ('continuous')
//   too fast         → mom slows you down                  ('state')
//
// FaceMesh starts loading here already, so it is ready for the taste step.
// ============================================================================

import { story } from '../story.js';
import { CircleTracker } from '../gestures/circle.js';
import { openness } from '../gestures/hand.js';
import { Mapping } from '../core/mapping.js';
import { loadFaceMesh } from '../input/models.js';

const GOAL_TURNS = 8;
const TOO_FAST = 1.5;          // turns per second
const TOO_FAST_AFTER = 300;    // ms of stirring too fast before mom reacts (ignores short peaks)
const OPEN_FROM = 1.25;        // openness from this value = an open hand (see openness() in hand.js)
const MOUSE_PALM_PX = 40;      // mouse mode: 40 px counts as one palm
// 1 radian = 57.3°. The swirl turns at half the hand's speed, so 28.6° per radian of stirring.
const SWIRL_DEGREES_PER_RADIAN = 28.6;

export default {
  id: 'stir',
  detector: 'hand',

  enter(ctx) {
    const text = story.stir;
    ctx.say(text.mom);
    ctx.hint(ctx.mode === 'camera' ? text.hint : text.mouseHint);
    if (ctx.mode === 'camera') {
      loadFaceMesh().catch(err => console.warn('FaceMesh preload failed', err));
    }

    const tracker = new CircleTracker();
    const curry = ctx.$('.curry');
    const colourAt = gsap.utils.interpolate('#e6b85c', '#9c4a1c');   // 0 = thin and light, 1 = thick and dark

    const steam = new Mapping({
      inMin: 0.2, inMax: 1.2,    // turns per second
      curve: 'power2.out',
      target: ctx.$('.steam'), prop: 'opacity',
      smooth: 0.8,
      type: 'continuous'
    });
    const thickness = new Mapping({
      inMin: 0, inMax: GOAL_TURNS,
      curve: 'sine.inOut',
      type: 'accumulate',
      apply: value => curry.setAttribute('fill', colourAt(value))
    });

    let done = false;
    let tooFastSince = null;   // when the visitor started stirring too fast, or null

    const render = () => {
      const now = performance.now();
      thickness.update(tracker.turns);
      steam.update(tracker.speed);
      gsap.set(ctx.$('.swirl'), { rotation: tracker.total * SWIRL_DEGREES_PER_RADIAN, svgOrigin: '320 170' });
      ctx.progress(Math.min(1, tracker.turns / GOAL_TURNS));

      // Too fast, for longer than TOO_FAST_AFTER ms?
      if (tracker.speed > TOO_FAST) {
        if (tooFastSince === null) tooFastSince = now;
      } else {
        tooFastSince = null;
      }
      ctx.el.classList.toggle('too-fast', tooFastSince !== null && now - tooFastSince > TOO_FAST_AFTER);

      if (tracker.turns >= GOAL_TURNS && !done) {
        done = true;
        ctx.say(text.done);
        ctx.later(() => ctx.next(), 1800);
      }
    };

    // Camera: only count turns while the hand is open
    ctx.on('hand', hand => {
      const isOpen = hand && openness(hand.keypoints) >= OPEN_FROM;
      tracker.updateHand(hand, performance.now(), isOpen);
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

    ctx.cleanup(() => ctx.el.classList.remove('too-fast'));
  }
};
