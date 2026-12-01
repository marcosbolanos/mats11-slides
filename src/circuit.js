// The "Hydrophobic Moment Circuit" slides (8 and 9), data from public/models/circuit.json (tools/export_circuit.py, the computation of paper
// figure 3). Two actors:
//   acts     the stream read by layer 2 for 1500 residues, coloured by hydrophobicity, floating a little (bullet 2)
//   circuit  everything else, in world coordinates (angstrom): a helix sequence with the looping arrows of a fixed-offset head (bullet 1), the
//            attention cards, the hydrophobicity vector w_H, the head outputs, the hydrophobic moment plane (figure 3e) and the ideal vectors
//            (figure 3d).
// Keys of circuit (src/scenes.js): opacity; seq, card0 (opacities of the sequence and of the first card, bullet 1); fit (0..1: w_H appears,
// wiggles and settles, bullet 2); wVis (opacity of w_H); wPos, wDir, wLen (where w_H is); deal (0..1, bullet 3: the cards spread, stack, w_H is
// copied into them and the outputs come out); drop (0..1, bullet 4: the cards go, the plane comes, the outputs drop on it); compare (0..1,
// slide 9: the plane faces the camera at the left, the ideal vectors come at the right, the other heads come in); moments (the two sums).
import * as THREE from 'three';
import { textSprite } from './helix.js';

const DEG = Math.PI / 180;
const clamp = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (t) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const phase = (t, a, b) => smooth((t - a) / (b - a)); // 0 before a, 1 after b
const lerp3 = (a, b, t) => new THREE.Vector3().lerpVectors(a, b, t);
const Y = new THREE.Vector3(0, 1, 0);
const W_COLOUR = new THREE.Color('#c23b3b'); // w_H: the hydrophobic end of the red-blue scale (figure 3a)
const INK = '#2b2b29';
const YELLOW = 0xe0b000;
const UNIT = 18; // angstrom for a length of 1 on the moment plane (the radius of the circle)
const BALL = 2.2; // the sequence of bullet 1
const STEP = 6.2;
const CARD = [32, 36]; // card width and height (angstrom), on the pile (smaller when spread and stacked)
const OFFSET = 5; // the offset of the head of figure 3 (layer 2, head 6): residue k + 5 sends to residue k
const LOOP = { gap: 0.17, grow: 0.25, hold: 0.2, fade: 0.25, rest: 0.45 }; // seconds: each arrow grows, stays a moment and fades (a wave along the sequence)

// an arrow that can point anywhere in 3D (cylinder and cone along +y)
function makeArrow(radius, headRadius, head, color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 12).translate(0, 0.5, 0), material);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(headRadius, 1, 18).translate(0, 0.5, 0), material);
  const group = new THREE.Group();
  group.add(shaft, tip);
  return { group, shaft, tip, material, head };
}
function placeArrow(arrow, tail, vector, thick = 1) {
  const length = vector.length();
  arrow.group.visible = length > 0.05 && arrow.material.opacity > 0.005;
  if (!arrow.group.visible) return;
  const head = Math.min(arrow.head, 0.45 * length);
  arrow.group.position.copy(tail);
  arrow.group.quaternion.setFromUnitVectors(Y, vector.clone().divideScalar(length));
  arrow.group.scale.set(thick, 1, thick);
  arrow.shaft.scale.set(1, Math.max(length - head, 1e-4), 1);
  arrow.tip.position.y = length - head;
  arrow.tip.scale.set(head / arrow.head, head, head / arrow.head);
}

