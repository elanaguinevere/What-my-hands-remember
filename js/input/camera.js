// ============================================================================
// camera.js — turn the webcam on and off, and report it to machines.camera
// ============================================================================
//
//   startCamera()   ask permission, start the video → camera machine goes to 'on'
//                   (or to 'denied', 'missing', 'busy'… and the error is thrown)
//   stopCamera()    stop the video → camera machine goes back to 'idle'
//
// The <video id="video"> element in index.html shows the stream; the models
// in models.js read their frames from it.
// ============================================================================

import { machines, values } from '../state.js';
import { watchCamera } from '../core/system-check.js';

export const video = document.getElementById('video');
let stream = null;   // the MediaStream from getUserMedia, while the camera is on

// The browser reports a camera error as an Error with a `name`.
// This table turns that name into the event for the camera machine.
const EVENT_FOR_ERROR = {
  InsecureContext: 'INSECURE',      // our own name, thrown below
  NotAllowedError: 'DENIED',        // the visitor clicked "Block"
  SecurityError: 'DENIED',
  NotFoundError: 'NOT_FOUND',       // no camera
  OverconstrainedError: 'NOT_FOUND',
  NotReadableError: 'BUSY',         // another app (Zoom, Teams…) is using it
  AbortError: 'BUSY'
};

function namedError(name, message) {
  const err = new Error(message);
  err.name = name;
  return err;
}

export async function startCamera() {
  // From 'idle' it's a first REQUEST; from an error state it's a RETRY
  machines.camera.send(machines.camera.is('idle') ? 'REQUEST' : 'RETRY');

  try {
    if (!window.isSecureContext) throw namedError('InsecureContext', 'not https');
    if (!navigator.mediaDevices?.getUserMedia) throw namedError('NotSupportedError', 'no camera API');

    // This line shows the browser's permission popup the first time
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false
    });
    video.srcObject = stream;
    await video.play();

    // Important: without these two lines TF.js sees a 0 × 0 image and finds nothing
    video.width = video.videoWidth;
    video.height = video.videoHeight;

    // If the camera disappears later (unplugged, taken by another app), tell the machine
    watchCamera(stream, reason => {
      if (machines.camera.is('on')) machines.camera.send('LOST', { reason });
    });

    machines.camera.send('GRANTED');
    return stream;
  } catch (err) {
    values.set({ lastError: { name: err.name, message: err.message } });
    machines.camera.send(EVENT_FOR_ERROR[err.name] || 'ERROR', { error: err });
    throw err;   // let the caller (setup step) show a message
  }
}

export function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  machines.camera.send('STOP');
}
