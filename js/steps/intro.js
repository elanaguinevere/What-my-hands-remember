// ============================================================================
// Step: intro — the title screen
// ============================================================================
// Every step module looks like this (see main.js for what's inside `ctx`):
//
//   export default {
//     id: 'intro',          // same name as in STEPS and data-step="…" in index.html
//     detector: null,       // which model runs during this step: 'hand' | 'face' | null
//     enter(ctx) { … },     // called when the step starts
//     exit(ctx) { … }       // optional, called when it ends
//   };
// ============================================================================

import { story } from '../story.js';

export default {
  id: 'intro',
  detector: null,

  enter(ctx) {
    const text = story.intro;
    ctx.$('h1').textContent = text.title;
    ctx.$('.sub').textContent = text.sub;
    ctx.$('.lead').textContent = text.lead;

    const beginButton = ctx.$('button');
    beginButton.textContent = text.button;
    ctx.listen(beginButton, 'click', () => ctx.next());

    // SplitText: the title appears letter by letter.
    // (Calmer when the visitor prefers reduced motion: no sliding, all letters at once.)
    const split = SplitText.create(ctx.$('h1'), { type: 'chars', mask: 'chars' });
    ctx.cleanup(() => split.revert());   // put the plain title back when the step ends
    gsap.from(split.chars, {
      yPercent: ctx.reducedMotion ? 0 : 100,
      opacity: 0,
      stagger: ctx.reducedMotion ? 0 : 0.035,
      duration: 0.8,
      ease: 'power3.out',
      delay: 0.3
    });
    gsap.from([ctx.$('.sub'), ctx.$('.lead'), beginButton], { opacity: 0, y: 12, stagger: 0.15, delay: 0.9 });
  }
};
