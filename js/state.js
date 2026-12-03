// ============================================================================
// state.js — ALL the state of the application lives here
// ============================================================================
//
// There are two kinds of state:
//
// 1. MACHINES (see core/machine.js) — things that are in one clear state at
//    a time. Seven of them run side by side and don't block each other:
//
//      flow        which recipe step the visitor is in (the story)
//      input       does the visitor use the camera or the mouse?
//      camera      the webcam's own life cycle, including every kind of error
//      handPose    is the hand model loading / ready / broken?
//      faceMesh    same, for the face model
//      classifier  the self-trained network (open / fist / pinch)
//      session     running / paused (tab hidden) / blocked (camera lost)
//
// 2. VALUES (see core/store.js) — numbers and lists that change all the time
//    (fps, light, warnings, sample counts…).
//
// Every change in any of them is broadcast to `onAnyChange` listeners.
// The debug panel (press D) and the <body data-…> attributes use that.
// ============================================================================

import { createMachine } from './core/machine.js';
import { createStore } from './core/store.js';

// The recipe steps, in order. Each one has a module in js/steps/ and a <section> in index.html.
export const STEPS = ['intro', 'setup', 'teach', 'chop', 'grind', 'spices', 'stir', 'taste', 'alone', 'finale'];

// The classifier needs at least this many recordings of EACH hand shape before it can train
export const MIN_SAMPLES = 15;


// ---------- "Something changed" broadcast ----------
const changeListeners = new Set();

export function onAnyChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function broadcast(change) {
  changeListeners.forEach(listener => listener(change));
}


// ---------- Live values ----------
export const values = createStore({
  gpu: '',                // from the system check: 'webgpu' | 'webgl' | 'none'
  backend: '',            // the TF.js backend ml5 ended up with: 'webgpu' | 'webgl' | 'cpu'
  fps: 0,                 // how many camera results per second
  light: null,            // { avg, status, detail } from measureLight()
  framing: null,          // result of checkHandFraming()
  warnings: [],           // system checks that came back 'warn' or 'fail'
  smallScreen: false,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  samples: { open: 0, fist: 0, pinch: 0 },   // recorded training samples per shape
  spicesAdded: 0,
  taste: null,            // live face changes in the taste step (debug panel)
  lastError: null         // { name, message } of the last camera/model error
});
values.subscribe((now, before) => broadcast({ id: 'values', s: now, prev: before }));


// ---------- flow: the story ----------
// Every step gets the same three events:
//   NEXT     go to the next step
//   GOTO     jump to any step: { to: 'stir' } (progress dots + debug panel)
//   RESTART  back to the intro
// Then two exceptions are patched in below.
const flowStates = {};
STEPS.forEach((step, index) => {
  flowStates[step] = {
    on: {
      NEXT: STEPS[index + 1],
      GOTO: ({ to }) => (STEPS.includes(to) ? to : undefined),   // guard: only real step names
      RESTART: 'intro'
    }
  };
});

// Exception 1: in mouse mode, skip "teach" (there are no hands to teach the network)
flowStates.setup.on.NEXT = () => (machines.input.is('mouse') ? 'chop' : 'teach');

// Exception 2: the finale is the last step, there is no NEXT
delete flowStates.finale.on.NEXT;


// ---------- handPose and faceMesh share the same shape ----------
function createModelMachine(id) {
  return createMachine({
    id,
    initial: 'idle',
    states: {
      idle:    { on: { LOAD: 'loading' } },
      loading: { on: { LOADED: 'ready', FAILED: 'error' } },
      ready:   { on: { UNLOAD: 'idle' } },
      error:   { on: { LOAD: 'loading' } }      // allowed to try again
    }
  }, broadcast);
}


// ---------- All machines ----------
export const machines = {
  flow: createMachine({ id: 'flow', initial: 'intro', states: flowStates }, broadcast),

  input: createMachine({
    id: 'input',
    initial: 'none',
    states: {
      none:   { on: { CAMERA: 'camera', MOUSE: 'mouse' } },
      camera: { on: { MOUSE: 'mouse', FALLBACK: 'mouse' } },   // FALLBACK = the camera failed
      mouse:  { on: { CAMERA: 'camera' } }
    }
  }, broadcast),

  camera: createMachine({
    id: 'camera',
    initial: 'idle',
    states: {
      idle:       { on: { REQUEST: 'requesting' } },
      requesting: { on: { GRANTED: 'on', DENIED: 'denied', NOT_FOUND: 'missing', BUSY: 'busy', INSECURE: 'insecure', ERROR: 'error' } },
      on:         { on: { LOST: 'lost', STOP: 'idle' } },
      lost:       { on: { RETRY: 'requesting', STOP: 'idle' } },
      denied:     { on: { RETRY: 'requesting', STOP: 'idle' } },
      missing:    { on: { RETRY: 'requesting', STOP: 'idle' } },
      busy:       { on: { RETRY: 'requesting', STOP: 'idle' } },
      insecure:   { on: { STOP: 'idle' } },          // no RETRY: trying again on http won't help
      error:      { on: { RETRY: 'requesting', STOP: 'idle' } }
    }
  }, broadcast),

  handPose: createModelMachine('handPose'),
  faceMesh: createModelMachine('faceMesh'),

  classifier: createMachine({
    id: 'classifier',
    initial: 'untrained',
    states: {
      untrained:  { on: { COLLECT: 'collecting' } },
      collecting: { on: {
        RECORD: 'recording',
        TRAIN: () => (enoughSamples() ? 'training' : undefined)   // guard: blocked until there are enough samples
      } },
      recording:  { on: { RECORDED: 'collecting' } },
      training:   { on: { TRAINED: 'ready', FAILED: 'collecting' } },
      ready:      { on: { RETRAIN: 'collecting' } }
    }
  }, broadcast),

  session: createMachine({
    id: 'session',
    initial: 'running',
    states: {
      running: { on: { HIDE: 'paused', BLOCK: 'blocked' } },
      paused:  { on: { SHOW: 'running', BLOCK: 'blocked' } },
      blocked: { on: { RESOLVE: 'running' } }   // camera lost: wait for "Try again" or "Continue with my mouse"
    }
  }, broadcast)
};


// ---------- Helpers ----------
export function enoughSamples() {
  const samples = values.get().samples;
  return samples.open >= MIN_SAMPLES && samples.fist >= MIN_SAMPLES && samples.pinch >= MIN_SAMPLES;
}

// Everything in one flat object, for the debug panel
export function snapshot() {
  const machineStates = {};
  for (const [name, machine] of Object.entries(machines)) {
    machineStates[name] = machine.state;
  }
  // Pull out the values that need shortening; keep the rest as they are
  const { warnings, light, framing, ...otherValues } = values.get();
  return {
    ...machineStates,
    ...otherValues,
    light: light?.detail,
    framing: framing?.detail,
    warnings: warnings.map(w => `${w.status}: ${w.label}`)
  };
}
