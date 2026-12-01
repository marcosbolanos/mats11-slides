// The "Steering Helix Face Angle" slide (actor `steer`, data from public/models/steering.json, made by tools/export_steering.py): the helix
// face angle PCA of paper figure 1 in faded grey, the ellipse fitted to it (point ~ c + cos(t) A + sin(t) B), and a red sphere that moves
// along the ellipse, with the label of its angle (theta = 0: the buried direction, as the label of the paper).
// The sphere moves in two ways: first erratically (jumps to other angles, stops, jumps again, as if a person plays with it); with `swing`,
// back and forth between 0 and 180 degrees. Its angle is in `this.angle` (degrees), for the probability plot of the slide (src/steerplot.js).
//
// Keys of its state (src/scenes.js): pos; scale (the cloud has a radius of about 1); opacity; tilt (degrees around the horizontal axis);
// rock (amplitude of a slow back-and-forth turn, degrees); swing (0 = erratic, 1 = back and forth).
import * as THREE from 'three';

const DEG = Math.PI / 180;
const RED = 0xd43d3d;
const LABEL_HEIGHT = 4.4; // angstrom (the label is outside the scaled group: the same size when the cloud is small)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180; // degrees in [-180, 180)
const turnTo = (a, b) => wrap(b - a); // the short way from angle a to angle b

// a small deterministic random generator (the same erratic path at each visit)
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the angle label: a sprite whose text changes with the angle
function angleLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set((LABEL_HEIGHT * canvas.width) / canvas.height, LABEL_HEIGHT, 1);
  sprite.renderOrder = 10;
  let shown = null;
  sprite.userData.set = (degrees) => {
    const text = `θ = ${Math.round(degrees)}°`.replace('-', '−');
    if (text === shown) return;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(255, 255, 255, 0.9)';
    context.beginPath();
    context.roundRect(0, 6, canvas.width, canvas.height - 12, 36);
    context.fill();
    context.font = '500 84px Nunito, system-ui, sans-serif';
    context.fillStyle = '#c23131';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, 68);
    texture.needsUpdate = true;
    shown = text;
  };
  return sprite;
}

