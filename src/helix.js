// The toy alpha helix of the "Hydrophobic Moment" slides (actor `helix`, data from public/models/helix_wheel.json, made by
// tools/export_helix.py). The same balls as the chain of slide 3, on an alpha helix (CA atoms: radius 2.3 A, rise 1.5 A, 100 degrees per
// residue). It can turn to a view from the top and change into the helical wheel of paper figure 2 (a spiral, the residue k at radius
// R0 + DR * k), then show the vector of each residue and their sum, the hydrophobic moment.
//
// The keys of its state (src/scenes.js): pos; scale (angstrom on screen per angstrom, in the 3D view); wheelScale (the same, in the wheel);
// opacity; build (the balls come in one by one from the right edge); colour (grey -> hydrophobicity colours); tilt (degrees around the view
// axis, in the 3D view); top (0 = helix axis vertical, 1 = seen from the top); wheel (0 = helix, 1 = wheel); spin; letters (opacity of the
// one-letter codes); arrows (the residue vectors appear one by one, from the centre of the spiral outwards); norm (0 = all the same length,
// black; 1 = length and sign of the hydrophobicity, coloured); sum (the vectors are added one by one to the moment); face (0..1, slide 9: an
// arrow up from the centre (0 degrees), one residue highlighted and the rest dimmed, then a sector shows its helix face angle).
import * as THREE from 'three';

const RISE = 1.5;
const RADIUS = 2.3;
const BALL = 1.5;
const BOND = 0.34;
const R0 = 6.7; // the spiral of the wheel (angstrom): the discs do not overlap
const DR = 0.5;
const UNIT = 3.5; // arrow length (angstrom) of one unit of hydrophobicity, and of the black arrows
const MOMENT_LENGTH = 15; // the drawn length of the full sum (the sum is drawn at this fixed scale, so that it stays inside the wheel)
const GREY = new THREE.Color(0xc9c9c4);
const INK = new THREE.Color(0x2b2b29);
const YELLOW = 0xe0b000;
const clamp = (x) => Math.min(Math.max(x, 0), 1);
// slide 9: the loop of the helix face angle over 3 residues, well away from the arrow up (90 degrees on the wheel) and from each other:
// residue 14 at +130 degrees, residue 8 at -110 degrees and residue 17 at +70 degrees (positive: counterclockwise from the arrow)
const FACE_RESIDUES = [13, 7, 16];
const FACE_LOOP = { build: 1.3, hold: 3, out: 0.3 }; // seconds: the arc and the number build up, they stay, then they fade before the next one
const FACE_COLOUR = 0x6b3fa0; // the purple of the helix face angle in paper figure 3
const smooth = (t) => t * t * (3 - 2 * t);

// a sector from angle `from` over a signed `sweep` (radians), its triangles in order from `from`: a draw range makes it grow from there
function sectorGeometry(r, from, sweep, segments = 96) {
  const points = [0, 0, 0];
  for (let i = 0; i <= segments; i += 1) points.push(r * Math.cos(from + (i / segments) * sweep), r * Math.sin(from + (i / segments) * sweep), 0);
  const index = [];
  for (let i = 1; i <= segments; i += 1) index.push(0, i, i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  return geometry;
}

// a text sprite whose text can change (its canvas is drawn again): for the counting number of the helix face angle
function numberSprite(color, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  sprite.renderOrder = 11;
  let shown = null;
  sprite.userData.set = (text) => {
    if (text === shown) return;
    shown = text;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = '700 96px Nunito, system-ui, sans-serif';
    const width = context.measureText(text).width + 40;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.roundRect((canvas.width - width) / 2, 0, width, canvas.height, 40);
    context.fill();
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, 68);
    texture.needsUpdate = true;
  };
  return sprite;
}