// a moment plane as figure 3d/e: a faint disc, the circle of radius 1, the two axes and their names (cos up, sin to the right)
function makeDiagram(title) {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(UNIT * 1.32, 96),
    new THREE.MeshBasicMaterial({ color: 0x8a8a86, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  disc.position.z = -0.05;
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0x9a9a95, transparent: true });
  const circle = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 128 }, (_, i) => {
    const a = (i / 128) * 2 * Math.PI;
    return new THREE.Vector3(UNIT * Math.cos(a), UNIT * Math.sin(a), 0);
  })), lineMaterial);
  const reach = UNIT * 1.3;
  const axes = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-reach, 0, 0), new THREE.Vector3(reach, 0, 0), new THREE.Vector3(0, -reach, 0), new THREE.Vector3(0, reach, 0)]),
  new THREE.LineBasicMaterial({ color: 0xc9c9c4, transparent: true }));
  const cos = textSprite('cos direction', INK, 2.6, '#ffffff');
  cos.position.set(0, reach + 2.2, 0.2);
  const sin = textSprite('sin direction', INK, 2.6, '#ffffff');
  sin.position.set(reach + 1.2 + sin.scale.x / 2, 0, 0.2);
  const heading = title ? textSprite(title, INK, 3.4, '#ffffff') : null;
  if (heading) heading.position.set(0, reach + 8, 0.2);
  group.add(disc, circle, axes, cos, sin, ...(heading ? [heading] : []));
  const parts = [[disc.material, 0.08], [lineMaterial, 1], [axes.material, 1], [cos.material, 1], [sin.material, 1], ...(heading ? [[heading.material, 1]] : [])];
  return { group, setOpacity: (o) => { for (const [m, k] of parts) m.opacity = k * o; group.visible = o > 0.005; } };
}

