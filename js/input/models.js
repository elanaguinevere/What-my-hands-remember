// ============================================================================
// models.js — load the ml5 models and run one of them at a time
// ============================================================================
//
//   loadHandPose()   load the hand model  (→ machines.handPose: loading → ready / error)
//   loadFaceMesh()   load the face model  (→ machines.faceMesh)
//   useDetector('hand' | 'face' | null)
//                    called by main.js on every step change: which model
//                    should be running right now?
//
// Every result goes out on the bus (core/bus.js):
//   'hand'   the first hand HandPose found, or null
//   'face'   the first face FaceMesh found, or null
//   'shape'  { open, fist, pinch } from the classifier (only when a step asks for shapes)
//
// Only ONE model runs at a time, and detection stops when the tab is hidden
// or the camera is lost (session machine). That keeps slower laptops usable.
// ============================================================================

import { machines, values } from '../state.js';
import { bus } from '../core/bus.js';
import { loadScript, withTimeout, backendCheck, measureLight, checkHandFraming } from '../core/system-check.js';
import { video } from './camera.js';
import { classifier } from '../ml/classifier.js';

const ML5_SRC = 'js/lib/ml5.min.js';
const LOAD_TIMEOUT = 45000;           // ms before we give up on loading
const CLASSIFY_EVERY = 70;            // ms between two hand-shape classifications (E5)

const models = { hand: null, face: null };   // the loaded ml5 models
let activeDetector = null;   // which model is running right now: 'hand' | 'face' | null
let wantedDetector = null;   // which model the current step asked for
let wantShapes = false;      // does the current step want 'shape' events?


// ============================================================================
// Loading
// ============================================================================

// ml5 is 4.5 MB, so it's only loaded when the visitor chooses the camera
async function ensureMl5() {
  if (window.ml5) return;
  await loadScript(ML5_SRC, LOAD_TIMEOUT);
}

function createModel(kind) {
  if (kind === 'hand') {
    // E1: the 'lite' model keeps WebGL above 20 fps; with WebGPU the 'full' model is fast enough
    const modelType = values.get().gpu === 'webgpu' ? 'full' : 'lite';
    return ml5.handPose({ maxHands: 1, flipped: true, modelType });
  }
  return ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, flipped: true });
}

async function load(kind) {
  const machine = kind === 'hand' ? machines.handPose : machines.faceMesh;

  // Already loaded or loading? Then just wait for that.
  if (machine.is('ready', 'loading')) return waitUntilReady(machine);

  machine.send('LOAD');
  try {
    await ensureMl5();

    // ml5 1.4 without p5.js: ml5.handPose() returns a PROMISE of the model,
    // so it has to be awaited (see the project notes / LOG.md)
    const modelName = kind === 'hand' ? 'HandPose' : 'FaceMesh';
    models[kind] = await withTimeout(createModel(kind), LOAD_TIMEOUT, modelName);

    values.set({ backend: backendCheck().detail });
    machine.send('LOADED');

    // The step may have asked for this model while it was still loading
    if (wantedDetector === kind) start(kind);
  } catch (err) {
    values.set({ lastError: { name: err.name, message: err.message } });
    machine.send('FAILED', { error: err });
    throw err;
  }
}

// A promise that resolves when the machine reaches 'ready' (or rejects on 'error')
function waitUntilReady(machine) {
  return new Promise((resolve, reject) => {
    if (machine.is('ready')) return resolve();
    const stopListening = machine.subscribe(change => {
      if (change.to === 'ready') {
        stopListening();
        resolve();
      }
      if (change.to === 'error') {
        stopListening();
        reject(new Error('model failed'));
      }
    });
  });
}

export const loadHandPose = () => load('hand');
export const loadFaceMesh = () => load('face');


// ============================================================================
// Detection
// ============================================================================
const resultTimes = [];      // times of the results in the last 2 s, to calculate fps
let lastShapeAt = 0;         // when we last classified the hand shape
let latestHand = null;       // the latest hand, for the framing check below

// ml5 calls this for every video frame it has analysed
function onResults(kind, results) {
  const now = performance.now();
  resultTimes.push(now);
  while (now - resultTimes[0] > 2000) resultTimes.shift();

  const first = results[0] || null;   // we only track one hand / one face
  bus.emit(kind, first);

  if (kind === 'hand') {
    // Hand shape, at most every 70 ms (classifying every frame is too heavy)
    if (wantShapes && first && now - lastShapeAt > CLASSIFY_EVERY) {
      lastShapeAt = now;
      classifier.classify(first.keypoints).then(confidences => {
        if (confidences) bus.emit('shape', confidences);
      });
    }
    // While the teach step is recording, every frame becomes a training sample
    if (first && classifier.recordingLabel) {
      classifier.addSample(classifier.recordingLabel, first.keypoints);
    }
    latestHand = first;
  }
}

function start(kind) {
  const alreadyRunning = activeDetector === kind;
  if (alreadyRunning || !models[kind] || !machines.camera.is('on')) return;
  stop();
  models[kind].detectStart(video, results => onResults(kind, results));
  activeDetector = kind;
}

function stop() {
  if (activeDetector && models[activeDetector]) models[activeDetector].detectStop();
  activeDetector = null;
}

// Which model is running right now ('hand' | 'face' | null), for the coach
export const getActiveDetector = () => activeDetector;

// main.js calls this on every step change (and when the input changes)
export function useDetector(kind, { shapes = false } = {}) {
  wantedDetector = kind;
  wantShapes = shapes;
  if (!kind || !machines.input.is('camera')) return stop();
  if (machines.session.is('running')) start(kind);
}

// Pause when the tab is hidden or the camera is lost; resume afterwards
machines.session.subscribe(({ to }) => {
  if (to === 'running') useDetector(wantedDetector, { shapes: wantShapes });
  else stop();
});
machines.camera.subscribe(({ to }) => {
  if (to !== 'on') stop();
});


// ============================================================================
// Live checks, twice per second: fps, light, hand framing
// ============================================================================
setInterval(() => {
  if (!activeDetector) return;

  // fps = number of results ÷ the time between the first and the last one
  const count = resultTimes.length;
  let fps = 0;
  if (count > 1) {
    const seconds = (resultTimes[count - 1] - resultTimes[0]) / 1000;
    fps = (count - 1) / seconds;
  }

  const patch = {
    fps: Math.round(fps * 10) / 10,   // one decimal
    light: measureLight(video)
  };
  if (activeDetector === 'hand') {
    patch.framing = checkHandFraming(latestHand, video.videoWidth, video.videoHeight);
  }
  values.set(patch);
}, 500);
