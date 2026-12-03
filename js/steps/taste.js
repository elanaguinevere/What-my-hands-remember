// ============================================================================
// Step 5: taste — react with your face
// ============================================================================
// This step's own small state:
//   calibrating (neutral face) → tasting → smile = 'right' → next step
//                                        → too spicy → yogurt (MotionPath) → tasting again
// The face reading itself is in gestures/taste.js.
// ============================================================================

import { story } from '../story.js';
import { machines } from '../state.js';
import { TasteDetector } from '../gestures/taste.js';
import { loadFaceMesh } from '../input/models.js';

export default {
  id: 'taste',
  detector: 'face',

  enter(ctx) {
    const text = story.taste;
    ctx.say(text.mom);
    const taste = new TasteDetector();
    let done = false;

    if (ctx.mode === 'camera') {
      ctx.hint(text.calibrating);
      // Normally FaceMesh was preloaded in the stir step; if not, load it now.
      // If it fails, switch to mouse mode.
      if (!machines.faceMesh.is('ready')) {
        loadFaceMesh().catch(() => {
          ctx.hint(text.mouseHint);
          ctx.useMouse();
        });
      }
    } else {
      ctx.hint(text.mouseHint);
    }

    // Too spicy: a spoon of yogurt flies along a path into the pot (GSAP MotionPath)
    const tooSpicy = () => {
      ctx.say(text.spicy);
      const spoon = ctx.$('.spoon');
      const path = ctx.$('.yogurt-path');
      gsap.timeline()
        .set(spoon, { opacity: 1 })
        .to(spoon, {
          duration: 1.2,
          ease: 'power1.inOut',
          motionPath: { path, align: path, alignOrigin: [0.5, 0.5] }   // follow the <path> in the SVG
        })
        .to(spoon, { rotation: -70, duration: 0.3 })                             // tip the spoon
        .to(ctx.$('.curry'), { attr: { fill: '#c97a45' }, duration: 1 }, '<')    // '<' = at the same time as the tip
        .to(spoon, { opacity: 0, duration: 0.4 })
        .set(spoon, { clearProps: 'transform' })                                 // back to the start for next time
        .add(() => ctx.say(text.mom));
    };

    const justRight = () => {
      if (done) return;
      done = true;
      ctx.say(text.right);
      ctx.progress(1);
      ctx.later(() => ctx.next(), 1600);
    };

    // Handles what the TasteDetector returns (from the camera AND from the mouse/keyboard)
    const handle = event => {
      if (event === 'calibrated') ctx.hint(text.hint);
      if (event === 'too-spicy') tooSpicy();
      if (event === 'right') justRight();
      ctx.progress(Math.min(0.9, taste.warmth));   // the bar fills while smiling (100% only when done)
    };

    // Camera
    ctx.on('face', face => handle(taste.update(face)));

    // Mouse / keyboard: hold H (smile) or S (too spicy). The on-screen buttons do the same.
    const held = {};   // e.g. { h: true, s: false }
    ctx.listen(window, 'keydown', event => { held[event.key.toLowerCase()] = true; });
    ctx.listen(window, 'keyup', event => { held[event.key.toLowerCase()] = false; });
    ctx.$$('[data-face]').forEach(button => {
      const key = button.dataset.face;   // 'h' or 's'
      ctx.listen(button, 'pointerdown', () => { held[key] = true; });
      ctx.listen(button, 'pointerup', () => { held[key] = false; });
      ctx.listen(button, 'pointerleave', () => { held[key] = false; });
    });

    // Every 50 ms: a held key slowly raises that "face" (~0.5 s to full strength,
    // because the detector needs the face fully reached), a released key lowers it again
    ctx.every(() => {
      if (ctx.mode !== 'mouse') return;
      taste.warmth = held.h ? Math.min(1, taste.warmth + 0.1) : Math.max(0, taste.warmth - 0.2);
      taste.spicy = held.s ? Math.min(1, taste.spicy + 0.1) : Math.max(0, taste.spicy - 0.2);
      handle(taste.decide());
    }, 50);
  }
};
