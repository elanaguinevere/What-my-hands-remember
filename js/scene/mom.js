// ============================================================================
// mom.js — mom's side of the counter: she shows the movement, you copy it
// ============================================================================
//
//   const mom = showMom(ctx.$('.mom-art'), 'chop');
//   ctx.cleanup(mom.stop);          // stop her animation when the step ends
//   mom.react('laugh');             // the taste step: change her face
//
// If story[step].momVideo has a path (the filmed video of her hands), that
// video is shown instead of the drawing. If the video can't load, the drawing
// comes back, so a missing file never breaks the step.
//
// Every demonstration is a looping GSAP animation of the drawings in
// drawings.js, at the speed she asks for: about 1.4 chops per second,
// 3 seconds per grinding circle, 4 seconds per stirring circle (slow!).
// ============================================================================

import { story } from '../story.js';
import { hand, knife, knifeGrip, pestle, spoon, pot, mortar, board, COLOURS } from './drawings.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function showMom(container, kind, options = {}) {
  const videoPath = story[kind]?.momVideo;
  const animations = [];   // everything to kill on stop()

  container.innerHTML = '';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 300');
  svg.setAttribute('class', 'mom-svg');
  svg.setAttribute('aria-hidden', 'true');
  container.appendChild(svg);

  const api = {
    react: () => {},
    setCount: () => {},
    stop() {
      animations.forEach(a => a.kill());
      animations.length = 0;
    }
  };

  // ---------- The filmed video (when there is one) ----------
  if (videoPath) {
    const video = document.createElement('video');
    Object.assign(video, { src: videoPath, muted: true, loop: true, playsInline: true, autoplay: true });
    video.className = 'mom-video';
    video.addEventListener('error', () => { video.remove(); svg.style.display = ''; });
    video.addEventListener('loadeddata', () => { svg.style.display = 'none'; });
    container.appendChild(video);
  }

  const builders = { chop: chopDemo, grind: grindDemo, spices: spicesDemo, stir: stirDemo, taste: tasteFace };
  builders[kind]?.(svg, animations, api, options);
  return api;
}


// ---------- Chop: her hand on the knife handle, up and down ----------
function chopDemo(svg, animations) {
  svg.innerHTML = `
    ${board(40, 230, 320)}
    <g class="mom-onion">
      <path d="M150,230 L150,170 C130,168 104,188 104,210 C104,224 116,230 130,230 Z" fill="#f4ead6" stroke="${COLOURS.ink}" stroke-width="2.5"/>
      ${[0, 1, 2].map(i => `<path d="M${226 + i * 16},230 l0,-34 q8,-4 16,2 l0,32 Z" fill="#f4ead6" stroke="${COLOURS.ink}" stroke-width="2" transform="rotate(${14 + i * 6} ${226 + i * 16} 230)"/>`).join('')}
      <path d="M150,230 L150,166 Q175,160 200,170 L200,230 Z" fill="#f4ead6" stroke="${COLOURS.ink}" stroke-width="2.5"/>
    </g>
    <g transform="translate(210 230)"><g class="mom-knife">
      ${knife()}
      <g transform="translate(36 -18)">${knifeGrip()}</g>
    </g></g>`;
  const blade = svg.querySelector('.mom-knife');
  // Up slowly, down quick: about 1.4 chops per second (the speed she asks for)
  const tl = gsap.timeline({ repeat: -1 });
  tl.to(blade, { y: -46, duration: 0.42, ease: 'power1.out' })
    .to(blade, { y: 0, duration: 0.16, ease: 'power3.in' })
    .to(blade, { y: -3, duration: 0.06, yoyo: true, repeat: 1 });   // a tiny bounce on the board
  animations.push(tl);
}


