// ============================================================================
// Step 6: on your own — scroll
// ============================================================================
// The page becomes scrollable. ScrollTrigger links one timeline to the scroll
// position ("scrub"): her kitchen fades into mine at night, the recipe card
// wipes blank (DrawSVG), and the lines appear one by one.
// Scrolling to the end → finale.
// ============================================================================

import { story } from '../story.js';

export default {
  id: 'alone',
  detector: null,
  scroll: true,   // main.js adds body.scrolling, which unlocks page scrolling for this step

  enter(ctx) {
    ctx.$('.lines').innerHTML = story.alone.lines.map(line => `<p>${line}</p>`).join('');
    ctx.hint(story.alone.hint);
    window.scrollTo(0, 0);

    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: ctx.el,
        start: 'top top',          // when the top of the section reaches the top of the screen…
        end: 'bottom bottom',      // …until its bottom reaches the bottom of the screen
        scrub: 1,                  // the timeline follows the scrollbar (with 1 s of catch-up)
        onUpdate: self => ctx.progress(self.progress),
        onLeave: () => ctx.next()  // scrolled past the end
      }
    });

    // Position parameter '<.3' = start 0.3 s after the START of the previous tween
    timeline
      .to(ctx.$('.her-kitchen'), { opacity: 0, duration: 1 })
      .to(ctx.$('.lamp'), { opacity: 1, duration: 1 }, '<.3')
      .fromTo(ctx.$$('.recipe path'),
        { drawSVG: '100%' },           // lines fully drawn…
        { drawSVG: '100% 100%', stagger: 0.15, duration: 0.5 },   // …shrink to nothing at their end
        '<.3');

    // Each line fades in at its own moment (0.6, 1.1, 1.6 …)
    ctx.$$('.lines p').forEach((line, i) => {
      timeline.fromTo(line, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 }, 0.6 + i * 0.5);
    });

    ctx.cleanup(() => {
      timeline.scrollTrigger?.kill();
      timeline.kill();
    });
  }
};