// a text sprite (always faces the camera), `height` (of one line) in the units of its parent; "\n" starts a new line
export function textSprite(text, color, height, background = null) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const font = '500 96px Nunito, system-ui, sans-serif';
  context.font = font;
  const lines = text.split('\n');
  canvas.width = Math.ceil(Math.max(...lines.map((line) => context.measureText(line).width))) + 48;
  canvas.height = 128 * lines.length - 16 * (lines.length - 1);
  context.font = font;
  if (background) { // an opaque box behind the text: the discs and arrows behind it are hidden
    context.fillStyle = background;
    context.beginPath();
    context.roundRect(0, 0, canvas.width, canvas.height, 40);
    context.fill();
  }
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  lines.forEach((line, k) => context.fillText(line, canvas.width / 2, 68 + 112 * k));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  const total = (height * canvas.height) / 128;
  sprite.scale.set((total * canvas.width) / canvas.height, total, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// a flat-lying arrow (shaft and head) that can be placed with any tail, vector and colour
export function makeArrow(radius, headRadius, head, color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 12).translate(0, 0.5, 0), material);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(headRadius, 1, 18).translate(0, 0.5, 0), material);
  const group = new THREE.Group();
  group.add(shaft, tip);
  group.renderOrder = 5;
  return { group, shaft, tip, material, head };
}
export function placeArrow(arrow, tail, vx, vy, thick = 1) {
  const length = Math.hypot(vx, vy);
  arrow.group.visible = length > 0.05;
  if (!arrow.group.visible) return;
  const head = Math.min(arrow.head, 0.45 * length);
  arrow.group.position.copy(tail);
  arrow.group.rotation.set(0, 0, Math.atan2(vy, vx) - Math.PI / 2);
  arrow.group.scale.set(thick, 1, thick);
  arrow.shaft.scale.set(1, Math.max(length - head, 1e-4), 1);
  arrow.tip.position.y = length - head;
  arrow.tip.scale.set(head / arrow.head, head, head / arrow.head);
}

