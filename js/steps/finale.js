// ============================================================================
// Step: finale — the closing line and "Begin again"
// ============================================================================
// The drawing: two hands resting on the counter, hers and mine, now the same colour.

import { story } from '../story.js';
import { machines } from '../state.js';
import { classifier } from '../ml/classifier.js';
import { hand } from '../scene/drawings.js';

export default {
  id: 'finale',
  detector: null,

  enter(ctx) {
    const art = ctx.$('.finale-art');
    art.innerHTML = `
      <g class="left"><g transform="translate(130 200) rotate(20) scale(.9)">${hand('open')}</g></g>
      <g class="right"><g transform="translate(270 200) scale(-1 1) rotate(20) scale(.9)">${hand('open')}</g></g>
      <rect x="0" y="196" width="400" height="24" fill="#2a2638"/>
      <path d="M10,196 H390" stroke="#f3ece0" stroke-opacity=".25" stroke-width="2" stroke-linecap="round"/>`;
    gsap.from(art.querySelector('.left'), { x: -30, opacity: 0, duration: 1.4, ease: 'power2.out' });
    gsap.from(art.querySelector('.right'), { x: 30, opacity: 0, duration: 1.4, delay: 0.3, ease: 'power2.out' });

    // SplitText: the closing line rises word by word
    const line = ctx.$('.finale-line');
    line.textContent = story.finale.line;
    const split = SplitText.create(line, { type: 'words', mask: 'words' });
    ctx.cleanup(() => split.revert());
    gsap.from(split.words, { yPercent: 100, stagger: 0.14, duration: 0.9, ease: 'power2.out', delay: 0.6 });

    const againButton = ctx.$('button');
    againButton.textContent = story.finale.again;
    gsap.from(againButton, { opacity: 0, duration: 0.8, delay: 2 });
    ctx.listen(againButton, 'click', () => {
      // A new visitor teaches it new hands. The camera choice is kept.
      classifier.reset();
      window.scrollTo(0, 0);
      machines.flow.send('RESTART');
    });
  }
};
