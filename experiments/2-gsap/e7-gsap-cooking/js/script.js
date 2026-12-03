// E7 · All the cooking animations, scroll-driven
// ScrollTrigger + SplitText + MorphSVG + DrawSVG + MotionPath + ScrollTo
// Add ?markers to the URL to see where every trigger starts and ends.

const progressBar = document.querySelector('#progress');
const dots = [...document.querySelectorAll('nav a')];
const againBtn = document.querySelector('#again');

const init = () => {
  gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, SplitText, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin);
  const showMarkers = new URLSearchParams(location.search).has('markers');
  ScrollTrigger.defaults({ markers: showMarkers });

  // gsap.matchMedia: the full animation normally, a calmer version for "reduce motion" users.
  // The function runs again when the setting changes, and GSAP undoes the old animations itself.
  const mm = gsap.matchMedia();
  mm.add({
    full: '(prefers-reduced-motion: no-preference)',
    reduced: '(prefers-reduced-motion: reduce)'
  }, (context) => {
    const { reduced } = context.conditions;
    titleLetters(reduced);
    quoteWords();
    grindSeeds();
    stirPot(reduced);
    yogurtSpoon(reduced);
    aloneInMyKitchen();
    finaleLine();
  });

  progressAndDots();
  smoothNavigation();
}

// ---- SplitText: the title letter by letter (autoSplit re-splits when fonts load / on resize) ----
const titleLetters = (reduced) => {
  SplitText.create('.title', {
    type: 'chars',
    autoSplit: true,
    onSplit: (self) => gsap.from(self.chars, {
      yPercent: reduced ? 0 : 110,
      opacity: 0,
      stagger: reduced ? 0 : 0.04,
      duration: reduced ? 0.6 : 0.9,
      ease: 'power3.out'
    })
  });
}

// ---- SplitText + scrub: the words go from faint to ink as you scroll ----
const quoteWords = () => {
  SplitText.create('#quoteText', {
    type: 'words',
    autoSplit: true,
    onSplit: (self) => gsap.fromTo(self.words, { opacity: 0.15 }, {
      opacity: 1,
      stagger: 0.1,
      ease: 'none',
      scrollTrigger: { trigger: '#quote', start: 'top 70%', end: 'bottom 60%', scrub: true }
    })
  });
}

// ---- MorphSVG: seeds → powder ----
const grindSeeds = () => {
  const tl = gsap.timeline({ scrollTrigger: { trigger: '#grind', start: 'top 60%', end: 'bottom 40%', scrub: 1 } });
  tl.to('#seeds', { morphSVG: { shape: '#powder', type: 'rotational' }, fill: '#d9a03a', ease: 'none' });
}

// ---- Pinned stir: DrawSVG steam + curry colour + swirl rotation ----
const stirPot = (reduced) => {
  gsap.set('.steam', { drawSVG: '0%' });
  const tl = gsap.timeline({ scrollTrigger: { trigger: '#stir', start: 'top top', end: '+=150%', pin: true, scrub: 1 } });
  tl.to('#swirl', { rotation: reduced ? 90 : 720, svgOrigin: '320 170', ease: 'none', duration: 1 }, 0);
  tl.to('#curry', { attr: { fill: '#9c4a1c' }, ease: 'none', duration: 1 }, 0);
  tl.to('.steam', { drawSVG: '100%', stagger: 0.15, duration: 0.6, ease: 'power1.out' }, 0.3);
}

// ---- MotionPath: the yogurt spoon follows the dashed arc ----
const yogurtSpoon = (reduced) => {
  const tl = gsap.timeline({ scrollTrigger: { trigger: '#taste', start: 'top 60%', end: 'bottom 50%', scrub: 1 } });
  tl.to('#spoon', {
    motionPath: { path: '#arc', align: '#arc', alignOrigin: [0.5, 0.5], autoRotate: !reduced },
    ease: 'power1.inOut',
    duration: 1
  });
  tl.to('#yogurt', { attr: { rx: 40, ry: 9 }, duration: 0.3 });
  tl.to('#curry2', { attr: { fill: '#c97a45' }, duration: 0.3 }, '<');   // '<' = at the same time as the previous one
}

// ---- Pinned finale scene: kitchens crossfade, recipe card wipes blank, lamp warms ----
const aloneInMyKitchen = () => {
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '#alone',
      start: 'top top',
      end: '+=200%',
      pin: true,
      scrub: 1,
      onToggle: (self) => document.body.classList.toggle('dark', self.isActive)
    }
  });
  tl.to('#myKitchen', { opacity: 1, duration: 1 });
  tl.to('#lamp', { opacity: 1, attr: { r: 40 }, duration: 1 }, '<.3');   // 0.3 s after the previous one starts
  tl.fromTo('.recipe path', { drawSVG: '100%' }, { drawSVG: '100% 100%', stagger: 0.2, duration: 0.6 }, '<.4');
}

// ---- Finale line, word by word ----
const finaleLine = () => {
  SplitText.create('#finale', {
    type: 'words',
    mask: 'words',
    autoSplit: true,
    onSplit: (self) => gsap.from(self.words, {
      yPercent: 100,
      stagger: 0.12,
      duration: 0.8,
      ease: 'power2.out',
      scrollTrigger: { trigger: '#end', start: 'top 60%', toggleActions: 'play none none reverse' }
    })
  });
}

// ---- Progress bar + active dot (ScrollTrigger callbacks, no animation) ----
const progressAndDots = () => {
  gsap.to(progressBar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });

  dots.forEach((dot) => {
    ScrollTrigger.create({
      trigger: dot.getAttribute('href'),
      start: 'top center',
      end: 'bottom center',
      onToggle: (self) => {
        if (self.isActive) dots.forEach(d => d.classList.toggle('active', d === dot));
      }
    });
  });
}

// ---- ScrollTo: smooth navigation (also works with the pinned sections) ----
const smoothNavigation = () => {
  dots.forEach((dot) => {
    dot.addEventListener('click', (e) => {
      e.preventDefault();
      gsap.to(window, { scrollTo: { y: dot.getAttribute('href'), autoKill: true }, duration: 1.2, ease: 'power2.inOut' });
    });
  });
  againBtn.addEventListener('click', () => {
    gsap.to(window, { scrollTo: 0, duration: 1.5, ease: 'power2.inOut' });
  });
}

init();
