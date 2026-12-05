// ============================================================================
// drawings.js — hands and kitchen things, drawn as SVG
// ============================================================================
//
// Every function returns a string of SVG markup, so it can be put inside an
// <svg> with innerHTML (or inside a <g> you can then move with GSAP).
//
// HOW A HAND IS DRAWN
// A hand = a palm (rounded rectangle) + fingers (thick lines with round ends).
// Each part is drawn twice: first a slightly thicker version in ink (the
// outline), then the skin-coloured version on top. Because ALL outlines are
// drawn before ALL fills, the parts melt into one shape with one outline,
// like a pencil drawing, instead of a pile of separate shapes.
//
// Coordinates: (0, 0) is the middle of the palm, the wrist is below it,
// fingers point UP (rotate the <g> to point them somewhere else).
//
// GSAP tip: to move a drawing, put it in TWO groups: the outer one places it
// (transform="translate(…)"), the inner one gets the class you animate.
// Tweening x/y on an element that already has a transform attribute REPLACES
// that position instead of adding to it.
// ============================================================================

export const COLOURS = {
  ink: '#2b2622',
  skin: '#e8c49c',       // mom's hands: light skin (Elana's drawings, 5 Dec)
  skinLine: '#c9a57c',   // her knuckle lines
  sleeve: '#00a99d',     // mom's teal sleeve
  sleeveLine: '#008f85',
  wood: '#c99f6c',
  pot: '#3b3430',
  steel: '#c9c6bf'
};
const C = COLOURS;
const OUTLINE = 5;   // extra width of the ink outline

// A finger: from (x1, y1) at the knuckle to (x2, y2) at the tip, `w` thick
const finger = (x1, y1, x2, y2, w) => ({ x1, y1, x2, y2, w });

// The hand shapes. palm = rounded rectangle, fingers = list of finger(), details = knuckle lines
const POSES = {
  // Seen from the back, fingers up and spread a little (stirring)
  open: {
    palm: { x: -32, y: -30, w: 64, h: 70, r: 24 },
    fingers: [
      finger(-22, -24, -31, -86, 17),   // index
      finger(-6, -28, -6, -98, 18),     // middle
      finger(10, -26, 17, -90, 17),     // ring
      finger(24, -20, 37, -70, 15),     // pinky
      finger(-28, 12, -60, -26, 19)     // thumb
    ],
    details: 'M-18,-8 q4,4 8,0 M-2,-10 q4,4 8,0 M14,-8 q4,4 8,0'
  },
  // Seen from the back, fingers folded (grinding)
  fist: {
    palm: { x: -36, y: -34, w: 72, h: 76, r: 26 },
    fingers: [
      finger(-24, -36, -24, -22, 18),
      finger(-8, -38, -8, -24, 18),
      finger(9, -37, 9, -23, 18),
      finger(25, -33, 25, -21, 16),
      finger(-38, 14, -20, -10, 19)     // thumb across the side
    ],
    details: 'M-30,-18 h56 M-16,-38 v10 M1,-38 v10 M17,-36 v10'
  },
  // Seen from the side, fingers together and pointing left (chopping)
  flat: {
    palm: { x: -30, y: -18, w: 72, h: 38, r: 16 },
    fingers: [
      finger(-28, -2, -98, 4, 30),
      finger(14, -16, -26, -26, 15)     // thumb on top
    ],
    details: 'M-60,-8 q3,6 0,12 M-82,-6 q3,6 0,12'
  },
  // Thumb and index finger touching under the hand (adding spices)
  pinch: {
    palm: { x: -30, y: -36, w: 62, h: 64, r: 24 },
    fingers: [
      finger(-34, 6, -24, 50, 17),      // thumb
      finger(-18, 20, -22, 52, 15),     // index, bent down to meet the thumb
      finger(0, 24, 3, 38, 15),         // the others curled
      finger(14, 22, 17, 34, 15),
      finger(27, 18, 28, 28, 14)
    ],
    details: 'M-10,-14 q4,4 8,0 M8,-14 q4,4 8,0'
  }
};

// Mom shows a number with her fingers (1, 2 or 3 fingers up, the rest folded)
const countPose = (n) => {
  const up = [
    finger(-22, -24, -27, -86, 17),   // index
    finger(-6, -28, -5, -96, 18),     // middle
    finger(10, -26, 16, -88, 17)      // ring
  ];
  const folded = [
    finger(-22, -30, -22, -18, 17),
    finger(-6, -32, -6, -20, 18),
    finger(10, -30, 10, -18, 17)
  ];
  const fingers = [0, 1, 2].map(i => (i < n ? up[i] : folded[i]));
  fingers.push(finger(24, -26, 24, -16, 15));     // pinky folded
  fingers.push(finger(-28, 16, -6, 4, 16));       // thumb across the palm
  return { palm: { x: -32, y: -30, w: 64, h: 70, r: 24 }, fingers, details: '' };
};

