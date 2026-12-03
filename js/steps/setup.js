// ============================================================================
// Step: setup — choose camera or mouse
// ============================================================================
// Camera path: permission → camera on → HandPose loaded → (teach) next step.
// If anything fails, the visitor gets one clear sentence and can continue with the mouse.
//
// Findings used here:
//   E9 the system checks run at boot; here we only show the ones a visitor
//      can act on, in plain words (the technical details stay in the debug panel)
//   E1 a browser without GPU runs HandPose at 0.5 fps → offer the mouse
// ============================================================================

import { story } from '../story.js';
import { machines, values } from '../state.js';
import { startCamera } from '../input/camera.js';
import { loadHandPose } from '../input/models.js';
import { explainError } from '../core/system-check.js';
import { notice } from '../ui.js';

// System checks that make the camera impossible (see core/system-check.js)
const CAMERA_BLOCKERS = ['secure', 'camera-api', 'camera-count'];

// What to tell the visitor for each check that went wrong (others are not shown)
const FOR_VISITORS = {
  secure: 'This page isn\'t on a secure connection, so the camera can\'t be used here.',
  'camera-api': 'This browser can\'t use a camera. A recent Chrome, Edge or Firefox can.',
  'camera-count': 'I can\'t find a camera on this computer.',
  'camera-permission': 'The camera is blocked for this site. Click the camera icon in the address bar to allow it.',
  gpu: 'This browser can\'t use the graphics card, so the camera would be very slow here. The mouse works better.'
};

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
    cameraButton.disabled = false;
    mouseButton.disabled = false;
    const message = ctx.$('.message');
    message.textContent = '';

    // Only the problems a visitor can do something about
    const warnings = ctx.values.get().warnings.filter(w => w.status === 'fail' && FOR_VISITORS[w.id]);
    ctx.$('.checks').innerHTML = warnings.map(w => `<li class="${w.status}">${FOR_VISITORS[w.id]}</li>`).join('');

    const cameraImpossible = warnings.some(w => CAMERA_BLOCKERS.includes(w.id));
    cameraButton.disabled = cameraImpossible;
    if (cameraImpossible) {
      message.textContent = 'You can cook with your mouse.';
      mouseButton.className = '';   // make the mouse the main button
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

        // E1: on the CPU it's about 0.5 fps, far too slow to cook with
        if (values.get().backend === 'cpu') {
          const choice = await notice({
            title: text.slowTitle,
            text: text.slowText,
            actions: { mouse: story.coach.useMouse, camera: story.coach.keepCamera }
          });
          if (choice === 'mouse') {
            machines.input.send('MOUSE');
            ctx.next();
            return;
          }
        }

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