// ---------- Grind: her fist on the pestle, round and round ----------
function grindDemo(svg, animations) {
  svg.innerHTML = `
    <g transform="translate(200 150) scale(.62) translate(-200 0)">${mortar(200, 40)}</g>
    <g class="mom-seeds">${Array.from({ length: 9 }, (_, i) => `<ellipse cx="${170 + (i % 5) * 15}" cy="${168 + Math.floor(i / 5) * 6}" rx="6" ry="4" fill="#6b3f1f"/>`).join('')}</g>
    <g class="mom-pestle">
      <g transform="translate(0 0)">${pestle()}</g>
      <g transform="translate(0 -122) rotate(180) scale(.62)">${hand('fist')}</g>
    </g>`;
  const pestleEl = svg.querySelector('.mom-pestle');
  const state = { angle: 0 };
  // One circle every 3 seconds, along a flat ellipse (we look at the mortar from the side)
  const tween = gsap.to(state, {
    angle: Math.PI * 2, duration: 3, ease: 'none', repeat: -1,
    onUpdate: () => {
      const x = 200 + Math.cos(state.angle) * 38;
      const y = 172 + Math.sin(state.angle) * 9;
      gsap.set(pestleEl, { x, y, rotation: Math.cos(state.angle) * 14, transformOrigin: '0px 0px' });
    }
  });
  animations.push(tween);
}


// ---------- Spices: she shows how many with her fingers, then pinches that many times ----------
function spicesDemo(svg, animations, api, { count = 3 } = {}) {
  svg.innerHTML = `
    <g transform="translate(200 175) scale(.56) translate(-320 -40)">${pot(320, 40, 170, 30, 'mom-curry', '#e8c27a')}</g>
    <g class="mom-grains"></g>
    <g transform="translate(120 120) scale(.8)"><g class="mom-count"></g></g>
    <g transform="translate(220 90) scale(.8)"><g class="mom-pinch" opacity="0">${hand('pinch')}</g></g>
    <text class="mom-number" x="190" y="92" text-anchor="middle"></text>`;
  const countEl = svg.querySelector('.mom-count');
  const pinchEl = svg.querySelector('.mom-pinch');
  const grains = svg.querySelector('.mom-grains');
  const numberEl = svg.querySelector('.mom-number');

  // A few grains fall from her fingers into the pot
  const sprinkle = () => {
    for (let i = 0; i < 7; i++) {
      const grain = document.createElementNS(SVG_NS, 'circle');
      grain.setAttribute('r', 2 + Math.random() * 1.5);
      grain.setAttribute('cx', 203);
      grain.setAttribute('cy', 136);
      grain.setAttribute('fill', ['#c4623a', '#d9a03a', '#8a3b1a'][i % 3]);
      grains.appendChild(grain);
      gsap.to(grain, { attr: { cy: 176, cx: 203 + (Math.random() - 0.5) * 30 }, duration: 0.5, ease: 'power2.in', onComplete: () => grain.remove() });
    }
  };

  const build = (n) => {
    api.stop();
    countEl.innerHTML = hand(n);
    numberEl.textContent = n;
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.6 });
    tl.set(pinchEl, { opacity: 0 }).set([countEl, numberEl], { opacity: 1 })
      .from(countEl, { y: 20, duration: 0.4, ease: 'back.out(2)' })
      .to({}, { duration: 1.4 })                                   // hold the number up
      .to([countEl, numberEl], { opacity: 0, duration: 0.25 })
      .to(pinchEl, { opacity: 1, duration: 0.25 });
    for (let i = 0; i < n; i++) {
      tl.to(pinchEl, { y: 12, duration: 0.18, ease: 'power2.in' })
        .add(sprinkle)
        .to(pinchEl, { y: 0, duration: 0.35, ease: 'power1.out' })
        .to({}, { duration: 0.35 });
    }
    animations.push(tl);
  };
  api.setCount = build;
  build(count);
}


// ---------- Stir: her open hand circles slowly above the pot, the spoon follows ----------
function stirDemo(svg, animations) {
  svg.innerHTML = `
    <g transform="translate(200 160) scale(.58) translate(-320 -40)">${pot(320, 40, 190, 34, 'mom-curry', '#c98a3c')}</g>
    <g class="mom-spoon"><g transform="scale(.8)">${spoon()}<g transform="translate(0 -150) rotate(180) scale(.62)">${hand('open')}</g></g></g>`;
  const spoonEl = svg.querySelector('.mom-spoon');
  const state = { angle: 0 };
  // Slow: one circle every 4 seconds
  const tween = gsap.to(state, {
    angle: Math.PI * 2, duration: 4, ease: 'none', repeat: -1,
    onUpdate: () => {
      const cos = Math.cos(state.angle);
      const sin = Math.sin(state.angle);
      gsap.set(spoonEl, { x: 200 + cos * 60, y: 172 + sin * 10, rotation: cos * 10, transformOrigin: '0px 0px' });
    }
  });
  animations.push(tween);
}


