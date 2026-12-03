// ============================================================================
// classifier.js — the self-trained hand-shape network: open / fist / pinch
// (ported from experiments/1-ml5/e5-pinch-classifier)
// ============================================================================
//
// HOW IT WORKS
// 1. RECORD   In the teach step the visitor holds each shape for 2.5 s.
//             Every camera frame becomes one "sample": 42 numbers that
//             describe the hand (see handFeatures() in gestures/hand.js),
//             plus the label ('open', 'fist' or 'pinch').
// 2. TRAIN    ml5.neuralNetwork learns which numbers belong to which label.
// 3. CLASSIFY During the spices step every new hand is sent to the network,
//             which answers with a confidence per label: { open, fist, pinch }.
//
// Until the network is trained (or when the visitor skips training) it uses
// simple distance rules instead (heuristicShape), so the spices step always works.
//
// Its state lives in machines.classifier:
//   untrained → collecting ⇄ recording → training → ready
// ============================================================================

import { machines, values, MIN_SAMPLES } from '../state.js';
import { handFeatures, heuristicShape } from '../gestures/hand.js';

export const LABELS = ['open', 'fist', 'pinch'];

class HandShapeClassifier {
  constructor() {
    this.samples = [];            // [{ label, features }]
    this.nn = null;               // the ml5 neural network, once training starts
    this.recordingLabel = null;   // while recording: which shape. models.js checks this every frame.
    this.useRules = false;        // true = the visitor skipped training, always use the rules
  }

  // Called by models.js for every hand frame while recording
  addSample(label, keypoints) {
    this.samples.push({ label, features: handFeatures(keypoints) });

    // Count the samples per shape, for the "12/15" counters on screen
    const counts = { open: 0, fist: 0, pinch: 0 };
    this.samples.forEach(sample => counts[sample.label]++);
    values.set({ samples: counts });
  }

  // Record one shape for `ms` milliseconds.
  // (The 3-2-1 countdown is done by the teach step before calling this.)
  async record(label, ms = 2500) {
    machines.classifier.send('COLLECT');                 // does nothing if already collecting
    if (!machines.classifier.send('RECORD')) return;     // not allowed right now (e.g. training)

    this.recordingLabel = label;                         // from now on, models.js adds samples
    await new Promise(resolve => setTimeout(resolve, ms));
    this.recordingLabel = null;

    machines.classifier.send('RECORDED');
  }

  async train({ epochs = 40, batchSize = 16, onEpoch } = {}) {
    // The machine's guard refuses TRAIN when there are too few samples
    if (!machines.classifier.send('TRAIN')) {
      throw new Error(`need at least ${MIN_SAMPLES} samples of each shape`);
    }
    try {
      // TF.js must be fully initialised before training (found in E5, 16 Nov)
      if (ml5.tf?.ready) await ml5.tf.ready();

      // Note: unlike ml5.handPose(), ml5.neuralNetwork() is NOT a promise
      this.nn = ml5.neuralNetwork({ task: 'classification', debug: false });
      for (const sample of this.samples) {
        this.nn.addData(sample.features, [sample.label]);
      }
      this.nn.normalizeData();   // scale every input to 0..1, which helps the network learn

      // ml5's train() uses callbacks; wrap it in a promise so we can await it
      await new Promise(resolve => {
        this.nn.train(
          { epochs, batchSize },
          (epoch, logs) => {
            const loss = typeof logs === 'number' ? logs : logs?.loss;
            onEpoch?.(epoch, loss);
          },
          resolve   // called when training is finished
        );
      });

      machines.classifier.send('TRAINED');
    } catch (err) {
      machines.classifier.send('FAILED', { error: err });
      throw err;
    }
  }

  // keypoints → Promise of { open, fist, pinch } (or null if the network gave no answer)
  classify(keypoints) {
    if (this.useRules || !machines.classifier.is('ready')) {
      return Promise.resolve(heuristicShape(keypoints));
    }
    return new Promise(resolve => {
      this.nn.classify(handFeatures(keypoints), (first, second) => {
        // ml5 1.x passes the results first; older versions passed (error, results)
        const results = Array.isArray(first) ? first : second;
        if (!results) return resolve(null);

        // ml5 gives [{ label: 'pinch', confidence: 0.92 }, …]; turn it into { open, fist, pinch }
        const confidences = { open: 0, fist: 0, pinch: 0 };
        results.forEach(result => { confidences[result.label] = result.confidence; });
        resolve(confidences);
      });
    });
  }

  // Forget everything ("Begin again": a new visitor has new hands)
  reset() {
    this.samples = [];
    this.nn = null;
    this.recordingLabel = null;
    this.useRules = false;
    values.set({ samples: { open: 0, fist: 0, pinch: 0 } });
    if (machines.classifier.is('ready')) machines.classifier.send('RETRAIN');
  }
}

// One shared classifier for the whole app
export const classifier = new HandShapeClassifier();
