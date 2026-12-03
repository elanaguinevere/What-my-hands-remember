// ============================================================================
// Step: teach — "Show me how you hold your hands"
// ============================================================================
// The visitor records an open hand, a fist and a pinch, then trains the network.
// The state lives in machines.classifier:
//   untrained → collecting ⇄ recording → training → ready
// (Skipped in mouse mode: state.js sends setup → chop directly.)
// ============================================================================

import { story } from '../story.js';
import { machines, values, enoughSamples, MIN_SAMPLES } from '../state.js';
import { classifier, LABELS } from '../ml/classifier.js';

const EPOCHS = 40;   // must match the default in classifier.train(), for the % below

export default {
  id: 'teach',
  detector: 'hand',

  enter(ctx) {
    const text = story.teach;
    ctx.$('h2').textContent = text.title;
    ctx.$('.lead').textContent = text.lead;
    const message = ctx.$('.message');
    const trainButton = ctx.$('[data-act="train"]');
    const skipButton = ctx.$('[data-act="skip"]');
    trainButton.textContent = text.train;
    skipButton.textContent = text.skip;
    machines.classifier.send('COLLECT');

    // One button per shape, each with a counter: "Fist 12/15"
    const shapeButtons = ctx.$('.shapes');
    shapeButtons.innerHTML = LABELS
      .map(label => `<button class="secondary" data-label="${label}">${text.shapes[label]} <b data-count="${label}">0</b></button>`)
      .join('');

    // Update the counters and enable/disable the buttons
    const render = () => {
      const counts = values.get().samples;
      LABELS.forEach(label => {
        ctx.$(`[data-count="${label}"]`).textContent = `${counts[label]}/${MIN_SAMPLES}`;
      });
      const busy = machines.classifier.is('recording', 'training');
      shapeButtons.querySelectorAll('button').forEach(button => { button.disabled = busy; });
      trainButton.disabled = busy || !enoughSamples();
    };
    ctx.cleanup(values.subscribe(render));                  // subscribe() returns its own "unsubscribe"
    ctx.cleanup(machines.classifier.subscribe(render));
    render();

    // Click a shape: count down 3-2-1, then record it for 2.5 s
    ctx.listen(shapeButtons, 'click', async event => {
      const label = event.target.closest('button')?.dataset.label;
      if (!label || !machines.classifier.is('collecting')) return;

      for (const n of [3, 2, 1]) {
        message.textContent = `${text.shapes[label]} in ${n}…`;
        await ctx.wait(700);
      }
      message.textContent = 'Recording…';

      const before = values.get().samples[label];
      await classifier.record(label);
      const recorded = values.get().samples[label] - before;

      // Fewer than 10 frames in 2.5 s: the hand was probably not seen well
      message.textContent = recorded < 10
        ? 'I couldn\'t see your hand well. Try again, a bit closer to the camera.'
        : `Got it (${recorded}).`;
    });

    ctx.listen(trainButton, 'click', async () => {
      message.textContent = text.training;
      try {
        await classifier.train({
          onEpoch: epoch => {
            const percent = Math.round((epoch + 1) / EPOCHS * 100);
            message.textContent = `${text.training} ${percent}%`;
          }
        });
        ctx.next();
      } catch (err) {
        console.error(err);
        message.textContent = 'That didn\'t work. Record the shapes again, or skip.';
      }
    });

    // Skip: no network, the distance rules decide the hand shape instead
    ctx.listen(skipButton, 'click', () => {
      classifier.useRules = true;
      ctx.next();
    });
  }
};
