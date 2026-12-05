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
//
// The drawing: her hand (in colour) and yours (only an outline, still empty)
// on both sides of one pot.
// ============================================================================

import { story } from '../story.js';
import { hand, pot, steam, YOU } from '../scene/drawings.js';

export default {
  id: 'intro',
  detector: null,

  enter(ctx) {
    const text = story.intro;
    ctx.$('h1').textContent = text.title;
    ctx.$('.sub').textContent = text.sub;
    ctx.$('.lead').textContent = text.lead;
    ctx.$('.note').textContent = text.note;

    const art = ctx.$('.intro-art');
    art.innerHTML = `
      <g class="sketch">${pot(320, 96, 110, 20, 'curry', '#c98a3c')}</g>
      ${steam(320, 0, 'intro-steam')}
      <g class="her"><g transform="translate(150 120) rotate(62) scale(.78)">${hand('open')}</g></g>
      <g class="yours"><g transform="translate(490 120) scale(-1 1) rotate(62) scale(.78)">${hand('open', YOU)}</g></g>`;

    const beginButton = ctx.$('button');
    beginButton.textContent = text.button;
    ctx.listen(beginButton, 'click', () => ctx.next());

    // SplitText: the title appears letter by letter.
    // (Calmer when the visitor prefers reduced motion: no sliding, all letters at once.)
    const split = SplitText.create(ctx.$('h1'), { type: 'words,chars', mask: 'chars' });   // words too, so a line never breaks inside a word
    ctx.cleanup(() => split.revert());   // put the plain title back when the step ends
    gsap.from(split.chars, {
      yPercent: ctx.reducedMotion ? 0 : 100,
      opacity: 0,
      stagger: ctx.reducedMotion ? 0 : 0.035,
      duration: 0.8,
      ease: 'power3.out',
      delay: 0.3
    });
    gsap.from([ctx.$('.sub'), ctx.$('.lead'), beginButton, ctx.$('.note')], { opacity: 0, y: 12, stagger: 0.15, delay: 0.9 });

    // The hands reach in from both sides, the steam rises (DrawSVG)
    gsap.from(art.querySelector('.her'), { x: -40, opacity: 0, duration: 1.2, delay: 0.2, ease: 'power2.out' });
    gsap.from(art.querySelector('.yours'), { x: 40, opacity: 0, duration: 1.2, delay: 0.5, ease: 'power2.out' });
    const steamPaths = art.querySelectorAll('.intro-steam path');
    const steamLoop = gsap.timeline({ repeat: -1, delay: 1 });
    steamLoop.fromTo(steamPaths, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 1.4, stagger: 0.3, ease: 'sine.inOut' })
             .to(steamPaths, { drawSVG: '100% 100%', duration: 1.2, stagger: 0.3, ease: 'sine.in' });
    ctx.cleanup(() => steamLoop.kill());
  }
};
