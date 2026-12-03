// ============================================================================
// main.js — starts the app and runs the steps
// ============================================================================
//
// The `flow` machine (state.js) decides WHICH step is active. This file makes
// that happen on screen. Every time the step changes, runStep() does:
//
//   1. exit the old step, and clean up everything it registered
//      (bus listeners, DOM listeners, timers)
//   2. show the new step's <section> and hide the others
//   3. tell models.js which detector to run (hand, face or none)
//   4. enter the new step
//
// Like the course demos, everything starts in init() at the bottom of the file.
// ============================================================================

import { machines, values, STEPS } from './state.js';
import { bus } from './core/bus.js';
import { staticChecks } from './core/system-check.js';
import { useDetector } from './input/models.js';
import { startCamera } from './input/camera.js';
import { initCoach } from './input/coach.js';
import { story } from './story.js';
import { initStatusLight, initProgress, initDebug, initBodyState, toast, notice } from './ui.js';

import intro from './steps/intro.js';
import setup from './steps/setup.js';
import teach from './steps/teach.js';
import chop from './steps/chop.js';
import grind from './steps/grind.js';
import spices from './steps/spices.js';
import stir from './steps/stir.js';
import taste from './steps/taste.js';
import alone from './steps/alone.js';
import finale from './steps/finale.js';

// Step name → step module
const stepModules = { intro, setup, teach, chop, grind, spices, stir, taste, alone, finale };
console.assert(STEPS.every(name => stepModules[name]), 'every step in STEPS needs a module');


// ============================================================================
// The step context ("ctx")
// ============================================================================
// Every step gets a `ctx` object in enter(ctx). It contains everything a step
// is allowed to use. The important trick: listeners and timers made through
// ctx are remembered in `cleanups`, and removed automatically when the step
// ends. So a step can never leave something running in the background.
function makeContext(step) {
  const el = document.querySelector(`.step[data-step="${step.id}"]`);   // this step's <section>
  const cleanups = [];   // functions that undo something; all called on exit

  const ctx = {
    el,
    story: story[step.id],   // this step's text from story.js
    values,

    // Find elements INSIDE this step's section (like document.querySelector, but scoped)
    $: selector => el.querySelector(selector),
    $$: selector => [...el.querySelectorAll(selector)],

    // 'camera' only if the visitor chose the camera AND it is actually on
    get mode() {
      return machines.input.is('camera') && machines.camera.is('on') ? 'camera' : 'mouse';
    },
    get reducedMotion() {
      return values.get().reducedMotion;
    },

    next: () => machines.flow.send('NEXT'),
    useMouse: () => machines.input.send('MOUSE'),

    // Mom's line (fades in)
    say(text) {
      const sayEl = el.querySelector('.say');
      if (!sayEl) return;
      sayEl.textContent = text;
      gsap.fromTo(sayEl, { opacity: 0 }, { opacity: 1, duration: 0.5 });
    },

    // The instruction for the visitor (only touched when the text really changes,
    // because this is called on every camera frame in some steps)
    hint(text) {
      const hintEl = el.querySelector('.hint');
      if (hintEl && hintEl.textContent !== text) hintEl.textContent = text;
    },

    // The progress bar of this step, 0..1
    progress(fraction) {
      const bar = el.querySelector('.step-progress > i');
      if (bar) bar.style.width = `${Math.round(fraction * 100)}%`;
    },

    // ----- Things that are cleaned up automatically on exit -----

    // Listen to a bus event ('hand', 'face', 'shape')
    on(event, handler) {
      cleanups.push(bus.on(event, handler));
    },
    // addEventListener on any element
    listen(target, type, handler, options) {
      target.addEventListener(type, handler, options);
      cleanups.push(() => target.removeEventListener(type, handler, options));
    },
    // setTimeout
    later(fn, ms) {
      const id = setTimeout(fn, ms);
      cleanups.push(() => clearTimeout(id));
    },
    // setInterval
    every(fn, ms) {
      const id = setInterval(fn, ms);
      cleanups.push(() => clearInterval(id));
    },
    // await ctx.wait(700) — pause inside an async function
    wait: ms => new Promise(resolve => ctx.later(resolve, ms)),
    // Anything else that needs undoing (a GSAP timeline, a SplitText…)
    cleanup(fn) {
      cleanups.push(fn);
    },

    // Called by runStep(): undo everything, newest first
    _dispose() {
      while (cleanups.length) {
        const undo = cleanups.pop();
        try { undo(); } catch (err) { console.error(err); }
      }
    }
  };
  return ctx;
}


// ============================================================================
// The step runner
// ============================================================================
let currentStep = null;   // the active step module
let ctx = null;           // the active step's context

