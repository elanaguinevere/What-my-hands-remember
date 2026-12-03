// ============================================================================
// Step 6: on your own — scroll
// ============================================================================
// E7 decided: only this scene is scroll-driven; the recipe steps are gesture-driven.
// The page becomes scrollable and one GSAP timeline is linked to the scroll
// position ("scrub"). While you scroll:
//   her kitchen (day) fades into mine (night)       opacity
//   the lamp warms                                  opacity + glow
//   the recipe card on the wall wipes blank         DrawSVG
//   steam rises from the pot                        DrawSVG
//   the lines appear one by one
//   a hand — now in HER colours — drops a pinch of salt into the pot   MotionPath
// Scrolling past the end → finale. Reduced motion: the same, without the salt flight.
// ============================================================================

import { story } from '../story.js';
import { pot, hand, COLOURS } from '../scene/drawings.js';

function buildKitchen(svg) {
  const { ink } = COLOURS;
  svg.innerHTML = `
    <!-- my kitchen, at night -->
    <rect width="960" height="540" fill="#2a2638"/>
    <g class="sketch">
      <rect x="70" y="60" width="210" height="180" rx="6" fill="#1b2340" stroke="#0f0d14" stroke-width="6"/>
      <path d="M175,60 v180 M70,150 h210" stroke="#0f0d14" stroke-width="5"/>
      <rect x="340" y="110" width="160" height="200" rx="6" fill="#fbf6ec" stroke="${ink}" stroke-width="3" transform="rotate(-3 420 210)"/>
    </g>
    <circle cx="232" cy="100" r="18" fill="#f3ece0"/>
    <g fill="#f3ece0">${[[100, 90], [130, 200], [250, 200], [210, 120], [110, 130]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2"/>`).join('')}</g>
    <g class="recipe" stroke="${ink}" stroke-width="5" stroke-linecap="round" transform="rotate(-3 420 210)">
      <path d="M365,150 H475"/><path d="M365,185 H455"/><path d="M365,220 H470"/><path d="M365,255 H430"/><path d="M365,285 H460"/>
    </g>
    <circle cx="420" cy="116" r="6" fill="#c4623a" stroke="${ink}" stroke-width="2"/>
    <!-- the lamp -->
    <path d="M640,0 V110" stroke="#0f0d14" stroke-width="4"/>
    <polygon class="lamp-light" points="600,150 680,150 820,380 460,380" fill="#ffd27a" opacity="0"/>
    <path d="M598,150 L612,108 L668,108 L682,150 Z" fill="#c4623a" stroke="#0f0d14" stroke-width="3"/>
    <ellipse class="lamp-bulb" cx="640" cy="152" rx="18" ry="6" fill="#ffd27a" opacity=".3"/>
    <!-- the counter + the pot -->
    <rect x="0" y="380" width="960" height="160" fill="#3a3346"/>
    <path d="M0,380 H960" stroke="#0f0d14" stroke-width="5"/>
    <g class="sketch">${pot(640, 318, 130, 24, 'curry', '#9c4a1c')}</g>
    <g class="alone-steam" fill="none" stroke="#f3ece0" stroke-width="6" stroke-linecap="round" opacity=".8">
      <path d="M590,300 C570,270 610,250 590,220"/><path d="M640,292 C620,262 660,242 640,205"/><path d="M690,300 C670,270 710,250 690,220"/>
    </g>
    <path class="salt-path" d="M820,180 C780,150 720,170 650,312" fill="none"/>
    <g class="salt-hand" opacity="0"><g transform="translate(820 150) scale(.8)">${hand('pinch')}</g></g>
    <circle class="salt" cx="0" cy="0" r="5" fill="#fbf6ec" opacity="0"/>
    <!-- her kitchen, in the day (fades away) -->
    <g class="her-kitchen">
      <rect width="960" height="540" fill="#f0c98a"/>
      <rect x="70" y="60" width="210" height="180" rx="6" fill="#bfe0ee" stroke="#8a6a3c" stroke-width="6"/>
      <circle cx="140" cy="110" r="26" fill="#ffe28a"/>
      <path d="M175,60 v180 M70,150 h210" stroke="#8a6a3c" stroke-width="5"/>
      <rect x="0" y="380" width="960" height="160" fill="#c99f6c"/>
      ${pot(640, 318, 130, 24, 'her-curry', '#c98a3c')}
      <g transform="translate(560 240) rotate(40) scale(.8)">${hand('open')}</g>
      <g transform="translate(730 250) rotate(-40) scale(.8) scale(-1 1)">${hand('open')}</g>
    </g>`;
}

export default {
  id: 'alone',
  detector: null,
  scroll: true,   // main.js adds body.scrolling, which unlocks page scrolling for this step

  enter(ctx) {
    ctx.$('.lines').innerHTML = story.alone.lines.map(line => `<p>${line}</p>`).join('');
    ctx.hint(story.alone.hint);
    window.scrollTo(0, 0);

    const svg = ctx.$('.kitchen');
    buildKitchen(svg);
    const q = selector => svg.querySelector(selector);
    const qa = selector => svg.querySelectorAll(selector);
    gsap.set(qa('.alone-steam path'), { drawSVG: '0%' });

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
      .to(q('.her-kitchen'), { opacity: 0, duration: 1.2 })
      .to(q('.lamp-light'), { opacity: 0.22, duration: 1 }, '<.4')
      .to(q('.lamp-bulb'), { opacity: 1, duration: 1 }, '<')
      .fromTo(qa('.recipe path'),
        { drawSVG: '100%' },                                       // lines fully written…
        { drawSVG: '100% 100%', stagger: 0.15, duration: 0.5 },    // …shrink to nothing: no recipe card
        '<.4')
      .to(qa('.alone-steam path'), { drawSVG: '100%', stagger: 0.2, duration: 0.8, ease: 'sine.out' }, '<.2');

    // A pinch of salt, from a hand in her colours, along the path into the pot (MotionPath)
    if (!ctx.reducedMotion) {
      timeline
        .to(q('.salt-hand'), { opacity: 1, duration: 0.3 }, '>')
        .set(q('.salt'), { opacity: 1 })
        .to(q('.salt'), { motionPath: { path: q('.salt-path'), align: q('.salt-path'), alignOrigin: [0.5, 0.5] }, duration: 0.8, ease: 'power1.in' })
        .to(q('.salt'), { opacity: 0, duration: 0.1 })
        .to(q('.salt-hand'), { opacity: 0, duration: 0.4 }, '>.2');
    }

    // Each line fades in at its own moment (0.6, 1.2, 1.8 …)
    ctx.$$('.lines p').forEach((line, i) => {
      timeline.fromTo(line, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 }, 0.6 + i * 0.6);
    });

    ctx.cleanup(() => {
      timeline.scrollTrigger?.kill();
      timeline.kill();
    });
  }
};
