// ============================================================================
// story.js — all the words in the experience, in one place
// ============================================================================
// (Draft text — to be rewritten after the interview with mom.)
//
// momVideo: when the filmed video of mom's hands exists, put its path here
// (e.g. 'assets/mom/chop.mp4'). Until then (null) the step shows the drawn
// version of her hands. See js/scene/mom.js.
// ============================================================================

export const story = {
  intro: {
    title: 'What my hands remember',
    sub: 'Making curry with my mom',
    lead: 'She never used measuring spoons. Everything went in by pinches, handfuls and smell. Cook one pot with her: copy her hands.',
    note: 'Best on a laptop with a webcam, alone in front of the camera. A mouse works too.',
    button: 'Begin'
  },
  setup: {
    title: 'Stand next to her at the counter',
    lead: 'Your camera sees your hands so you can copy hers. Nothing is recorded or sent anywhere: it all stays in this browser.',
    camera: 'Use my camera',
    mouse: 'Use my mouse instead',
    loading: 'Getting your hands ready…',
    ready: 'I can see you. Let\'s cook.',
    slowTitle: 'Your computer would be very slow at this',
    slowText: 'This browser can\'t use your graphics card, so the hand tracking would run at about one frame per second. Cooking with your mouse works much better here.'
  },
  teach: {
    title: 'Show me how you hold your hands',
    lead: 'Everyone pinches a little differently. Hold each shape in front of the camera for a moment, and move your hand a little while it records.',
    shapes: { open: 'Open hand', fist: 'Fist', pinch: 'Pinch' },
    train: 'That\'s how I hold them',
    training: 'Learning your hands…',
    skip: 'Skip (use simple rules)'
  },
  chop: {
    mom: 'First the onion. Flat hand, up and down. Not too fast.',
    hint: 'Chop up and down with a flat hand.',
    mouseHint: 'Click the board to chop.',
    tooFast: 'Slowly… she puts her hand on yours.',
    done: 'Good. Now your eyes water too.',
    momVideo: null
  },
  grind: {
    mom: 'Make a fist. Round and round, until it smells.',
    hint: 'Make circles with your fist above the mortar.',
    mouseHint: 'Move the mouse in circles over the mortar.',
    wrongShape: 'Make a fist to hold the pestle.',
    done: 'Smell that? That\'s when it\'s ready.',
    momVideo: null
  },
  spices: {
    mom: count => `Now the spices. Watch my fingers: ${count === 1 ? 'one pinch' : count === 2 ? 'two pinches' : 'three pinches'}.`,
    hint: 'Pinch your thumb and index finger above the pot, then let go. One pinch at a time.',
    mouseHint: 'Click above the pot once for every pinch.',
    tooMuch: 'She laughs. "That\'s a big pinch."',
    done: 'Enough. The food tells you what it needs.',
    momVideo: null
  },
  stir: {
    mom: 'Open hand, slow circles. Let it thicken.',
    hint: 'Stir slowly in circles with an open hand.',
    mouseHint: 'Move the mouse in slow circles over the pot.',
    wrongShape: 'Open your hand to hold the spoon.',
    tooFast: 'Slowly. It burns if you rush it.',
    lid: 'She puts the lid on while your hand is away.',
    done: 'Taste it.',
    momVideo: null
  },
  taste: {
    mom: 'Well? Taste it.',
    hint: 'Taste: smile if it\'s good, pull a face if it\'s too spicy.',
    mouseHint: 'Hold H to smile, hold S if it\'s too spicy.',
    calibrating: 'Look at the camera with a straight face for a moment…',
    recalibrate: 'Straight face again',
    spicy: 'She laughs at your face and stirs in a spoon of yogurt.',
    again: 'Taste again.',
    right: 'Just right.',
    momVideo: null
  },
  alone: {
    lines: [
      'Years later. My own kitchen, at night.',
      'No recipe card.',
      'A pinch. And another.',
      'The food tells you what it needs.'
    ],
    hint: 'Scroll'
  },
  finale: {
    line: 'I don\'t need the recipe. I have her hands.',
    again: 'Begin again'
  },
  // The coach next to the camera preview (js/input/coach.js)
  coach: {
    noHand: 'I can\'t see your hand. Hold it up in front of the camera.',
    noFace: 'I can\'t see your face. Look at the camera.',
    slowTitle: 'The camera is very slow right now',
    slowText: 'Your hands are tracked only a few times per second, so the cooking won\'t follow you well. Close other tabs or apps, or continue with your mouse.',
    keepCamera: 'Keep trying with the camera',
    useMouse: 'Continue with my mouse'
  },
  errors: {
    lost: 'I lost your camera.',
    retry: 'Try again',
    mouse: 'Continue with my mouse',
    paused: 'Paused while you were away.'
  }
};