// ---------- Taste: her face (glasses, hair to her shoulders), watching you. react('smile' | 'laugh' | 'watch') ----------
function tasteFace(svg, animations, api) {
  const { ink, skin, sleeve } = COLOURS;
  svg.innerHTML = `
    <path d="M90,300 Q100,230 200,226 Q300,230 310,300 Z" fill="${sleeve}" stroke="${ink}" stroke-width="3"/>
    <g class="mom-head">
      <!-- her hair at the back: down to her shoulders, with a soft wavy end -->
      <path class="hair-back" d="M200,40 C130,40 112,90 116,150 C119,190 110,215 104,236 Q128,248 150,238 Q172,246 200,238 Q228,246 250,238 Q272,248 296,236 C290,215 281,190 284,150 C288,90 270,40 200,40 Z" fill="#3a2a22" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="182" y="196" width="36" height="40" fill="${skin}" stroke="${ink}" stroke-width="3"/>
      <ellipse cx="200" cy="128" rx="66" ry="80" fill="${skin}" stroke="${ink}" stroke-width="3"/>
      <path d="M134,122 Q130,50 200,46 Q270,50 266,122 Q252,84 200,80 Q160,82 134,122 Z" fill="#3a2a22" stroke="${ink}" stroke-width="3"/>
      <g class="brows" stroke="${ink}" stroke-width="3" stroke-linecap="round" fill="none">
        <path d="M164,112 q12,-7 24,0"/><path d="M212,112 q12,-7 24,0"/>
      </g>
      <g class="face-watch">
        <ellipse cx="176" cy="128" rx="5" ry="6" fill="${ink}"/><ellipse cx="224" cy="128" rx="5" ry="6" fill="${ink}"/>
        <path d="M184,170 q16,6 32,0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>
      </g>
      <g class="face-smile" opacity="0">
        <path d="M168,130 q8,-8 16,0 M216,130 q8,-8 16,0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M176,164 q24,22 48,0" stroke="${ink}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
        <circle cx="160" cy="150" r="9" fill="#e07a5f" opacity=".35"/><circle cx="240" cy="150" r="9" fill="#e07a5f" opacity=".35"/>
      </g>
      <g class="face-laugh" opacity="0">
        <path d="M166,128 q10,8 20,0 M214,128 q10,8 20,0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M174,158 Q200,158 226,158 Q222,192 200,192 Q178,192 174,158 Z" fill="#7a2e22" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M180,160 h40" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
        <circle cx="158" cy="150" r="10" fill="#e07a5f" opacity=".45"/><circle cx="242" cy="150" r="10" fill="#e07a5f" opacity=".45"/>
      </g>
      <!-- her glasses: stay on for every expression -->
      <g class="glasses" stroke="${ink}" stroke-width="3" stroke-linecap="round">
        <rect x="157" y="113" width="38" height="30" rx="11" fill="#fff" fill-opacity=".18"/>
        <rect x="205" y="113" width="38" height="30" rx="11" fill="#fff" fill-opacity=".18"/>
        <path d="M195,126 q5,-5 10,0 M157,124 L136,119 M243,124 L264,119" fill="none"/>
      </g>
    </g>`;
  const head = svg.querySelector('.mom-head');
  const faces = { watch: svg.querySelector('.face-watch'), smile: svg.querySelector('.face-smile'), laugh: svg.querySelector('.face-laugh') };

  // A slow, small nod while she waits
  const idle = gsap.to(head, { rotation: 2, transformOrigin: '200px 200px', duration: 1.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
  animations.push(idle);

  api.react = (expression) => {
    Object.entries(faces).forEach(([name, el]) => gsap.set(el, { opacity: name === expression ? 1 : 0 }));
    if (expression === 'laugh') {
      // She shakes with laughter for a moment
      animations.push(gsap.fromTo(head, { y: 0 }, { y: -4, duration: 0.09, yoyo: true, repeat: 9, ease: 'none' }));
    }
  };
}
