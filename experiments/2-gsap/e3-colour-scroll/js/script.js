// E3 · Colour scroll — how can a scroll transition feel fun?
// Two ideas: A · a brush stroke paints the colour in, B · a circle of colour grows open.

const init = () => {
  gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);
  brushStroke();
  growingCircle();
}

// A · one big brush stroke draws itself from top to bottom while the section is pinned
const brushStroke = () => {
  gsap.set('.stroke', { drawSVG: '0%' });

  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.brush-section',
      start: 'top top',
      end: '+=150%',     // how much scrolling the painting takes
      pin: true,         // the section stays on screen while it paints
      scrub: 1           // follows the scroll with a little smoothing
    }
  });
  tl.to('.stroke', { drawSVG: '100%', ease: 'power1.inOut', duration: 1 });
}

// B · a circle grows from a point while the image settles from a slight zoom
const growingCircle = () => {
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.circle-section',
      start: 'top 40%',
      toggleActions: 'play none none reverse'   // play on enter, reverse when scrolling back above it
    }
  });
  tl.fromTo('.circle-colour',
    { clipPath: 'circle(0% at 70% 56%)', scale: 1.15 },
    { clipPath: 'circle(80% at 50% 50%)', scale: 1, duration: 2.2, ease: 'power3.inOut' });
}

init();
