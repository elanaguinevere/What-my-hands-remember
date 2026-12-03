// ============================================================================
// Step: setup — choose camera or mouse
// ============================================================================
// Camera path: permission → camera on → HandPose loaded → next step.
// If anything fails, the visitor gets a clear sentence and can continue with the mouse.
// ============================================================================

import { story } from '../story.js';
import { machines } from '../state.js';
import { startCamera } from '../input/camera.js';
import { loadHandPose } from '../input/models.js';
import { explainError } from '../core/system-check.js';

// System checks that make the camera impossible (see core/system-check.js)
const CAMERA_BLOCKERS = ['secure', 'camera-api', 'camera-count'];

export default {
  id: 'setup',
  detector: null,

  enter(ctx) {
    const text = story.setup;
    ctx.$('h2').textContent = text.title;
    ctx.$('.lead').textContent = text.lead;

    const cameraButton = ctx.$('[data-act="camera"]');
    const mouseButton = ctx.$('[data-act="mouse"]');
    cameraButton.textContent = text.camera;
    mouseButton.textContent = text.mouse;
    const message = ctx.$('.message');

    // Show the warnings from the system check (no https, no camera, slow GPU, small screen…)
    const warnings = ctx.values.get().warnings;
    ctx.$('.checks').innerHTML = warnings
      .map(w => `<li class="${w.status}">${w.label}: ${w.detail}${w.fix ? ` — ${w.fix}` : ''}</li>`)
      .join('');

    const cameraImpossible = warnings.some(w => w.status === 'fail' && CAMERA_BLOCKERS.includes(w.id));
    cameraButton.disabled = cameraImpossible;
    if (cameraImpossible) {
      message.textContent = 'Your camera can\'t be used here, but you can cook with your mouse.';
    }

    ctx.listen(cameraButton, 'click', async () => {
      cameraButton.disabled = true;
      mouseButton.disabled = true;
      machines.input.send('CAMERA');
      message.textContent = text.loading;

      try {
        // After "Begin again" the camera is still on, so only start it when needed
        if (!machines.camera.is('on')) await startCamera();
        await loadHandPose();
        message.textContent = text.ready;
        ctx.later(() => ctx.next(), 900);
      } catch (err) {
        console.error(err);
        message.textContent = explainError(err);
        machines.input.send('FALLBACK');
        mouseButton.disabled = false;
        cameraButton.disabled = machines.camera.is('insecure');   // trying again on http is pointless
        cameraButton.textContent = 'Try the camera again';
      }
    });

    ctx.listen(mouseButton, 'click', () => {
      machines.input.send('MOUSE');
      ctx.next();
    });
  }
};