const line = (f, width, colour) =>
  `<line x1="${f.x1}" y1="${f.y1}" x2="${f.x2}" y2="${f.y2}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;

const rect = (p, extra) =>
  `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" ${extra}/>`;

// The sleeve of her top, coming in from below (or from the side for 'flat')
const sleeve = (side, colour) => {
  if (side === 'right') {
    return `<path d="M34,-22 L130,-30 L130,30 L34,22 Z" fill="${colour}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M40,-20 v40" stroke="${C.ink}" stroke-opacity=".3" stroke-width="2"/>`;
  }
  if (side === 'up') {
    return `<path d="M-26,-30 L-32,-140 L36,-140 L28,-30 Z" fill="${colour}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M-26,-40 h54" stroke="${C.ink}" stroke-opacity=".3" stroke-width="2"/>`;
  }
  return `<path d="M-30,34 L-36,140 L36,140 L30,34 Z" fill="${colour}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="M-28,44 h56" stroke="${C.ink}" stroke-opacity=".3" stroke-width="2"/>`;
};

// The visitor's hands: tan skin, blue sleeve (Elana's drawings, 5 Dec)
export const YOU = { skin: '#c69c6d', sleeveColour: '#29abe2' };

// pose: 'open' | 'fist' | 'flat' | 'pinch' | 1 | 2 | 3 (a number = counting fingers)
// skin / sleeveColour: mom's by default; pass YOU for the visitor's hands: hand('open', YOU)
export const hand = (pose, { skin = C.skin, sleeveColour = C.sleeve, withSleeve = true } = {}) => {
  const p = typeof pose === 'number' ? countPose(pose) : POSES[pose];
  const outline = rect(p.palm, `fill="${C.ink}" stroke="${C.ink}" stroke-width="${OUTLINE}"`) +
                  p.fingers.map(f => line(f, f.w + OUTLINE, C.ink)).join('');
  const fill = rect(p.palm, `fill="${skin}"`) +
               p.fingers.map(f => line(f, f.w, skin)).join('');
  const details = p.details ? `<path d="${p.details}" fill="none" stroke="${C.skinLine}" stroke-width="2" stroke-linecap="round"/>` : '';
  const side = pose === 'flat' ? 'right' : pose === 'pinch' ? 'up' : 'down';
  const arm = withSleeve ? sleeve(side, sleeveColour) : '';
  return `<g class="hand-drawing">${arm}${outline}${fill}${details}</g>`;
};

// ---------- A hand holding the knife handle, seen from the side ----------
// (0, 0) = the middle of the knife handle. The back of the hand sits on top of
// the handle, the four fingers wrap around it (you see their ends below the
// handle), the thumb rests forward along the side, the arm goes up to the right.
export const knifeGrip = ({ skin = C.skin, sleeveColour = C.sleeve } = {}) => {
  const parts = {
    wrist: [[22, -22, 40, -34, 30]],                           // hand → forearm
    thumb: [[-14, -16, -44, -6, 15]],                          // along the side of the handle
    fingers: [[-20, -2, -21, 15, 15], [-6, 0, -6, 18, 15], [8, 0, 8, 18, 15], [21, -2, 22, 14, 14]]   // wrapped around
  };
  const backOfHand = { x: -30, y: -40, w: 62, h: 42, r: 20 };
  const lines = [...parts.wrist, ...parts.thumb, ...parts.fingers];
  const outline = rect(backOfHand, `fill="${C.ink}" stroke="${C.ink}" stroke-width="${OUTLINE}"`) +
                  lines.map(([x1, y1, x2, y2, w]) => line(finger(x1, y1, x2, y2, w), w + OUTLINE, C.ink)).join('');
  const fill = rect(backOfHand, `fill="${skin}"`) +
               lines.map(([x1, y1, x2, y2, w]) => line(finger(x1, y1, x2, y2, w), w, skin)).join('');
  return `<g class="grip-drawing">
    <path d="M30,-50 L130,-114 L158,-66 L56,-14 Z" fill="${sleeveColour}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M40,-44 L62,-18" stroke="${C.ink}" stroke-opacity=".3" stroke-width="2"/>
    ${outline}${fill}
    <path d="M-20,-4 v-6 M-6,-2 v-6 M8,-2 v-6 M21,-4 v-6" stroke="${C.skinLine}" stroke-width="2" stroke-linecap="round"/>
    <path d="M-22,-30 q10,-6 22,-4" fill="none" stroke="${C.skinLine}" stroke-width="2" stroke-linecap="round"/>
  </g>`;
};

