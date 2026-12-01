// Slide 10: the 180 attention heads of layers 22 to 30 (9 layers x 20 heads), the heads of the ablations of paper figure 3b
// (scripts/nb18/figure3_removals.py). One row per layer, one thick bar per head; the 14 fixed-offset heads (FIXED of that script) are blue (--fixed-offset in style.css).
// The steps of the slide (data-step on the section, src/main.js) dim and highlight the bars (src/style.css).
const FIXED = { 22: [11], 24: [8, 9, 12, 19], 25: [6], 26: [4, 14], 27: [14, 16], 28: [3, 6, 14, 18] };
const LAYERS = [22, 23, 24, 25, 26, 27, 28, 29, 30];
const HEADS = 20;
const BAR = { width: 24, height: 42, gap: 8, row: 56, left: 74 }; // stage pixels

export function buildHeadGrid(holder) {
  const ns = 'http://www.w3.org/2000/svg';
  const width = BAR.left + HEADS * (BAR.width + BAR.gap);
  const height = LAYERS.length * BAR.row;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  let order = 0;
  LAYERS.forEach((layer, row) => {
    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', BAR.left - 18);
    label.setAttribute('y', row * BAR.row + BAR.height / 2 + 9);
    label.setAttribute('text-anchor', 'end');
    label.textContent = layer;
    svg.append(label);
    for (let head = 0; head < HEADS; head += 1) {
      const bar = document.createElementNS(ns, 'rect');
      bar.setAttribute('x', BAR.left + head * (BAR.width + BAR.gap));
      bar.setAttribute('y', row * BAR.row);
      bar.setAttribute('width', BAR.width);
      bar.setAttribute('height', BAR.height);
      bar.setAttribute('rx', 4);
      bar.setAttribute('class', (FIXED[layer] ?? []).includes(head) ? 'head fixed' : 'head other');
      bar.style.setProperty('--d', `${(order * 0.004).toFixed(3)}s`); // the bars come in one after the other, quickly
      order += 1;
      svg.append(bar);
    }
  });
  holder.append(svg);
}