export class ActsActor {
  constructor(data) {
    this.kind = 'acts';
    this.turned = 0;
    this.points = data.points;
    this.group = new THREE.Group();
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true }), this.points.length);
    this.mesh.frustumCulled = false;
    data.colours.forEach((c, i) => this.mesh.setColorAt(i, new THREE.Color().setRGB(...c, THREE.SRGBColorSpace)));
    this.group.add(this.mesh);
  }

  apply(s, seconds) {
    this.group.position.set(...s.pos);
    this.group.scale.setScalar(s.scale);
    this.group.rotation.set(0, 0, 0);
    this.group.visible = s.opacity > 0.005;
    if (!this.group.visible) return;
    this.mesh.material.opacity = s.opacity;
    const matrix = new THREE.Matrix4();
    this.points.forEach((p, i) => { // each point floats a little, on its own slow path
      const a = 0.9 * seconds + 2.1 * i;
      matrix.makeTranslation(p[0] + 0.018 * Math.sin(a), p[1] + 0.018 * Math.cos(1.3 * a), p[2] + 0.018 * Math.sin(0.7 * a));
      this.mesh.setMatrixAt(i, matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class CircuitActor {
  constructor(data, textures, helix) {
    this.kind = 'circuit';
    this.turned = 0;
    this.group = new THREE.Group();
    this.heads = data.heads;
    this.nCards = data.cards;

    // bullet 1: the first 14 residues of the helix of slides 4 and 5, with the arrows of the head of figure 3 (from residue k + 5 to k)
    this.seqLength = 14;
    this.seq = new THREE.Group();
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL, 24, 16), new THREE.MeshStandardMaterial({ roughness: 0.45, transparent: true }), this.seqLength);
    this.balls.frustumCulled = false;
    this.ballAt = [];
    for (let k = 0; k < this.seqLength; k += 1) {
      this.ballAt.push(new THREE.Vector3((k - (this.seqLength - 1) / 2) * STEP, 0, 0));
      this.balls.setColorAt(k, new THREE.Color(helix.colours[k]));
    }
    this.letters = helix.sequence.slice(0, this.seqLength).split('').map((letter, k) => {
      const sprite = textSprite(letter, helix.letterColours[k], 2.4);
      sprite.position.copy(this.ballAt[k]).setZ(BALL + 0.2);
      return sprite;
    });
    const headColour = new THREE.Color(this.heads[0].colour);
    this.loops = [];
    for (let k = 0; k + OFFSET < this.seqLength; k += 1) {
      const from = this.ballAt[k + OFFSET].clone().add(new THREE.Vector3(0, BALL * 0.9, 0));
      const to = this.ballAt[k].clone().add(new THREE.Vector3(0, BALL * 1.1, 0));
      const curve = new THREE.QuadraticBezierCurve3(from, from.clone().add(to).multiplyScalar(0.5).add(new THREE.Vector3(0, 11, 5)), to);
      const geometry = new THREE.TubeGeometry(curve, 48, 0.42, 8);
      const material = new THREE.MeshStandardMaterial({ color: headColour, roughness: 0.5, transparent: true });
      const tube = new THREE.Mesh(geometry, material);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.4, 16).translate(0, -1.2, 0), material);
      this.loops.push({ curve, tube, tip, material, count: geometry.index.count });
      this.seq.add(tube, tip);
    }
    // the interval of the offset: a bar under the sequence from residue k to k + 5, with its label; it snaps to the arrow being drawn
    const intervalMaterial = new THREE.MeshStandardMaterial({ color: headColour, roughness: 0.5, transparent: true });
    this.interval = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, OFFSET * STEP, 10).rotateZ(Math.PI / 2), intervalMaterial);
    const ticks = [-1, 1].map((side) => {
      const tick = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.2, 10), intervalMaterial);
      tick.position.set((side * OFFSET * STEP) / 2, 1.1, 0);
      return tick;
    });
    this.intervalLabel = textSprite(`+${OFFSET}`, this.heads[0].colour, 4.6, '#ffffff');
    this.intervalLabel.position.set(0, -4, 0.5);
    this.interval.add(bar, ...ticks, this.intervalLabel);
    this.intervalMaterial = intervalMaterial;
    this.seq.add(this.balls, ...this.letters, this.interval);

    // the cards: the attention patterns of the fixed-offset heads (the first one is the head of figure 3)
    this.cards = this.heads.slice(0, this.nCards).map((head) => {
      const material = new THREE.MeshBasicMaterial({ map: textures[head.card], transparent: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...CARD), material);
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3((x * CARD[0]) / 2, (y * CARD[1]) / 2, 0))),
        new THREE.LineBasicMaterial({ color: new THREE.Color(head.colour), transparent: true }));
      mesh.add(edge);
      return { mesh, material, edge };
    });
    this.wH = makeArrow(0.7, 1.7, 4, W_COLOUR.clone());
    this.wLabel = textSprite('hydrophobicity\nvector', '#c23b3b', 3.2, '#ffffff');
    // the copies of w_H, then the outputs of the heads (one for each head; the last ones come in on slide 9 only)
    this.outputs = this.heads.map((head, j) => ({
      arrow: makeArrow(0.45, 1.2, 3, W_COLOUR.clone()),
      colour: new THREE.Color(head.colour),
      local: new THREE.Vector3(head.vector[1], head.vector[0], (j % 2 ? 1 : -1) * (0.35 + 0.1 * (j % 3))), // (sin, cos, a part outside the plane: drawn, not measured)
      label: textSprite(`${head.offset > 0 ? '+' : ''}${head.offset}`, INK, 2.4, '#ffffff'),
    }));
    this.model = makeDiagram('attention head outputs');
    this.ideal = makeDiagram('ideal weight vectors');
    this.idealArrows = data.ideal.map((term) => ({
      arrow: makeArrow(0.3, 0.9, 2.4, 0x8a8a86),
      local: new THREE.Vector3(term.vector[1], term.vector[0], 0),
      label: textSprite(`${term.offset > 0 ? '+' : ''}${term.offset}`, INK, 2.4, '#ffffff'),
    }));
    const sum = (v) => new THREE.Vector3(v[1], v[0], 0);
    const scale = 1.3 / Math.hypot(...data.moment.ideal); // the two sums are drawn at the same scale: the ideal one is 1.3 long
    this.sums = [sum(data.moment.heads).multiplyScalar(scale), sum(data.moment.ideal).multiplyScalar(scale)].map((local) => ({ local, arrow: makeArrow(0.8, 1.9, 4.2, YELLOW) }));
    this.sumLabels = [0, 1].map(() => textSprite('hydrophobic moment', INK, 2.6, '#ffffff'));
    this.group.add(this.seq, ...this.cards.map((c) => c.mesh), this.wH.group, this.wLabel, ...this.outputs.flatMap((o) => [o.arrow.group, o.label]),
      this.model.group, this.ideal.group, ...this.idealArrows.flatMap((a) => [a.arrow.group, a.label]), ...this.sums.map((m) => m.arrow.group), ...this.sumLabels);
  }

  // the pose of card j during the deal: on the pile (t 0), spread as a hand of cards (t 1), stood up as a stack in 3D (t 2)
  cardPose(j, t) {
    const n = this.nCards;
    const pile = { p: new THREE.Vector3(51, 16, -0.05 * j), q: new THREE.Quaternion(), s: 1 };
    const angle = (j - (n - 1) / 2) * 9 * DEG;
    const fan = {
      p: new THREE.Vector3(51 + 62 * Math.sin(angle), 16 - 62 + 62 * Math.cos(angle), 0.08 * j),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -angle)), s: 0.62,
    };
    const stack = { p: new THREE.Vector3(51 + (j - (n - 1) / 2) * 9, 12, 0), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(8 * DEG, -62 * DEG, 0, 'YXZ')), s: 0.62 };
    const [a, b, u] = t <= 1 ? [pile, fan, t] : [fan, stack, t - 1];
    return { p: lerp3(a.p, b.p, u), q: a.q.clone().slerp(b.q, u), s: a.s + u * (b.s - a.s) };
  }

  // the moment plane: tilted under the cards on slide 8 (seen from above, turned a little), facing the camera at the left on slide 9
  planePose(compare) {
    const tilted = new THREE.Quaternion().setFromEuler(new THREE.Euler(-58 * DEG, 22 * DEG, 0, 'YXZ'));
    return { p: lerp3(new THREE.Vector3(51, -14, 0), new THREE.Vector3(-50, -18, 0), compare), q: tilted.slerp(new THREE.Quaternion(), compare) };
  }

  // seconds: since the page loaded (slow floating); elapsed: since the last change of step (the loop of bullet 1 starts again at each visit)
  apply(s, seconds, elapsed) {
    this.group.position.set(...s.pos);
    this.group.visible = s.opacity > 0.005;
    if (!this.group.visible) return;
    const o = s.opacity;

    // bullet 1: the sequence and its looping arrows (time-driven, the same at each visit of the step)
    this.seq.position.set(51, -30, 0);
    this.seq.visible = s.seq > 0.005;
    if (this.seq.visible) {
      this.balls.material.opacity = o * s.seq;
      this.letters.forEach((sprite) => { sprite.material.opacity = o * s.seq; });
      const n = this.loops.length;
      const life = LOOP.grow + LOOP.hold;
      const cycle = (n - 1) * LOOP.gap + life + LOOP.fade + LOOP.rest;
      const t = elapsed % cycle;
      const matrix = new THREE.Matrix4();
      const pulse = new Array(this.seqLength).fill(1);
      this.loops.forEach((loop, k) => {
        const grow = clamp((t - k * LOOP.gap) / LOOP.grow);
        const out = 1 - phase(t, k * LOOP.gap + life, k * LOOP.gap + life + LOOP.fade);
        const shown = grow > 0 && out > 0;
        loop.tube.visible = shown;
        loop.tip.visible = shown;
        if (!shown) return;
        loop.material.opacity = o * s.seq * out;
        loop.tube.geometry.setDrawRange(0, Math.floor((grow * loop.count) / 6) * 6);
        const at = loop.curve.getPoint(Math.max(grow, 0.02));
        loop.tip.position.copy(at);
        loop.tip.quaternion.setFromUnitVectors(Y, loop.curve.getTangent(Math.max(grow, 0.02)));
        if (grow >= 1) pulse[k] = Math.max(pulse[k], 1 + 0.25 * (1 - clamp((t - k * LOOP.gap - LOOP.grow) / 0.3))); // the residue that receives
        if (grow < 1) pulse[k + OFFSET] = 1.18; // the residue that sends
      });
      // the interval: under residues k .. k + 5 of the newest arrow; a quick snap (0.1 s) from one place to the next; it fades with the wave
      const newest = Math.min(Math.max(Math.floor(t / LOOP.gap), 0), n - 1);
      const middle = (k) => (this.ballAt[k].x + this.ballAt[k + OFFSET].x) / 2;
      const snap = newest > 0 ? smooth((t - newest * LOOP.gap) / 0.1) : 1;
      this.interval.position.set(newest > 0 ? middle(newest - 1) + snap * (middle(newest) - middle(newest - 1)) : middle(0), -(BALL + 2.6), 0);
      const shownFor = phase(t, 0, 0.08) * (1 - phase(t, (n - 1) * LOOP.gap + life, (n - 1) * LOOP.gap + life + LOOP.fade));
      this.intervalMaterial.opacity = o * s.seq * shownFor;
      this.intervalLabel.material.opacity = o * s.seq * shownFor;
      this.interval.visible = shownFor > 0.005;
      for (let k = 0; k < this.seqLength; k += 1) this.balls.setMatrixAt(k, matrix.makeScale(pulse[k], pulse[k], pulse[k]).setPosition(this.ballAt[k]));
      this.balls.instanceMatrix.needsUpdate = true;
    }

    // the cards: card 0 alone (bullet 1), then the deal (bullet 3), gone with the drop (bullet 4)
    const dealCards = phase(s.deal, 0.12, 0.32) + phase(s.deal, 0.32, 0.52);
    const cardsOut = 1 - phase(s.drop, 0, 0.25);
    this.cards.forEach((card, j) => {
      const pose = this.cardPose(j, dealCards);
      card.mesh.position.copy(pose.p);
      card.mesh.quaternion.copy(pose.q);
      card.mesh.scale.setScalar(pose.s);
      let opacity = j === 0 ? Math.max(s.card0, phase(s.deal, 0, 0.1)) : clamp((s.deal - 0.12) / 0.04);
      opacity *= cardsOut * o;
      card.material.opacity = opacity;
      card.edge.material.opacity = opacity;
      card.mesh.visible = opacity > 0.005;
    });

    // w_H: appears, wiggles and settles on its fitted direction (bullet 2); goes down (bullet 3) and is copied into the cards
    const target = new THREE.Vector3(...s.wDir).normalize();
    // the fit looks like an optimisation: slow, smooth turns around the best direction, smaller and smaller until it settles (about 2 s);
    // the movement follows the key, so it is the same at each visit
    const time = s.fit * 3.6;
    const wobble = (1 - phase(s.fit, 0.2, 0.82)) ** 1.5;
    const search = new THREE.Vector3(Math.sin(2.4 * time + 0.4), Math.cos(1.9 * time + 1.1), 0.6 * Math.sin(1.5 * time + 2.0));
    const dir = target.clone().add(search.multiplyScalar(0.9 * wobble)).normalize();
    const grown = phase(s.fit, 0.08, 0.2);
    const copying = phase(s.deal, 0.52, 0.56);
    this.wH.material.opacity = o * s.wVis * grown * (1 - copying);
    placeArrow(this.wH, new THREE.Vector3(...s.wPos), dir.clone().multiplyScalar(s.wLen * grown));
    this.wLabel.visible = this.wH.group.visible;
    this.wLabel.material.opacity = this.wH.material.opacity * (1 - phase(s.deal, 0.45, 0.52));
    const tipAt = new THREE.Vector3(...s.wPos).add(dir.clone().multiplyScalar(s.wLen * grown));
    this.wLabel.position.copy(tipAt).add(new THREE.Vector3(2 + this.wLabel.scale.x / 2, 2.5, 0));

    // the outputs: copies of w_H under the cards, into the cards, then out of them in the colour of the head, floating in front of the stack;
    // then (drop) their tails go to the centre of the plane and they drop on it (their part outside the plane goes to zero)
    const plane = this.planePose(s.compare);
    const planeScale = UNIT;
    const toWorld = (local) => local.clone().multiplyScalar(planeScale).applyQuaternion(plane.q);
    this.outputs.forEach((output, j) => {
      const isCard = j < this.nCards;
      const { arrow } = output;
      let tail;
      let vector;
      let colourMix = 0;
      let opacity = 0;
      if (isCard && s.deal > 0.52) {
        const slot = this.cardPose(j, 2);
        const below = slot.p.clone().add(new THREE.Vector3(0, -20, 0));
        const copy = phase(s.deal, 0.52, 0.6);
        const into = phase(s.deal, 0.6, 0.78);
        const outOf = phase(s.deal, 0.78, 1);
        const start = new THREE.Vector3(...s.wPos);
        // above the cards, in empty space; a slow, small up-down movement, with a different rate and phase for each vector
        const floatAt = slot.p.clone().add(new THREE.Vector3(0, 19 + 0.8 * Math.sin((0.55 + 0.11 * ((j * 3) % 5)) * seconds + 1.7 * j), 4));
        const final = toWorld(new THREE.Vector3(output.local.x, output.local.y, output.local.z));
        if (outOf <= 0) {
          tail = lerp3(lerp3(start, below, copy), slot.p, into);
          const along = lerp3(new THREE.Vector3(s.wLen, 0, 0), new THREE.Vector3(0, 10, 0), copy);
          vector = along.multiplyScalar(1 - into);
        } else {
          tail = lerp3(slot.p, floatAt, outOf);
          vector = lerp3(new THREE.Vector3(0, 0.1, 0), final.multiplyScalar(0.55), outOf); // shorter while they float (full length on the plane)
          colourMix = outOf;
        }
        opacity = o * copy;
        // the drop: the tail goes to the centre of the plane, then the vector loses its part outside the plane, one vector after the other
        const gather = phase(s.drop, 0.25, 0.55);
        const flat = phase(s.drop, 0.55 + 0.045 * j, 0.7 + 0.045 * j);
        if (s.drop > 0) {
          tail = lerp3(tail, plane.p, gather);
          vector = toWorld(new THREE.Vector3(output.local.x, output.local.y, output.local.z * (1 - flat)));
          colourMix = 1;
        }
      } else if (!isCard) { // the heads without a card: they come in quietly on slide 9, already on the plane
        tail = plane.p.clone();
        vector = toWorld(new THREE.Vector3(output.local.x, output.local.y, 0));
        colourMix = 1;
        opacity = o * phase(s.compare, 0.3, 0.9);
      }
      arrow.material.opacity = opacity;
      if (opacity <= 0.005) { arrow.group.visible = false; output.label.visible = false; return; }
      arrow.material.color.lerpColors(W_COLOUR, output.colour, colourMix);
      placeArrow(arrow, tail, vector);
      // the offset of each head, at the tip of its output, on slide 9
      const labelled = phase(s.compare, 0.6, 1);
      output.label.visible = labelled > 0.005;
      output.label.material.opacity = o * labelled;
      if (labelled > 0) output.label.position.copy(tail).add(vector.clone().multiplyScalar(1 + 3.2 / Math.max(vector.length(), 1e-3))).setZ(1);
    });

    // the two diagrams
    this.model.group.position.copy(plane.p);
    this.model.group.quaternion.copy(plane.q);
    this.model.setOpacity(o * phase(s.drop, 0.1, 0.35));
    this.model.group.children.at(-1).visible = s.compare > 0.5; // the title of the left diagram, on slide 9 only
    this.model.group.children.at(-1).material.opacity = o * phase(s.compare, 0.6, 1);
    const idealAt = new THREE.Vector3(50, -18, 0);
    const emerge = phase(s.compare, 0.35, 0.95);
    this.ideal.group.position.copy(idealAt);
    this.ideal.group.scale.setScalar(Math.max(emerge, 1e-3));
    this.ideal.setOpacity(o * emerge);
    this.idealArrows.forEach((ideal, k) => {
      const grow = phase(s.compare, 0.55 + 0.03 * k, 0.75 + 0.03 * k);
      ideal.arrow.material.opacity = o * grow;
      placeArrow(ideal.arrow, idealAt, ideal.local.clone().multiplyScalar(UNIT * grow));
      ideal.label.visible = grow > 0.005;
      ideal.label.material.opacity = o * grow;
      ideal.label.position.copy(idealAt).add(ideal.local.clone().multiplyScalar(UNIT + 3.4)).setZ(1);
    });

    // the hydrophobic moment of one residue of the helix: the sum of the head outputs (left) and of the ideal vectors (right)
    [[plane.p, plane.q], [idealAt, new THREE.Quaternion()]].forEach(([at, q], k) => {
      const m = this.sums[k];
      m.arrow.material.opacity = o * s.moments;
      const vector = m.local.clone().multiplyScalar(UNIT * s.moments).applyQuaternion(q);
      placeArrow(m.arrow, at.clone().add(new THREE.Vector3(0, 0, 1.5)), vector);
      const label = this.sumLabels[k];
      label.visible = s.moments > 0.005;
      label.material.opacity = o * s.moments;
      const side = new THREE.Vector3(-vector.y, vector.x, 0).normalize();
      label.position.copy(at).add(vector.clone().multiplyScalar(0.55)).add(side.multiplyScalar(3 + label.scale.x / 2)).setZ(3);
    });
  }
}
