// ============================================================================
// ui.js — the parts of the screen that are NOT inside a step
// ============================================================================
//   status light    top corner: grey idle · yellow loading · green on · red error
//   progress dots   one dot per cooking step (click a done one to go back)
//   toast           a short message that disappears by itself
//   notice          a dialog that waits for the visitor to choose
//   debug panel     press D (or add ?debug to the URL)
//   body state      <body data-camera="on" data-input="mouse" …> for CSS
// ============================================================================

import { machines, values, STEPS, snapshot, onAnyChange } from './state.js';
import { story } from './story.js';

const $ = selector => document.querySelector(selector);


// ---------- Status light ----------
const CAMERA_PROBLEMS = ['denied', 'missing', 'busy', 'insecure', 'error', 'lost'];

export function initStatusLight() {
  const light = $('#status-light');
  const label = $('#status-label');

  const update = () => {
    const camera = machines.camera.state;
    const handPose = machines.handPose.state;
    const faceMesh = machines.faceMesh.state;

    let colour = 'grey';
    let text = 'mouse mode';

    if (machines.input.is('camera')) {
      const hasProblem = CAMERA_PROBLEMS.includes(camera) || handPose === 'error' || faceMesh === 'error';
      const isLoading = camera === 'requesting' || handPose === 'loading' || faceMesh === 'loading';
      if (hasProblem) {
        colour = 'red';
        text = camera === 'lost' ? 'camera lost' : 'camera problem';
      } else if (isLoading) {
        colour = 'yellow';
        text = 'loading…';
      } else if (camera === 'on') {
        colour = 'green';
        text = `camera · ${values.get().fps || '–'} fps`;
      }
    } else if (machines.input.is('none')) {
      text = '';   // the visitor hasn't chosen yet
    }

    if (machines.session.is('paused')) {
      colour = 'grey';
      text = 'paused';
    }

    light.dataset.colour = colour;   // CSS colours the dot via [data-colour="…"]
    label.textContent = text;
  };

  onAnyChange(update);
  update();
}


// ---------- Progress dots (only for the cooking steps) ----------
export function initProgress() {
  const nav = $('#progress');
  const dotSteps = STEPS.filter(step => !['intro', 'setup', 'teach'].includes(step));

  nav.innerHTML = dotSteps
    .map(step => `<button data-to="${step}" aria-label="${step}" title="${step}"></button>`)
    .join('');

  nav.addEventListener('click', event => {
    const to = event.target.dataset.to;
    // Only go BACK to a step that's done. (Jumping forward is for the debug panel.)
    const isEarlierStep = dotSteps.indexOf(to) < dotSteps.indexOf(machines.flow.state);
    if (to && isEarlierStep) machines.flow.send('GOTO', { to });
  });

  machines.flow.subscribe(({ to }) => {
    const currentIndex = dotSteps.indexOf(to);
    nav.hidden = currentIndex < 0;   // hide the dots on intro / setup / teach
    [...nav.children].forEach((dot, index) => {
      dot.classList.toggle('done', index < currentIndex);
      dot.classList.toggle('current', index === currentIndex);
    });
  });
}


// ---------- Toast ----------
// At most one toast every 4 seconds (unless force: true), so an error that
// repeats every frame can't spam the visitor.
let lastToastAt = 0;
let hideToastTimer = null;

export function toast(text, { force = false, ms = 3500 } = {}) {
  const now = performance.now();
  if (!force && now - lastToastAt < 4000) return;
  lastToastAt = now;

  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(hideToastTimer);
  hideToastTimer = setTimeout(() => el.classList.remove('show'), ms);
}


// ---------- Notice ----------
// Shows a dialog with buttons and RETURNS A PROMISE that resolves with the key
// of the button the visitor clicked:
//
//   const choice = await notice({
//     title: 'I lost your camera.',
//     actions: { retry: 'Try again', mouse: 'Continue with my mouse' }
//   });
//   if (choice === 'retry') …
export function notice({ title, text, actions }) {
  const el = $('#notice');
  el.querySelector('h2').textContent = title;
  el.querySelector('p').textContent = text || '';
  const buttonBox = el.querySelector('.actions');
  buttonBox.innerHTML = '';

  return new Promise(resolve => {
    const keys = Object.keys(actions);
    for (const [key, label] of Object.entries(actions)) {
      const button = document.createElement('button');
      button.textContent = label;
      button.className = key === keys[0] ? '' : 'secondary';   // first action = main button
      button.addEventListener('click', () => {
        el.hidden = true;
        resolve(key);
      });
      buttonBox.appendChild(button);
    }
    el.hidden = false;
    buttonBox.querySelector('button')?.focus();
  });
}


// ---------- Debug panel ----------
export function initDebug() {
  const panel = $('#debug');

  const render = () => {
    if (panel.hidden) return;
    const lastTransitions = machines.flow.history
      .slice(-6)
      .map(entry => `${entry.from} —${entry.event}→ ${entry.to}`)
      .join('\n');
    panel.querySelector('pre').textContent =
      JSON.stringify(snapshot(), null, 1) + '\n\nlast transitions:\n' + lastTransitions;
  };

  // A button per step to jump straight to it
  const jumpBox = panel.querySelector('.jump');
  jumpBox.innerHTML = STEPS.map(step => `<button data-to="${step}">${step}</button>`).join('');
  jumpBox.addEventListener('click', event => {
    const to = event.target.dataset.to;
    if (to) machines.flow.send('GOTO', { to });
  });

  panel.querySelector('[data-act="mouse"]').addEventListener('click', () => machines.input.send('MOUSE'));
  panel.querySelector('[data-act="lose"]').addEventListener('click', () => {
    if (machines.camera.is('on')) machines.camera.send('LOST', { reason: 'simulated' });
  });

  // D toggles the panel (but not while typing in a text field)
  addEventListener('keydown', event => {
    const isTyping = event.target.closest('input, textarea');
    if (event.key.toLowerCase() === 'd' && !isTyping) {
      panel.hidden = !panel.hidden;
      render();
    }
  });
  if (new URLSearchParams(location.search).has('debug')) panel.hidden = false;

  onAnyChange(render);
  setInterval(render, 500);
  render();
}


// ---------- Body attributes ----------
// <body data-flow="chop" data-input="mouse" data-camera="idle" …>
// so CSS can react, e.g. body[data-input="mouse"] .mouse-only { display: block }
export function initBodyState() {
  const sync = () => {
    for (const [name, machine] of Object.entries(machines)) {
      document.body.dataset[name] = machine.state;
    }
  };
  onAnyChange(sync);
  sync();
}

export { story };
