// ============================================================================
// Step: teach — "Show me how you hold your hands"
// ============================================================================
// The visitor records an open hand, a fist and a pinch, then trains the network.
// The state lives in machines.classifier:
//   untrained → collecting ⇄ recording → training → ready
// (Skipped in mouse mode: state.js sends setup → chop directly.)
//
// Findings used here (E5):
//   2.5 s of recording gives ~50–150 samples per shape; fewer than 10 means the
//   hand wasn't in view → ask to record again
//   40 epochs train in ~1–4 s; the network recognised new frames 100 / 100 / 99%
//   "skip" = the distance rule (worked 5 of 7 rounds), so nobody gets stuck here
// The camera preview is big during this step (css: body[data-flow="teach"] #pip).
// ============================================================================

import { story } from '../story.js';
import { machines, values, enoughSamples, MIN_SAMPLES } from '../state.js';
import { classifier, LABELS } from '../ml/classifier.js';
import { hand, YOU } from '../scene/drawings.js';

const EPOCHS = 40;   // must match the default in classifier.train(), for the % below

export default {
  id: 'teach',
  detector: 'hand',

  enter(ctx) {
    const text = story.teach;
    ctx.$('h2').textContent = text.title;
    ctx.$('.lead').textContent = text.lead;
    const message = ctx.$('.message');
    message.textContent = '';
    const trainButton = ctx.$('[data-act="train"]');
    const skipButton = ctx.$('[data-act="skip"]');
    trainButton.textContent = text.train;
    skipButton.textContent = text.skip;
    machines.classifier.send('COLLECT');

    // One card per shape: a drawing of the shape, its name, and a bar that fills up to MIN_SAMPLES
    const cards = ctx.$('.shapes');
    cards.innerHTML = LABELS.map(label => `
      <button class="shape-card" data-label="${label}">
        <svg viewBox="-80 -110 160 170" aria-hidden="true">${hand(label, { ...YOU, withSleeve: false })}</svg>
        ${text.shapes[label]}
        <span class="bar"><i data-bar="${label}"></i></span>
      </button>`).join('');

    // Update the bars and enable/disable the buttons
    const render = () => {
      const counts = values.get().samples;
      LABELS.forEach(label => {
        const fraction = Math.min(1, counts[label] / MIN_SAMPLES);
        ctx.$(`[data-bar="${label}"]`).style.width = `${fraction * 100}%`;
        ctx.$(`[data-label="${label}"]`).classList.toggle('full', fraction >= 1);
      });
      const busy = machines.classifier.is('recording', 'training');
      cards.querySelectorAll('button').forEach(button => { button.disabled = busy && !button.classList.contains('recording'); });
      trainButton.disabled = busy || !enoughSamples();
    };
    ctx.cleanup(values.subscribe(render));                  // subscribe() returns its own "unsubscribe"
    ctx.cleanup(machines.classifier.subscribe(render));
    render();

    // Click a shape: count down 3-2-1, then record it for 2.5 s
    ctx.listen(cards, 'click', async event => {
      const card = event.target.closest('button');
      const label = card?.dataset.label;
      if (!label || !machines.classifier.is('collecting')) return;

      for (const n of [3, 2, 1]) {
        message.textContent = `${text.shapes[label]} in ${n}…`;
        await ctx.wait(700);
      }
      message.textContent = 'Recording… move your hand a little.';
      card.classList.add('recording');

      const before = values.get().samples[label];
      await classifier.record(label);
      const recorded = values.get().samples[label] - before;
      card.classList.remove('recording');
      render();

      // Fewer than 10 frames in 2.5 s: the hand was probably not seen well
      if (recorded < 10) message.textContent = 'I couldn\'t see your hand well. Try again, a bit closer to the camera.';
      else if (enoughSamples()) message.textContent = 'Got all three. Now teach me.';
      else message.textContent = `Got it. Now the next shape.`;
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
        message.textContent = 'I know your hands now.';
        ctx.later(() => ctx.next(), 900);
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