export class SteerActor {
  constructor(data) {
    this.kind = 'steer';
    this.turned = 0;
    this.angle = 0;
    const [c, A, B] = data.pca.ellipse;
    this.at = (degrees) => { // the point of the ellipse at an angle
      const t = degrees * DEG;
      return new THREE.Vector3(c[0] + Math.cos(t) * A[0] + Math.sin(t) * B[0], c[1] + Math.cos(t) * A[1] + Math.sin(t) * B[1], c[2] + Math.cos(t) * A[2] + Math.sin(t) * B[2]);
    };
    this.centre = new THREE.Vector3(...c);
    this.group = new THREE.Group();
    this.orient = new THREE.Group();
    this.group.add(this.orient);
    // the bins of figure 1c: grey and very transparent, so that the ellipse shows through them
    const points = data.pca.points;
    this.points = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.6, transparent: true, depthWrite: false }), points.length);
    this.points.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    points.forEach((p, i) => this.points.setMatrixAt(i, matrix.makeTranslation(p[0], p[1], p[2])));
    // the ellipse: a very thin red tube
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 180 }, (_, i) => this.at(i * 2)), true);
    this.ellipse = new THREE.Mesh(new THREE.TubeGeometry(curve, 360, 0.007, 6, true), new THREE.MeshBasicMaterial({ color: RED, transparent: true }));
    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(0.065, 24, 16), new THREE.MeshStandardMaterial({ color: RED, roughness: 0.35, transparent: true }));
    // with `eh`, the sphere takes the colour of E[H] at its angle (the scale of paper figure 4, as the swatch of src/steerplot.js)
    const r = data.residue;
    this.red = new THREE.Color(RED);
    this.scale = r.scale.map((c) => new THREE.Color(c));
    this.ehAt = (degrees) => { // E[H] at an angle: linear between the two nearest targets
      const step = r.targets[1] - r.targets[0];
      const u = ((((degrees - r.targets[0]) % 360) + 360) % 360) / step;
      const k0 = Math.floor(u) % r.targets.length;
      const w = u - Math.floor(u);
      return r.eh[k0] + w * (r.eh[(k0 + 1) % r.targets.length] - r.eh[k0]);
    };
    this.colourOf = (eh) => { // continuous along the 21 colours of the scale, from -limit to +limit
      const u = Math.min(Math.max((eh + r.limit) / (2 * r.limit), 0), 1) * (this.scale.length - 1);
      const k = Math.min(Math.floor(u), this.scale.length - 2);
      return this.scale[k].clone().lerp(this.scale[k + 1], u - k);
    };
    this.orient.add(this.points, this.ellipse, this.sphere);
    this.label = angleLabel();
    this.group.add(this.label); // its place is set in world units, see apply

    // the erratic path: jumps to angles at least 40 degrees away, with irregular move and stop times
    const next = random(11);
    this.path = [];
    let from = 25;
    let time = 0;
    for (let k = 0; k < 120; k += 1) {
      const hold = 0.25 + 1.2 * next();
      const move = 0.3 + 0.8 * next();
      const to = wrap(from + (next() < 0.5 ? -1 : 1) * (40 + 140 * next()));
      this.path.push({ start: time + hold, move, from, to });
      time += hold + move;
      from = to;
    }
  }

  // the angle (degrees) at a time since the step started: erratic, or back and forth (0 -> 180 in 1 s, a stop of 0.5 s, back in 1 s, a stop)
  erratic(t) {
    let angle = this.path[0].from;
    for (const jump of this.path) {
      if (t < jump.start) break;
      angle = jump.from + turnTo(jump.from, jump.to) * ease(Math.min((t - jump.start) / jump.move, 1));
    }
    return wrap(angle);
  }

  static swingAngle(t) {
    const u = t % 3;
    if (u < 1) return 180 * ease(u);
    if (u < 1.5) return 180;
    if (u < 2.5) return 180 * (1 - ease(u - 1.5));
    return 0;
  }

  // seconds: since the page loaded (the slow turn); elapsed: since the last change of step
  apply(s, seconds, elapsed, period) {
    this.group.position.set(...s.pos);
    this.group.scale.setScalar(1);
    this.orient.scale.setScalar(s.scale);
    this.orient.rotation.set(s.tilt * DEG, s.rock * Math.sin((2 * Math.PI * seconds) / period) * DEG, 0);
    this.group.visible = s.opacity > 0.005;
    const a = this.erratic(elapsed);
    const b = SteerActor.swingAngle(elapsed);
    this.angle = wrap(a + turnTo(a, b) * s.swing);
    if (!this.group.visible) return;
    this.points.material.opacity = 0.16 * s.opacity;
    this.ellipse.material.opacity = 0.85 * s.opacity;
    this.sphere.material.opacity = s.opacity;
    this.sphere.material.color.copy(this.red).lerp(this.colourOf(this.ehAt(this.angle)), s.eh);
    this.sphere.position.copy(this.at(this.angle));
    // the label: beside the sphere, outside the ellipse, at a fixed size
    this.group.updateMatrixWorld(true);
    const sphere = this.sphere.getWorldPosition(new THREE.Vector3()).sub(this.group.position);
    const centre = this.orient.localToWorld(this.centre.clone()).sub(this.group.position);
    const out = sphere.clone().sub(centre).setZ(0).normalize();
    this.label.position.copy(sphere).add(out.multiplyScalar(4 + 0.5 * this.label.scale.x * Math.abs(out.x) + 0.5 * LABEL_HEIGHT * Math.abs(out.y))).setZ(sphere.z + 2);
    this.label.material.opacity = s.opacity;
    this.label.userData.set(this.angle);
  }
}
