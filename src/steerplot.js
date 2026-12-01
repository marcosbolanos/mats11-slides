// Slide 11: the prediction of the model for the masked residue of paper figure 4a, while its helix face angle is steered (public/models/
// steering.json, tools/export_steering.py: one pass of ESM-2 150M with the 72 target angles of the run, every 5 degrees). One bar per amino
// acid (the most hydrophobic at the left, in the colours of figure 4), and E[H], the expected Eisenberg hydrophobicity of the prediction. They
// follow the angle of the red sphere of the 3D (src/steer.js), between the two nearest targets. Without WebGL, they follow the same back and
// forth movement on their own. The steps of the slide (data-step on the section, src/main.js) show the plot, then E[H] (src/style.css).
import { SteerActor } from './steer.js';

const PLOT = { left: 84, top: 16, bar: 28, gap: 10, height: 300, max: 0.6 }; // stage pixels; the probability axis goes to 0.6 (as figure 4a)

export async function buildSteerPlot(section, stage) {
  const data = (await fetch('./models/steering.json').then((response) => response.json())).residue;
  const holder = section.querySelector('.steer-plot');
  const ns = 'http://www.w3.org/2000/svg';
  const order = data.order.map((aa, k) => k).sort((a, b) => data.eisenberg[b] - data.eisenberg[a]);
  const width = PLOT.left + order.length * (PLOT.bar + PLOT.gap);
  const height = PLOT.top + PLOT.height + 50;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  const element = (name, attributes, text) => {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    svg.append(node);
    return node;
  };
  const y = (p) => PLOT.top + PLOT.height * (1 - p / PLOT.max);
  for (const tick of [0, 0.2, 0.4, 0.6]) {
    element('line', { x1: PLOT.left - 8, x2: width, y1: y(tick), y2: y(tick), class: tick ? 'grid' : 'axis' });
    element('text', { x: PLOT.left - 14, y: y(tick) + 8, 'text-anchor': 'end', class: 'tick' }, String(tick));
  }
  element('text', { x: 14, y: PLOT.top + PLOT.height / 2, transform: `rotate(-90 14 ${PLOT.top + PLOT.height / 2})`, 'text-anchor': 'middle', class: 'tick' }, 'probability');
  const bars = order.map((k, i) => {
    const x = PLOT.left + i * (PLOT.bar + PLOT.gap) + PLOT.gap / 2;
    const bar = element('rect', { x, width: PLOT.bar, y: y(0), height: 0, fill: data.colours[k], class: 'bar' });
    element('text', { x: x + PLOT.bar / 2, y: PLOT.top + PLOT.height + 34, 'text-anchor': 'middle', class: data.order[k] === data.aa ? 'letter true' : 'letter' }, data.order[k]);
    return { bar, k };
  });
  holder.append(svg);
  section.querySelector('.steer-true').textContent = data.aa;
  const value = section.querySelector('.steer-eh-value');
  const swatch = section.querySelector('.steer-eh-swatch');

  // the probabilities and E[H] at an angle (degrees): linear between the two nearest targets (E[H] is linear in the probabilities)
  const step = data.targets[1] - data.targets[0];
  const at = (degrees) => {
    const u = (((degrees - data.targets[0]) % 360) + 360) % 360 / step;
    const k0 = Math.floor(u) % data.targets.length;
    const k1 = (k0 + 1) % data.targets.length;
    const w = u - Math.floor(u);
    return { p: data.probabilities[k0].map((v, k) => v + w * (data.probabilities[k1][k] - v)), eh: data.eh[k0] + w * (data.eh[k1] - data.eh[k0]) };
  };
  const colourOf = (eh) => data.scale[Math.round(Math.min(Math.max((eh + data.limit) / (2 * data.limit), 0), 1) * (data.scale.length - 1))];
  const start = performance.now();
  const frame = () => {
    if (section.classList.contains('present')) {
      const actor = stage?.actors?.steer;
      const angle = actor ? actor.angle : SteerActor.swingAngle((performance.now() - start) / 1000);
      const { p, eh } = at(angle);
      for (const { bar, k } of bars) {
        bar.setAttribute('y', y(Math.min(p[k], PLOT.max)));
        bar.setAttribute('height', PLOT.height * (Math.min(p[k], PLOT.max) / PLOT.max));
      }
      value.textContent = `${eh >= 0 ? '+' : '−'}${Math.abs(eh).toFixed(2)}`;
      swatch.style.background = colourOf(eh); // the colour of E[H] on the scale of figure 4 (the number stays dark, to be legible)
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
