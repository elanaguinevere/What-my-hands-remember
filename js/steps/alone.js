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
//   you at the stove: headphones on, long dark brown hair, bordeaux sweater,
//   stirring the pot and bobbing to the music (a small loop, not scroll-linked)
//   you put the spoon down and drop a pinch of salt into the pot      MotionPath
// Scrolling past the end → finale. Reduced motion: the same, without the salt flight.
// ============================================================================

import { story } from '../story.js';
import { pot, hand, COLOURS, YOU } from '../scene/drawings.js';

const HAIR = '#4a2c1f';   // dark brown

// You, cooking on your own: from the waist up, behind the counter, next to the pot
function youAtTheStove(ink) {
  const { skin, sleeveColour: sweater } = YOU;
  return `
    <g class="you-cooking">
      <path d="M770,385 Q772,272 850,260 Q928,272 930,385 Z" fill="${sweater}" stroke="${ink}" stroke-width="3"/>
      <g class="you-head">
        <!-- long hair at the back, falling over the shoulders -->
        <path d="M850,150 C804,150 794,190 796,232 C798,276 788,312 794,342 Q810,352 824,338 L828,252 L872,252 L876,338 Q890,352 906,342 C912,312 902,276 904,232 C906,190 896,150 850,150 Z" fill="${HAIR}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="838" y="226" width="24" height="36" fill="${skin}" stroke="${ink}" stroke-width="3"/>
        <ellipse cx="850" cy="200" rx="34" ry="42" fill="${skin}" stroke="${ink}" stroke-width="3"/>
        <path d="M816,198 Q814,154 850,152 Q886,154 884,198 Q872,174 846,172 Q826,174 816,198 Z" fill="${HAIR}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
        <!-- eyes closed, humming along -->
        <path d="M830,206 q6,5 12,0 M858,206 q6,5 12,0 M842,224 q8,6 16,0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>
        <circle cx="826" cy="218" r="6" fill="#e07a5f" opacity=".4"/><circle cx="874" cy="218" r="6" fill="#e07a5f" opacity=".4"/>
        <!-- headphones -->
        <path d="M806,204 C802,134 898,134 894,204" stroke="${ink}" stroke-width="8" fill="none" stroke-linecap="round"/>
        <rect x="796" y="188" width="18" height="34" rx="8" fill="#d9d4cc" stroke="${ink}" stroke-width="3"/>
        <rect x="886" y="188" width="18" height="34" rx="8" fill="#d9d4cc" stroke="${ink}" stroke-width="3"/>
      </g>
      <g class="music-notes" fill="#f3ece0" font-size="26" font-family="serif">
        <text x="920" y="170">♪</text><text x="770" y="150">♫</text>
      </g>
    </g>`;
}

// Your arm reaching into the pot with a wooden spoon (drawn in front of the pot)
function yourStirringArm(ink) {
  const { skin, sleeveColour: sweater } = YOU;
  return `
    <g class="you-arm">
      <path d="M800,290 Q776,318 752,300" stroke="${ink}" stroke-width="32" fill="none" stroke-linecap="round"/>
      <path d="M800,290 Q776,318 752,300" stroke="${sweater}" stroke-width="25" fill="none" stroke-linecap="round"/>
      <line x1="758" y1="282" x2="700" y2="318" stroke="${ink}" stroke-width="11" stroke-linecap="round"/>
      <line x1="758" y1="282" x2="700" y2="318" stroke="${COLOURS.wood}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="748" cy="294" r="13" fill="${skin}" stroke="${ink}" stroke-width="3"/>
    </g>
    <!-- the same arm, reaching over the pot with a pinch of salt (shown only for the salt) -->
    <g class="you-salt-arm" opacity="0">
      <path d="M800,292 Q800,228 746,222" stroke="${ink}" stroke-width="32" fill="none" stroke-linecap="round"/>
      <path d="M800,292 Q800,228 746,222" stroke="${sweater}" stroke-width="25" fill="none" stroke-linecap="round"/>
      <g transform="translate(740 236) scale(.4)">${hand('pinch', { ...YOU, withSleeve: false })}</g>
    </g>`;
}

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
    ${youAtTheStove(ink)}
    <!-- the counter + the pot -->
    <rect x="0" y="380" width="960" height="160" fill="#3a3346"/>
    <path d="M0,380 H960" stroke="#0f0d14" stroke-width="5"/>
    <g class="sketch">${pot(640, 318, 130, 24, 'curry', '#9c4a1c')}</g>
    ${yourStirringArm(ink)}
    <g class="alone-steam" fill="none" stroke="#f3ece0" stroke-width="6" stroke-linecap="round" opacity=".8">
      <path d="M590,300 C570,270 610,250 590,220"/><path d="M640,292 C620,262 660,242 640,205"/><path d="M690,300 C670,270 710,250 690,220"/>
    </g>
    <path class="salt-path" d="M732,260 C726,280 712,298 700,316" fill="none"/>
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

    // A pinch of salt, from your own fingers, along the path into the pot (MotionPath)
    if (!ctx.reducedMotion) {
      timeline
        .to(q('.you-arm'), { opacity: 0, duration: 0.2 }, '>')
        .to(q('.you-salt-arm'), { opacity: 1, duration: 0.3 }, '<')
        .set(q('.salt'), { opacity: 1 })
        .to(q('.salt'), { motionPath: { path: q('.salt-path'), align: q('.salt-path'), alignOrigin: [0.5, 0.5] }, duration: 0.8, ease: 'power1.in' })
        .to(q('.salt'), { opacity: 0, duration: 0.1 })
        .to(q('.you-salt-arm'), { opacity: 0, duration: 0.3 }, '>.2')
        .to(q('.you-arm'), { opacity: 1, duration: 0.3 }, '<');
    }

    // Each line fades in at its own moment (0.6, 1.2, 1.8 …)
    ctx.$$('.lines p').forEach((line, i) => {
      timeline.fromTo(line, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4 }, 0.6 + i * 0.6);
    });

    // You hum along to your music: the head sways a little (pivot = bottom of the neck, so it stays on the body), the notes float, the spoon goes round
    const music = gsap.timeline({ repeat: -1 })
      .to(q('.you-head'), { rotation: 1.5, svgOrigin: '850 262', duration: 0.7, yoyo: true, repeat: 1, ease: 'sine.inOut' })
      .to(q('.you-head'), { rotation: -1.2, svgOrigin: '850 262', duration: 0.7, yoyo: true, repeat: 1, ease: 'sine.inOut' });
    const notes = gsap.fromTo(qa('.music-notes text'), { y: 0, opacity: 0 }, { y: -30, opacity: 1, duration: 1.6, stagger: 0.8, repeat: -1, ease: 'sine.out' });
    const stir = gsap.to(q('.you-arm'), { x: -10, y: 4, duration: 1, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    if (ctx.reducedMotion) [music, notes, stir].forEach(tween => tween.pause(0));

    ctx.cleanup(() => {
      [music, notes, stir].forEach(tween => tween.kill());
      timeline.scrollTrigger?.kill();
      timeline.kill();
    });
  }
};
