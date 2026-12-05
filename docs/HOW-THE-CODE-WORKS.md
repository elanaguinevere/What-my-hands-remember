# How the code works

A guided tour of the project for someone who knows JavaScript but hasn't seen this code before.
Read it next to the files: every file starts with a comment that explains what it does.

## Two parts

| Part | Where | Built like |
|---|---|---|
| **Experiments** (E0–E9) | `experiments/<deliverable>/<eN-name>/` | the course demos: `index.html` (page + CSS) · `js/script.js` (the code) · `img/` (if it has its own images) |
| **The app** (the curry story) | project root: `index.html`, `css/`, `js/` | the same style, split over modules because it is much bigger |

### An experiment's `js/script.js`

Every experiment script has the same order, like the demos:

```js
// 1. Elements: grab everything the script needs, once, at the top
const startBtn = document.querySelector('#start');

// 2. Settings + state: the variables that change while the page runs
let handPose = null;

// 3. init: connect the buttons and start the loop
const init = () => {
  startBtn.addEventListener('click', startCamera);
  loop();
}

// 4. The functions, grouped per topic (camera, detection, drawing, log…)
const startCamera = async () => { … }

// 5. Start
init();
```

Shared helpers (start the camera, fps meter, palm size, log panel, sliders) live in `experiments/shared/exp.js` and are used as `Exp.startCamera(…)`, `Exp.makeLog(…)`.
E4 and E9 are **modules** (`<script type="module">`) because they `import` code from the app, so the tested code is exactly the code that runs in the story.

## The app in one picture

```
 webcam ──▶ input/camera.js ──▶ input/models.js ──(bus: 'hand' / 'face' / 'shape')──▶ steps/chop.js …
                                     │                                                    │
                                     └── ml/classifier.js (open / fist / pinch)           ├── gestures/*.js  (is this a chop? a circle? a smile?)
                                                                                          └── GSAP           (slice falls, curry darkens…)
 state.js  = every state machine + live values          main.js = starts the right step and cleans up the old one
```

### Follow one camera frame (step 1, chopping)

1. `input/models.js` — HandPose finds a hand and calls `onResults()`.
2. It sends the hand on the **bus**: `bus.emit('hand', hand)`.
3. `steps/chop.js` listens with `ctx.on('hand', hand => …)`.
4. It asks `gestures/chop.js`: `detector.update(hand)` → `'chop'`, `'too-fast'` or `null`.
5. On `'chop'`, the step animates one onion slice with `gsap.to(…)` and calls `ctx.progress()`.
6. After the last slice: `ctx.next()` → the `flow` machine goes to `grind` → `main.js` runs the next step.

In mouse mode, steps 1–4 are replaced by a click listener; everything after that is the same.

## Six ideas the code uses everywhere

**1. State machines** (`js/core/machine.js`, `js/state.js`).
Something that is in exactly one state at a time and can only change through events you listed:
`camera: idle ──REQUEST──▶ requesting ──GRANTED──▶ on`. An event that doesn't fit the current state is ignored,
so a late callback (a model that finishes loading after the visitor chose the mouse) can't break the story.

**2. The event bus** (`js/core/bus.js`).
The models publish (`bus.emit('hand', …)`), the steps subscribe (`ctx.on('hand', …)`). They never import each other,
so a step doesn't care whether the hand comes from the camera, and the camera code doesn't care which step is active.

**3. Automatic cleanup** (`ctx` in `js/main.js`).
Every listener and timer a step makes goes through `ctx` (`ctx.on`, `ctx.listen`, `ctx.later`, `ctx.every`, `ctx.cleanup`).
When the step ends, `main.js` removes them all. That's why jumping between steps (debug panel, progress dots) never leaves
something running in the background.

**4. Measuring in "palms"** (`js/gestures/hand.js`).
A hand close to the camera is big in pixels, far away it's small. Dividing by the palm size (wrist → base of the middle finger)
makes "move 2 palms down" mean the same at any distance.

**5. Smoothing and hysteresis** (`gestures/*.js`, `core/mapping.js`).
Camera data jitters. *Smoothing* mixes each new value with the previous one (`smooth = old * 0.5 + new * 0.5`).
*Hysteresis* uses two thresholds instead of one: switch on above 0.9, only switch off again below 0.3. A value that wobbles
around one threshold would otherwise fire again and again (that is exactly what caused 9 spices for 3 pinches in E5 v1).

**6. Mapping** (`js/core/mapping.js`, experiment E8).
A hand signal becomes an animation value in 4 steps: input range → 0..1 → ease curve → output range → (smoothed) on the element.
Five kinds: direct (spoon follows the hand), continuous (speed → steam), accumulate (turns → curry colour), event (pinch → spice), state (too fast → mom's hand).

## What each step draws

Every cooking step has the same layout: **her side** (`.mom-art`, filled by `js/scene/mom.js`) and **your side** (the `<svg class="scene">`, drawn by the step itself with the shapes from `js/scene/drawings.js`).
Her hands: light skin, teal sleeve. Yours: tan skin, blue sleeve (`COLOURS` and `YOU` in `drawings.js`; Elana's own traced drawings with `ELANA_MOM` / `ELANA_YOU` in `js/scene/elana-drawings.js`). A tool that follows your hand uses `HandFollower` from `js/gestures/follow.js` + a `Mapping` (direct, smoothed 0.12 s), exactly like E8.

The coach (`js/input/coach.js`) watches every camera step: no hand / no face for 1.5 s → a tip next to the preview; a framing or light warning that lasts → its fix; below 10 fps for 5 s → offer the mouse.

## Where do I change…

| I want to change… | File |
|---|---|
| any text the visitor reads | `js/story.js` |
| use the filmed video of mom's hands | `momVideo` per step in `js/story.js` (e.g. `'assets/mom/chop.mp4'`) |
| how her hands / the tools look | `js/scene/drawings.js` (her demonstration: `js/scene/mom.js`) |
| when the coach speaks up | the numbers at the top of `js/input/coach.js` |
| what happens in one recipe step | `js/steps/<step>.js` |
| how sensitive a gesture is (thresholds) | the `DEFAULT_OPTIONS` at the top of `js/gestures/<gesture>.js` |
| the order of the steps | `STEPS` in `js/state.js` (+ a `<section data-step="…">` in `index.html`) |
| colours and fonts | `css/style.css` |
| what counts as a technical problem | `js/core/system-check.js` |

Press **D** in the app (or add `?debug` to the URL) to see every state machine live and jump to any step.
