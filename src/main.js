import Reveal from 'reveal.js';
import 'reveal.js/dist/reveal.css';
import '@fontsource/nunito/300.css';
import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import './style.css';
import { buildHeadGrid } from './heads.js';
import { buildSteerPlot } from './steerplot.js';
import { Stage3D } from './stage3d.js';

const WIDTH = 1920; // the fixed stage (16:9, as PowerPoint); reveal.js scales it to the window, with black bars, and never reflows it
const HEIGHT = 1080;

// the fallback images: always in the page, shown only when WebGL fails (class no-webgl on <html>)
for (const section of document.querySelectorAll('section[data-fallback]')) {
  const image = document.createElement('img');
  image.className = 'fallback';
  image.src = section.dataset.fallback;
  image.alt = '';
  section.prepend(image);
}
const showFallbacks = (reason) => {
  console.warn('3D disabled:', reason);
  document.documentElement.classList.add('no-webgl'); // on <html>: reveal.js manages the classes of <body>
};

// slide 10: the plot of the attention heads
for (const holder of document.querySelectorAll('.head-grid')) buildHeadGrid(holder);

// the 3D canvas holder: the first child of .slides, so it is scaled with the stage and sits behind the slide content
const holder = document.createElement('div');
holder.id = 'stage3d';
document.querySelector('.reveal .slides').prepend(holder);
let stage = null;
if (Stage3D.supported()) {
  try {
    stage = new Stage3D(holder, { width: WIDTH, height: HEIGHT, onFail: showFallbacks });
  } catch (error) {
    showFallbacks(error);
  }
} else {
  showFallbacks('WebGL not supported');
}

const deck = new Reveal({
  width: WIDTH,
  height: HEIGHT,
  margin: 0,
  minScale: 0.01,
  maxScale: 20,
  center: false,
  hash: true, // each slide has its own URL (#/3), so a reload stays on the same slide
  controls: true,
  controlsLayout: 'bottom-right',
  controlsTutorial: false,
  controlsBackArrows: 'visible',
  progress: false,
  transition: 'fade',
  backgroundTransition: 'fade',
  // reveal.js already maps: right/down/space/N/PageDown = next, left/up/P/PageUp = back, Home/End, F = fullscreen, B/. = black,
  // Esc/O = overview. Added: Enter = next, Backspace = back (some clickers send these).
  keyboard: { 13: 'next', 8: 'prev' },
  scrollActivationWidth: null, // never the scroll view of reveal.js on narrow screens (phones in portrait): always the fixed stage
});

// the 3D state of the current step: the scene of the slide, or that of the last visible fragment with data-scene-step
const stateOf = (slide) => {
  const steps = [...slide.querySelectorAll('.fragment.visible[data-scene-step]')];
  return steps.length ? steps[steps.length - 1].dataset.sceneStep : slide.dataset.scene ?? 'none';
};
// the progress bar and the slide number: inside the stage (so they scale with it), hidden on the title slide
const slides = document.querySelector('.reveal .slides');
const progress = document.createElement('div');
progress.id = 'progress';
const number = document.createElement('div');
number.id = 'slide-number';
slides.append(progress, number);
const updateChrome = () => {
  const { h } = deck.getIndices();
  document.documentElement.classList.toggle('on-title', h === 0);
  progress.style.width = `${(100 * deck.getProgress()).toFixed(2)}%`;
  number.textContent = String(h + 1);
  // the number of visible fragments of the slide, for CSS that changes with the steps (slide 10: the plot of the heads)
  const slide = deck.getCurrentSlide();
  slide.dataset.step = slide.querySelectorAll('.fragment.visible').length;
};
// the direction of the move (forward +1, backward -1): the 3D objects move in opposite ways for opposite moves (AGENTS.md)
let previous = { h: 0, v: 0, f: undefined }; // set again after deck.initialize()
const order = ({ h, v, f }) => [h, v ?? 0, f ?? -1];
const compare = (a, b) => {
  const [x, y] = [order(a), order(b)];
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return Math.sign(x[i] - y[i]);
  return 0;
};
const update = (event) => {
  const now = deck.getIndices();
  const direction = compare(now, previous) < 0 ? -1 : 1;
  // for CSS animations that play only when a slide is entered going forward (not on fragment steps)
  if (event?.type === 'slidechanged') document.documentElement.dataset.enter = direction > 0 ? 'forward' : 'backward';
  stage?.goTo(stateOf(deck.getCurrentSlide()), true, direction);
  previous = now;
  updateChrome();
};
deck.on('slidechanged', update);
deck.on('fragmentshown', update);
deck.on('fragmenthidden', update);
deck.on('resize', (event) => stage?.setScale(event.scale));

window.__stage = stage; // for checks in the browser console and in tests
// slide 11: the probability plot of the steered residue, which follows the red sphere of the 3D
for (const section of document.querySelectorAll('section.steer-slide')) buildSteerPlot(section, stage).catch((error) => console.warn('steering plot:', error));
await deck.initialize();
previous = deck.getIndices();
updateChrome();
if (stage) {
  stage.setScale(deck.getScale());
  stage.goTo(stateOf(deck.getCurrentSlide()), false);
  stage.load().catch(showFallbacks);
}

// the fullscreen button (lower right, with the arrows); F does the same
const fullscreen = document.getElementById('fullscreen');
if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) document.documentElement.classList.add('no-fullscreen');
fullscreen.addEventListener('click', () => {
  const doc = document;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
  else (doc.documentElement.requestFullscreen || doc.documentElement.webkitRequestFullscreen).call(doc.documentElement);
  fullscreen.blur(); // so that Space and Enter go to the slides, not to the button
});

// the corner buttons fade when the mouse does not move
let idle;
const wake = () => {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), 2500);
};
window.addEventListener('mousemove', wake);
wake();
