// ============================================================================
// Step 5: taste — react with your face
// ============================================================================
// This step's own small state:
//   calibrating (neutral face) → tasting → smile = 'right' → next step
//                                        → too spicy → yogurt (MotionPath) → tasting again
// The face reading itself is in gestures/taste.js.
//
// Findings used here (E6):
//   the concept's "mouth open + eyes scrunched" didn't match a real reaction;
//   what works: smile = wider mouth AND corners up; too spicy = eyes scrunched
//   AND brows pulled down (mouth stays closed), not while smiling
//   everything is relative to a FRESH neutral calibration: a 4-hour-old one
//   broke the brow rule → the detector is created (and calibrates) right here
//   after an event the face must relax before the next one counts
//
// Found in the app (3 Dec): calibration started the moment the step appeared,
// while the visitor was still moving or already smiling ("Taste it."). A smiling
// baseline makes a smile impossible to detect. So:
//   - wait SETTLE_MS before collecting the neutral frames
//   - if the mouth is clearly NARROWER than the baseline for a second, the
//     baseline was a smile → calibrate again (talking only reached −6% in E6)
//   - a "straight face again" button (camera mode)
// ============================================================================

import { story } from '../story.js';
import { machines, values } from '../state.js';
import { TasteDetector } from '../gestures/taste.js';
import { loadFaceMesh } from '../input/models.js';
import { showMom } from '../scene/mom.js';
import { pot, spoon, steam, COLOURS } from '../scene/drawings.js';

const SETTLE_MS = 1500;            // wait this long before calibrating
const NARROWER_THAN_BASELINE = -12; // mouth width change (%) that means: the baseline was a smile
const NARROWER_FOR_MS = 1000;       // … for this long

function buildScene(svg) {
  svg.innerHTML = `
    <path class="yogurt-path" d="M600,30 C520,-20 390,30 330,176" fill="none"/>
    ${steam(320, 50, 'steam')}
    <g class="sketch">${pot(320, 190, 190, 34, 'curry', '#9c4a1c')}</g>
    <ellipse class="yogurt" cx="320" cy="194" rx="0" ry="0" fill="#fbf6ec"/>
    <g class="taste-spoon" transform="translate(470 250) rotate(-30) scale(1.2)">${spoon()}
      <ellipse cx="0" cy="-2" rx="11" ry="15" fill="#9c4a1c"/></g>
    <g class="yogurt-spoon" opacity="0">
      <ellipse cx="0" cy="0" rx="22" ry="12" fill="${COLOURS.wood}" stroke="${COLOURS.ink}" stroke-width="2.5"/>
      <ellipse cx="0" cy="-3" rx="15" ry="6" fill="#fbf6ec"/>
      <rect x="18" y="-4" width="70" height="8" rx="4" fill="${COLOURS.wood}" stroke="${COLOURS.ink}" stroke-width="2.5"/>
    </g>`;
  return {
    path: svg.querySelector('.yogurt-path'),
    yogurtSpoon: svg.querySelector('.yogurt-spoon'),
    yogurt: svg.querySelector('.yogurt'),
    curry: svg.querySelector('.curry'),
    steamEl: svg.querySelector('.steam')
  };
}

export default {
  id: 'taste',
  detector: 'face',

  enter(ctx) {
    const text = story.taste;
    ctx.say(text.mom);
    const mom = showMom(ctx.$('.mom-art'), 'taste');
    ctx.cleanup(mom.stop);

    const scene = ctx.$('.scene');
    const { path, yogurtSpoon, yogurt, curry, steamEl } = buildScene(scene);
    gsap.set(steamEl, { opacity: 0.7 });
    const steamLoop = gsap.to(steamEl, { y: -8, opacity: 0.35, duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    ctx.cleanup(() => steamLoop.kill());

    const taste = new TasteDetector();   // a fresh calibration, right before tasting
    let done = false;
    let busy = false;                    // while the yogurt goes in
    let calibrateFrom = performance.now() + SETTLE_MS;   // ignore faces until then
    let narrowerSince = null;

    // Start the neutral calibration again (button, or when the baseline turns out to be a smile)
    const recalibrate = () => {
      taste.recalibrate();
      calibrateFrom = performance.now() + SETTLE_MS;
      narrowerSince = null;
      mom.react('watch');
      ctx.hint(text.calibrating);
    };
    const againButton = ctx.$('[data-act="recalibrate"]');
    againButton.textContent = text.recalibrate;
    ctx.listen(againButton, 'click', recalibrate);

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

    // Too spicy: she laughs, a spoon of yogurt flies along a path into the pot (MotionPath)
    const tooSpicy = () => {
      busy = true;
      ctx.say(text.spicy);
      mom.react('laugh');
      const tl = gsap.timeline({ onComplete: () => { busy = false; mom.react('watch'); ctx.say(text.again); } });
      tl.set(yogurtSpoon, { opacity: 1, rotation: 0 })
        .to(yogurtSpoon, {
          duration: 1.2,
          ease: 'power1.inOut',
          motionPath: { path, align: path, alignOrigin: [0.5, 0.5] }   // follow the <path> in the SVG
        })
        .to(yogurtSpoon, { rotation: -70, duration: 0.3 })                     // tip the spoon
        .to(yogurt, { attr: { rx: 50, ry: 10 }, duration: 0.4 }, '<')         // '<' = at the same time as the tip
        .to(curry, { attr: { fill: '#c97a45' }, duration: 1 }, '<')
        .to(yogurtSpoon, { opacity: 0, duration: 0.4 })
        .to(yogurt, { attr: { rx: 0, ry: 0 }, duration: 1.4 }, '<')           // stirred in
        .set(yogurtSpoon, { clearProps: 'transform' });                        // back to the start for next time
    };

    const justRight = () => {
      if (done) return;
      done = true;
      ctx.say(text.right);
      mom.react('smile');
      ctx.progress(1);
      ctx.later(() => ctx.next(), 2000);
    };

    // Handles what the TasteDetector returns (from the camera AND from the mouse/keyboard)
    const handle = event => {
      if (event === 'calibrated') ctx.hint(text.hint);
      if (event === 'too-spicy' && !busy && !done) tooSpicy();
      if (event === 'right') justRight();
      // The bar shows the calibration first, then how much you smile (100% only when done)
      const readyToTaste = taste.calibrated || ctx.mode === 'mouse';   // the mouse needs no calibration
      if (!done) ctx.progress(readyToTaste ? Math.min(0.9, taste.warmth) : taste.progress * 0.3);
    };

    // Camera
    let lastDiagnostics = 0;
    ctx.on('face', face => {
      const now = performance.now();
      if (!taste.calibrated && now < calibrateFrom) return;   // let the face settle first
      handle(taste.update(face));

      // Self-repair: mouth much narrower than "neutral" → the baseline was a smile
      const changes = taste.changes;
      if (taste.calibrated && changes && changes.width < NARROWER_THAN_BASELINE) {
        narrowerSince = narrowerSince ?? now;
        if (now - narrowerSince > NARROWER_FOR_MS) recalibrate();
      } else {
        narrowerSince = null;
      }

      // For the debug panel (press D): what the face does compared with neutral, like E6's "why" line
      if (changes && now - lastDiagnostics > 250) {
        lastDiagnostics = now;
        const r = v => Math.round(v * 10) / 10;
        values.set({ taste: `width ${r(changes.width)}% · corners ${r(changes.lift)} · brows ${r(changes.brow)}% · eyes ${r(changes.eyes)}% · warmth ${r(taste.warmth)} · spicy ${r(taste.spicy)}` });
      }
    });
    ctx.cleanup(() => values.set({ taste: null }));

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