// ---------- Kitchen things ----------

// A chef's knife, blade pointing left, (0, 0) = where the blade meets the handle, edge at y = 0
export const knife = () => `
  <g class="knife">
    <path d="M0,-34 L-150,-30 Q-170,-14 -158,0 L0,0 Z" fill="${C.steel}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M-150,-24 L-6,-27" stroke="#fff" stroke-width="3" opacity=".6"/>
    <rect x="0" y="-30" width="72" height="24" rx="8" fill="#5a3d2b" stroke="${C.ink}" stroke-width="2.5"/>
    <circle cx="22" cy="-18" r="3" fill="${C.steel}"/><circle cx="48" cy="-18" r="3" fill="${C.steel}"/>
  </g>`;

// A pestle: (0, 0) = the bottom end, pointing up
export const pestle = () => `
  <g class="pestle-drawing">
    <path d="M-15,0 Q-18,-60 -9,-120 Q0,-128 9,-120 Q18,-60 15,0 Q0,10 -15,0 Z" fill="#a49886" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M-6,-100 Q-8,-60 -6,-20" stroke="#fff" stroke-width="3" opacity=".35" fill="none"/>
  </g>`;

// A wooden spoon: (0, 0) = the middle of the bowl, handle pointing up
export const spoon = () => `
  <g class="spoon-drawing">
    <rect x="-5" y="-150" width="10" height="140" rx="5" fill="${C.wood}" stroke="${C.ink}" stroke-width="2.5"/>
    <ellipse cx="0" cy="0" rx="16" ry="22" fill="${C.wood}" stroke="${C.ink}" stroke-width="2.5"/>
  </g>`;

// A pot seen slightly from above: rim centre at (cx, cy)
export const pot = (cx, cy, rx, ry, curryClass = 'curry', curryFill = '#e6b85c') => `
  <g class="pot">
    <path d="M${cx - rx},${cy} L${cx - rx + 22},${cy + 140} Q${cx},${cy + 168} ${cx + rx - 22},${cy + 140} L${cx + rx},${cy} Z" fill="${C.pot}" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${cx - rx - 26},${cy + 34} h26 M${cx + rx},${cy + 34} h26" stroke="${C.ink}" stroke-width="10" stroke-linecap="round"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#4a413b" stroke="${C.ink}" stroke-width="3"/>
    <ellipse class="${curryClass}" cx="${cx}" cy="${cy + 4}" rx="${rx - 12}" ry="${ry - 7}" fill="${curryFill}"/>
  </g>`;

// Three wavy lines of steam above (cx, top)
export const steam = (cx, top, cls = 'steam') => `
  <g class="${cls}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round">
    <path d="M${cx - 60},${top + 80} C${cx - 80},${top + 50} ${cx - 40},${top + 30} ${cx - 60},${top}"/>
    <path d="M${cx},${top + 70} C${cx - 20},${top + 40} ${cx + 20},${top + 20} ${cx},${top - 15}"/>
    <path d="M${cx + 60},${top + 80} C${cx + 40},${top + 50} ${cx + 80},${top + 30} ${cx + 60},${top}"/>
  </g>`;

// A mortar seen slightly from above: rim centre at (cx, cy)
export const mortar = (cx, cy) => `
  <g class="mortar">
    <ellipse cx="${cx}" cy="${cy + 130}" rx="150" ry="20" fill="#c9b79a"/>
    <path d="M${cx - 170},${cy} Q${cx - 160},${cy + 130} ${cx},${cy + 130} Q${cx + 160},${cy + 130} ${cx + 170},${cy} Z" fill="#8f8577" stroke="${C.ink}" stroke-width="3"/>
    <ellipse cx="${cx}" cy="${cy}" rx="170" ry="34" fill="#6f665a" stroke="${C.ink}" stroke-width="3"/>
  </g>`;

// A cutting board, top surface from (x, y), `w` wide
export const board = (x, y, w) => `
  <g class="board-drawing">
    <rect x="${x}" y="${y}" width="${w}" height="34" rx="10" fill="${C.wood}" stroke="${C.ink}" stroke-width="3"/>
    <path d="M${x + 20},${y + 12} h${w * 0.35} M${x + w * 0.5},${y + 22} h${w * 0.4}" stroke="#a97f4f" stroke-width="2" stroke-linecap="round"/>
  </g>`;