export class HelixActor {
  constructor(data) {
    this.kind = 'helix';
    this.turned = 0;
    const n = data.sequence.length;
    this.n = n;
    this.h = data.hydrophobicity;
    this.colours = data.colours.map((c) => new THREE.Color(c));
    this.dark = this.colours.map((c) => c.clone().multiplyScalar(0.42)); // arrows: a darker shade of the disc colour (as the disc outlines of figure 2)
    this.angles = Array.from({ length: n }, (_, k) => data.turn * k * (Math.PI / 180));
    this.vectors = this.angles.map((a, k) => [UNIT * this.h[k] * Math.cos(a), UNIT * this.h[k] * Math.sin(a)]);
    const total = this.vectors.reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0]);
    this.sumScale = MOMENT_LENGTH / Math.hypot(...total);
    this.prefix = [[0, 0]]; // the drawn sum of the first k vectors
    for (const v of this.vectors) { const p = this.prefix.at(-1); this.prefix.push([p[0] + this.sumScale * v[0], p[1] + this.sumScale * v[1]]); }

    // outer: position, scale, tilt; mid: helix axis up (or toward the camera, from the top); inner: the spin around the helix axis
    this.group = new THREE.Group();
    this.mid = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.mid);
    this.mid.add(this.inner);
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL, 24, 16), new THREE.MeshStandardMaterial({ roughness: 0.45, transparent: true }), n);
    this.bonds = new THREE.InstancedMesh(new THREE.CylinderGeometry(BOND, BOND, 1, 10), new THREE.MeshStandardMaterial({ color: 0xa9a69f, roughness: 0.6, transparent: true }), n - 1);
    this.balls.frustumCulled = false; // the instances move far: the cached bounds would hide them
    this.bonds.frustumCulled = false;
    for (let k = 0; k < n; k += 1) this.balls.setColorAt(k, GREY);
    this.coloured = 0;
    // the spiral line of the wheel (paper figure 2), a little beyond the first and the last residue
    const points = [];
    for (let t = -0.4; t <= n - 0.6; t += 0.05) {
      const a = data.turn * t * (Math.PI / 180);
      points.push(new THREE.Vector3((R0 + DR * t) * Math.cos(a), (R0 + DR * t) * Math.sin(a), 0));
    }
    this.spiral = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 600, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0xcfccc5, roughness: 0.7, transparent: true }));
    this.letters = data.sequence.split('').map((letter, k) => textSprite(letter, data.letterColours[k], 1.7));
    this.arrows = Array.from({ length: n }, () => makeArrow(0.2, 0.6, 1.4, INK.clone()));
    this.ghost = makeArrow(0.2, 0.6, 1.4, INK.clone());
    this.moment = makeArrow(0.45, 1.15, 2.8, YELLOW);
    this.label = textSprite('hydrophobic moment', '#2b2b29', 2.6, '#ffffff');
    this.inner.add(this.balls, this.bonds, this.spiral, ...this.letters, ...this.arrows.map((a) => a.group), this.ghost.group, this.moment.group, this.label);
    // slide 9: the arrow up (0 degrees); for each residue of the loop, a line to it and the sector of its helix face angle (from the arrow to
    // the residue, the short way round), nearly opaque so that it covers the spiral under it, and a number that counts up to its angle
    const from = Math.PI / 2;
    this.faces = FACE_RESIDUES.map((k) => {
      const r = R0 + DR * k - BALL;
      const sweep = ((((this.angles[k] - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; // signed, in (-180, 180] degrees
      const sector = new THREE.Mesh(sectorGeometry(r, from, sweep),
        new THREE.MeshBasicMaterial({ color: 0xe4dcef, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      sector.position.z = BALL + 0.15;
      const points = [];
      for (let i = 0; i <= 96; i += 1) points.push(new THREE.Vector3(0.62 * r * Math.cos(from + (i / 96) * sweep), 0.62 * r * Math.sin(from + (i / 96) * sweep), BALL + 0.3));
      const arc = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 96, 0.28, 8),
        new THREE.MeshStandardMaterial({ color: FACE_COLOUR, roughness: 0.5, transparent: true }));
      const line = makeArrow(0.22, 0.001, 0.001, FACE_COLOUR);
      this.inner.add(sector, arc, line.group);
      return { k, r, sweep, sector, arc, line, sectorCount: sector.geometry.index.count, arcCount: arc.geometry.index.count };
    });
    this.zeroArrow = makeArrow(0.4, 1.1, 2.6, INK.clone());
    this.zeroLabel = textSprite('0°', '#2b2b29', 2.4, '#ffffff');
    this.faceNumber = numberSprite('#6b3fa0', 2.8);
    this.faceStart = null;
    this.inner.add(this.zeroArrow.group, this.zeroLabel, this.faceNumber);
  }

  // the place of residue k: on the helix (wheel 0) or on the spiral of the wheel (wheel 1)
  // In the second half of the turn to the top view, the helix also becomes shorter: else the perspective makes a tunnel, not a circle
  place(k, wheel, top) {
    const r = RADIUS + wheel * (R0 + DR * k - RADIUS);
    const z = (1 - wheel) * (1 - 0.8 * smooth(clamp((top - 0.5) / 0.5))) * RISE * (k - (this.n - 1) / 2);
    return new THREE.Vector3(r * Math.cos(this.angles[k]), r * Math.sin(this.angles[k]), z);
  }

  // seconds: the clock of the page (the loop of slide 9 starts when its arrow up is in place)
  apply(s, rightEdge, seconds = 0) {
    const scale = s.scale + s.wheel * (s.wheelScale - s.scale);
    this.group.position.set(...s.pos);
    this.group.scale.setScalar(scale);
    this.group.rotation.set(0, 0, s.tilt * (1 - s.top) * (Math.PI / 180));
    this.mid.rotation.set(-(Math.PI / 2) * (1 - s.top), 0, 0);
    this.inner.rotation.set(0, 0, this.turned);
    this.group.visible = s.opacity > 0.005;
    if (!this.group.visible) return;
    this.group.updateMatrixWorld(true);
    this.balls.material.opacity = s.opacity;
    this.bonds.material.opacity = s.opacity * (1 - s.wheel);
    this.spiral.material.opacity = s.opacity * clamp((s.wheel - 0.6) / 0.4);
    this.spiral.visible = s.wheel > 0.6;

    // the balls: each comes in from beyond the right edge of the screen (a point in world space, here in the turning frame of the helix)
    const start = this.inner.worldToLocal(new THREE.Vector3(rightEdge, s.pos[1], s.pos[2]));
    const matrix = new THREE.Matrix4();
    const centres = [];
    const placed = [];
    for (let k = 0; k < this.n; k += 1) {
      const local = clamp((s.build * (this.n + 2) - k) / 2);
      const e = 1 - (1 - local) ** 3;
      const p = start.clone().lerp(this.place(k, s.wheel, s.top), e);
      centres.push(p);
      placed.push(local);
      const size = local > 0 ? 1 : 1e-6;
      this.balls.setMatrixAt(k, matrix.makeScale(size, size, size).setPosition(p));
    }
    this.balls.instanceMatrix.needsUpdate = true;
    const up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < this.n - 1; k += 1) {
      const a = centres[k];
      const b = centres[k + 1];
      const on = placed[k] >= 1 && placed[k + 1] >= 1 && s.wheel < 0.999;
      const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
      matrix.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, on ? a.distanceTo(b) : 1e-6, 1));
      this.bonds.setMatrixAt(k, matrix);
    }
    this.bonds.instanceMatrix.needsUpdate = true;
    // slide 9: the loop of the helix face angle. It starts when the arrow up is in place (face 1); each visit starts from the first residue
    if (s.face >= 0.999) { if (this.faceStart === null) this.faceStart = seconds; } else this.faceStart = null;
    const period = FACE_LOOP.build + FACE_LOOP.hold;
    const loopTime = this.faceStart === null ? -1 : seconds - this.faceStart;
    const faceIndex = loopTime < 0 ? -1 : Math.floor(loopTime / period) % FACE_RESIDUES.length;
    const highlighted = faceIndex < 0 ? -1 : FACE_RESIDUES[faceIndex];
    // the residue of the loop stays, the others are dimmed (lighter balls, letters and spiral)
    const dim = 0.72 * smooth(clamp((s.face - 0.5) / 0.5));
    const white = new THREE.Color(0xffffff);
    if (Math.abs(s.colour - this.coloured) > 1e-3 || Math.abs(dim - (this.dimmed ?? 0)) > 1e-3 || highlighted !== this.highlightedFace) {
      for (let k = 0; k < this.n; k += 1) {
        const c = new THREE.Color().lerpColors(GREY, this.colours[k], s.colour);
        this.balls.setColorAt(k, k === highlighted ? c : c.lerp(white, dim));
      }
      this.balls.instanceColor.needsUpdate = true;
      this.coloured = s.colour;
      this.dimmed = dim;
      this.highlightedFace = highlighted;
    }
    if (highlighted >= 0 && dim > 0) { // the highlighted residue is a little larger
      const size = 1 + 0.25 * dim / 0.72;
      this.balls.setMatrixAt(highlighted, matrix.makeScale(size, size, size).setPosition(centres[highlighted]));
      this.balls.instanceMatrix.needsUpdate = true;
    }
    this.spiral.material.opacity *= 1 - 0.8 * dim;
    this.letters.forEach((sprite, k) => {
      sprite.visible = s.letters > 0.005;
      sprite.material.opacity = s.opacity * s.letters * (k === highlighted ? 1 : 1 - dim);
      sprite.position.set(centres[k].x, centres[k].y, centres[k].z + BALL + 0.1);
    });

    // the residue vectors: from the centre of each disc, along its direction on the helix
    const u = s.sum * this.n; // the vectors added so far (and the fraction of the one being added)
    const current = Math.min(Math.floor(u), this.n);
    const phase = u - current;
    this.arrows.forEach((arrow, k) => {
      const grow = smooth(clamp((s.arrows * (this.n + 2) - k) / 2));
      if (grow <= 0) { arrow.group.visible = false; return; }
      const length = UNIT * grow * (1 + s.norm * (this.h[k] - 1)); // passes through zero when the hydrophobicity is negative
      const highlighted = s.sum > 0 && k === current && current < this.n;
      arrow.material.color.lerpColors(INK, this.dark[k], s.norm);
      arrow.material.opacity = s.opacity * (highlighted ? 1 : 1 - 0.65 * clamp(u));
      const tail = new THREE.Vector3(centres[k].x, centres[k].y, centres[k].z); // in the ball: the vector comes out of it
      placeArrow(arrow, tail, length * Math.cos(this.angles[k]), length * Math.sin(this.angles[k]), highlighted ? 1.8 : 1);
    });

    // the sum: the highlighted vector moves to the tip of the moment, at the drawing scale of the moment, then the moment takes it in
    if (s.sum > 0.0005) {
      const before = this.prefix[current];
      const v = this.vectors[Math.min(current, this.n - 1)];
      const take = current < this.n ? smooth(clamp((phase - 0.45) / 0.55)) : 0;
      const tip = [before[0] + take * this.sumScale * v[0], before[1] + take * this.sumScale * v[1]];
      if (current < this.n && phase < 0.6) {
        const q = smooth(phase / 0.6);
        const from = centres[current];
        const tail = new THREE.Vector3(from.x + q * (before[0] - from.x), from.y + q * (before[1] - from.y), BALL + 0.9);
        const f = 1 + q * (this.sumScale - 1);
        this.ghost.material.color.copy(this.dark[current]);
        this.ghost.material.opacity = s.opacity;
        placeArrow(this.ghost, tail, f * v[0], f * v[1], 1.4);
      } else this.ghost.group.visible = false;
      this.moment.material.opacity = s.opacity;
      placeArrow(this.moment, new THREE.Vector3(0, 0, BALL + 0.6), tip[0], tip[1]);
      const length = Math.hypot(...tip);
      this.label.visible = length > 1;
      this.label.material.opacity = s.opacity * clamp(length / 4);
      if (this.label.visible) { // beside the middle of the moment, on its left side, with a gap of 2.5 A to the arrow
        const side = [-tip[1] / length, tip[0] / length];
        const gap = 2.5 + 0.5 * (this.label.scale.x * Math.abs(side[0]) + this.label.scale.y * Math.abs(side[1]));
        this.label.position.set(tip[0] / 2 + gap * side[0], tip[1] / 2 + gap * side[1], BALL + 1.2);
      }
    } else {
      this.ghost.group.visible = false;
      this.moment.group.visible = false;
      this.label.visible = false;
    }
    this.applyFace(s, centres, faceIndex, loopTime < 0 ? -1 : loopTime % period);
  }

  // slide 9: the arrow up grows (face 0..0.5) and the wheel is dimmed (0.5..1); then the loop: for the residue `current`, its line, the arc
  // and the sector build up in FACE_LOOP.build seconds while the number counts up to its angle, they stay, then they fade
  applyFace(s, centres, current, u) {
    const grow = smooth(clamp(s.face / 0.5));
    const top = R0 + DR * (this.n - 1) + 3;
    this.zeroArrow.material.opacity = s.opacity * Math.min(1, grow * 3);
    placeArrow(this.zeroArrow, new THREE.Vector3(0, 0, BALL + 0.45), 0, top * grow);
    this.zeroLabel.visible = grow > 0.9;
    this.zeroLabel.material.opacity = s.opacity * clamp((grow - 0.9) * 10);
    this.zeroLabel.position.set(0, top + 2.4, BALL + 0.6);
    const built = smooth(clamp(u / FACE_LOOP.build));
    const out = 1 - smooth(clamp((u - (FACE_LOOP.build + FACE_LOOP.hold - FACE_LOOP.out)) / FACE_LOOP.out));
    this.faces.forEach((face, i) => {
      const on = i === current && built > 0.001;
      face.sector.visible = on;
      face.arc.visible = on;
      if (!on) { face.line.group.visible = false; return; }
      face.sector.material.opacity = 0.9 * s.opacity * out;
      face.arc.material.opacity = s.opacity * out;
      face.sector.geometry.setDrawRange(0, Math.floor((built * face.sectorCount) / 3) * 3);
      face.arc.geometry.setDrawRange(0, Math.floor((built * face.arcCount) / 6) * 6);
      const p = centres[face.k];
      face.line.material.opacity = s.opacity * out * smooth(clamp(u / 0.25));
      placeArrow(face.line, new THREE.Vector3(0, 0, BALL + 0.4), p.x, p.y);
    });
    const face = this.faces[current];
    this.faceNumber.visible = !!face && built > 0.001;
    if (!this.faceNumber.visible) return;
    const angle = (face.sweep * 180) / Math.PI; // signed degrees, counterclockwise positive
    this.faceNumber.userData.set(`${Math.round(built * angle)}°`.replace('-', '\u2212'));
    this.faceNumber.material.opacity = s.opacity * out;
    // just outside the arc line (still inside the sector), at the middle of the part already drawn: away from the arrow up
    const middle = Math.PI / 2 + (built * face.sweep) / 2;
    const at = 0.62 * face.r + 3.2;
    this.faceNumber.position.set(at * Math.cos(middle), at * Math.sin(middle), BALL + 1);
  }
}