function runStep(id) {
  const step = stepModules[id];
  const previousEl = ctx?.el;

  // 1. Leave the old step
  if (currentStep) {
    try { currentStep.exit?.(ctx); } catch (err) { console.error(err); }
    ctx._dispose();
  }

  // 2. Show the new step's section
  currentStep = step;
  ctx = makeContext(step);
  document.querySelectorAll('.step').forEach(section => {
    section.classList.toggle('active', section === ctx.el);
  });
  document.body.classList.toggle('scrolling', !!step.scroll);   // only the 'alone' step scrolls
  if (previousEl && previousEl !== ctx.el) {
    const duration = values.get().reducedMotion ? 0.2 : 0.8;
    gsap.fromTo(ctx.el, { opacity: 0 }, { opacity: 1, duration });
  }

  // 3. Run the right detector for this step
  useDetector(step.detector, { shapes: !!step.shapes });

  // 4. Enter the new step
  try {
    step.enter(ctx);
  } catch (err) {
    console.error(`step ${id} failed to start`, err);
    toast('Something went wrong in this step. You can skip it with the button below.', { force: true });
  }
}

// Whenever the flow machine changes state, run that step
machines.flow.subscribe(({ to }) => runStep(to));

// If the input changes in the middle of a step (camera lost → mouse),
// update the hint text and switch the detector on or off
machines.input.subscribe(() => {
  if (!currentStep) return;
  const text = story[currentStep.id];
  if (text?.hint) {
    ctx.hint(ctx.mode === 'camera' ? text.hint : (text.mouseHint || text.hint));
  }
  useDetector(currentStep.detector, { shapes: !!currentStep.shapes });
});


// ============================================================================
// Session: pause when the tab is hidden, block when the camera is lost
// ============================================================================
document.addEventListener('visibilitychange', () => {
  machines.session.send(document.hidden ? 'HIDE' : 'SHOW');
});

machines.camera.subscribe(async ({ to }) => {
  if (to !== 'lost' || !machines.input.is('camera')) return;

  machines.session.send('BLOCK');   // stops detection until the visitor chooses
  const choice = await notice({
    title: story.errors.lost,
    text: 'Is it still plugged in, or is another app using it?',
    actions: { retry: story.errors.retry, mouse: story.errors.mouse }
  });

  if (choice === 'retry') {
    try {
      await startCamera();
    } catch {
      machines.input.send('FALLBACK');
      toast('Still no camera. You\'re cooking with your mouse now.', { force: true });
    }
  } else {
    machines.input.send('MOUSE');
  }
  machines.session.send('RESOLVE');
});


// ============================================================================
// Errors nobody caught: log them, and tell the visitor now and then
// (toast() is rate-limited, so an error in a loop can't spam the screen)
// ============================================================================
addEventListener('error', event => {
  console.error(event.error || event.message);
  toast('Something hiccupped, but you can keep cooking.');
});
addEventListener('unhandledrejection', event => {
  console.error(event.reason);
  toast('Something hiccupped, but you can keep cooking.');
});


// ============================================================================
// init: runs once when the page loads
// ============================================================================
const init = async () => {
  // Which libraries loaded? (They are classic <script> tags in index.html, so they live on `window`.)
  const libs = {
    gsap: !!window.gsap,
    ScrollTrigger: !!window.ScrollTrigger,
    SplitText: !!window.SplitText,
    DrawSVG: !!window.DrawSVGPlugin,
    MotionPath: !!window.MotionPathPlugin
  };

  // Without GSAP nothing can animate: CSS then shows the static text version of the story
  if (!libs.gsap) {
    document.body.classList.add('static');
    return;
  }

  const plugins = [
    window.ScrollTrigger, window.SplitText, window.DrawSVGPlugin,
    window.MotionPathPlugin, window.MorphSVGPlugin, window.ScrollToPlugin
  ].filter(Boolean);   // leave out the ones that didn't load
  gsap.registerPlugin(...plugins);

  // System checks (https, camera, GPU, screen size…)
  const checks = await staticChecks({ libs });
  const gpuCheck = checks.find(check => check.id === 'gpu');
  let gpu = 'none';
  if (gpuCheck?.status === 'ok') gpu = 'webgpu';
  else if (gpuCheck?.status === 'warn') gpu = 'webgl';

  values.set({
    warnings: checks.filter(check => check.status !== 'ok'),
    gpu,
    smallScreen: checks.some(check => check.id === 'screen' && check.status !== 'ok')
  });

  initBodyState();
  initStatusLight();
  initProgress();
  initDebug();
  initCoach();   // camera preview points + tips ("I can't see your hand", "come closer"…)

  // "Skip" button on every interactive step, for when a gesture just won't work for someone
  document.getElementById('skip').addEventListener('click', () => machines.flow.send('NEXT'));

  if (values.get().smallScreen) {
    await notice({
      title: 'Best on a laptop or desktop',
      text: 'This kitchen is made for a bigger screen and a webcam.',
      actions: { go: 'Continue anyway' }
    });
  }

  // Start the first step (the flow machine starts in 'intro')
  runStep(machines.flow.state);
}

init();
