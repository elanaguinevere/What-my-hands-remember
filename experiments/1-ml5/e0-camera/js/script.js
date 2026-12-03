// E0 · Camera test — does the webcam work in this browser?

const startBtn = document.querySelector('#start');
const statusText = document.querySelector('#status');
const video = document.querySelector('#video');

const init = () => {
  startBtn.addEventListener('click', startCamera);
}

const startCamera = async () => {
  // The camera only works on https:// or on localhost
  if (!window.isSecureContext) {
    statusText.textContent = 'This page is not on https, so the browser blocks the camera.';
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusText.textContent = 'This browser does not support camera access.';
    return;
  }

  statusText.textContent = 'Asking for permission…';

  try {
    // This line makes the browser show the "allow camera?" popup
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480 },
      audio: false
    });

    video.srcObject = stream;
    await video.play();

    // Important for ml5 later: give the video real width/height attributes
    video.width = video.videoWidth;
    video.height = video.videoHeight;

    statusText.textContent = `Camera is on (${video.videoWidth}×${video.videoHeight}).`;
    startBtn.disabled = true;
  } catch (err) {
    statusText.textContent = explainError(err);
  }
}

// Explain each camera error in plain words
const explainError = (err) => {
  if (err.name === 'NotAllowedError') return 'You blocked the camera. Allow it via the camera icon in the address bar.';
  if (err.name === 'NotFoundError') return 'No camera was found.';
  if (err.name === 'NotReadableError') return 'The camera is busy in another app (Zoom, Teams…).';
  return 'Something went wrong: ' + err.name;
}

init();
