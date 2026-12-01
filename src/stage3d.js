// One persistent WebGL canvas behind all slides, with four actors: two copies of the figure 1 protein and the two PCA clouds. The canvas moves
// smoothly between the 3D states of src/scenes.js. If WebGL is not available, or the context is lost during the talk, `onFail` runs and
// the slides show their fallback images.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ActsActor, CircuitActor } from './circuit.js';
import { CloudActor } from './cloud.js';
import { HelixActor, textSprite } from './helix.js';
import { SteerActor } from './steer.js';
import {
  ARROWS_SECONDS, BUILD_SECONDS, cubicBezier, FADE_BEZIER, FADE_SECONDS, FOLD_SECONDS, interpolate, OPACITY_KEYS, scene as sceneState, SUM_SECONDS,
  TRANSITION_SECONDS, WHEEL_SECONDS, AVERAGE_SECONDS, PROJECT_SECONDS, FIT_SECONDS, DEAL_SECONDS, DROP_SECONDS, COMPARE_SECONDS, FACE_SECONDS,
} from './scenes.js';

const fadeEase = cubicBezier(FADE_BEZIER); // the timing of the slide fade of reveal.js

const INK = 0x2b2b29;
const BURIED_BLUE = 0x2a78d6; // slide 9: the buried side
// the toy protein of slide 3: 24 amino acids, 6 of them hydrophobic (spread along the chain)
const CHAIN_LENGTH = 24;
const HYDROPHOBIC = [2, 6, 10, 14, 18, 21];
const CHAIN_GREY = new THREE.Color(0xc9c9c4);
const CHAIN_YELLOW = new THREE.Color(0xe0b000); // yellow = hydrophobic (the colour rule of the paper notebooks)
const RING = 0x8a8a86;
const DEG = Math.PI / 180;
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// an actor is shown when one of its opacities is above zero
const OPACITIES = ['helix', 'protein', 'momentArrow', 'buriedArrow', 'ring', 'counted', 'side', 'opacity'];
const shown = (actor) => Object.entries(actor).some(([key, value]) => OPACITIES.includes(key) && value > 0.005);
// the same actor with all its opacities at zero (a fade keeps its place, colours and size)
const faded = (actor) => Object.fromEntries(Object.entries(structuredClone(actor)).map(([key, value]) => [key, OPACITIES.includes(key) ? 0 : value]));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// the GLB stores the vertex colours as normalized 8-bit sRGB values: read them as 0..1 floats, converted to linear RGB
function linearColours(geometry) {
  const attribute = geometry.getAttribute('color');
  const out = new Float32Array(attribute.count * 4);
  for (let i = 0; i < attribute.count; i += 1) {
    out[4 * i] = srgbToLinear(attribute.getX(i));
    out[4 * i + 1] = srgbToLinear(attribute.getY(i));
    out[4 * i + 2] = srgbToLinear(attribute.getZ(i));
    out[4 * i + 3] = attribute.itemSize > 3 ? attribute.getW(i) : 1;
  }
  return out;
}

// a solid arrow (shaft and head) from origin along direction, as in figure 1
function makeArrow({ origin, direction, length }) {
  const material = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.5, transparent: true });
  const group = new THREE.Group();
  const headLength = 2.6;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, length - headLength, 16), material);
  shaft.position.y = (length - headLength) / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(1.25, headLength, 20), material);
  head.position.y = length - headLength / 2;
  group.add(shaft, head);
  group.position.set(...origin);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...direction).normalize());
  group.userData.material = material;
  return group;
}

// the 15 angstrom circle: a dashed circle that always faces the camera (like the dotted circle of figure 1)
function makeRing({ centre, radius }) {
  const points = [];
  for (let i = 0; i <= 128; i += 1) points.push(new THREE.Vector3(radius * Math.cos((i / 128) * 2 * Math.PI), radius * Math.sin((i / 128) * 2 * Math.PI), 0));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineDashedMaterial({ color: RING, dashSize: 1.4, gapSize: 1.1, transparent: true }));
  line.computeLineDistances();
  const group = new THREE.Group();
  group.position.set(...centre);
  group.add(line);
  group.userData.material = line.material;
  return group;
}

export class Stage3D {
  constructor(holder, { width, height, onFail }) {
    this.holder = holder;
    this.onFail = onFail;
    this.size = [width, height];
    this.ready = false;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setSize(width, height, true);
    const canvas = this.renderer.domElement;
    holder.appendChild(canvas);
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.fail('WebGL context lost'); });

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, width / height, 1, 3000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbbb, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(60, 80, 100);
    this.scene.add(sun);

    this.current = sceneState('none');
    this.from = this.current;
    this.to = this.current;
    this.started = 0;
    this.start = performance.now();
    this.last = this.start;
  }

  static supported() {
    try {
      const canvas = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
    } catch {
      return false;
    }
  }

  async load(base = './models/') {
    const [gltf, extras, pca, helix, cloud, circuit, steering] = await Promise.all([
      new GLTFLoader().loadAsync(`${base}protein.glb`),
      fetch(`${base}protein_extras.json`).then((response) => response.json()),
      fetch(`${base}pca.json`).then((response) => response.json()),
      fetch(`${base}helix_wheel.json`).then((response) => response.json()),
      fetch(`${base}cloud.json`).then((response) => response.json()),
      fetch(`${base}circuit.json`).then((response) => response.json()),
      fetch(`${base}steering.json`).then((response) => response.json()),
      document.fonts.load('500 96px Nunito').catch(() => null), // the letters of the helix are drawn with the slide font
    ]);
    const meshes = {};
    gltf.scene.traverse((node) => { if (node.isMesh) meshes[node.name] = node; });
    this.helixColours = [linearColours(meshes.helix_angle.geometry), linearColours(meshes.helix_moment.geometry)];
    this.actors = {
      proteinA: this.makeProtein(meshes, extras),
      proteinB: this.makeProtein(meshes, extras),
      pcaMoment: this.makePca(pca.moment),
      pcaAngle: this.makePca(pca.angle),
      chain: this.makeChain(),
      helix: new HelixActor(helix),
      cloud: new CloudActor(cloud),
      acts: new ActsActor(circuit.activations),
      circuit: new CircuitActor(circuit, await this.cardTextures(circuit.heads), helix),
      steer: new SteerActor(steering),
    };
    for (const actor of Object.values(this.actors)) this.scene.add(actor.group);
    this.ready = true;
    this.goTo(this.to.name ?? 'none', false);
    this.loop();
  }

  // one copy of the protein: outer group (position, scale, turn), inner group (shift: turn around the helix or the protein centre)
  makeProtein(meshes, extras) {
    const geometry = meshes.helix_angle.geometry.clone();
    geometry.setAttribute('color', new THREE.BufferAttribute(this.helixColours[0].slice(), 4));
    const helix = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, transparent: true }));
    const protein = new THREE.Mesh(meshes.protein.geometry,
      new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.8, transparent: true, depthWrite: false }));
    const momentArrow = makeArrow(extras.momentArrow);
    const buriedArrow = makeArrow(extras.buriedArrow);
    const ring = makeRing(extras.sphere);
    const centre = new THREE.Box3().setFromObject(new THREE.Group().add(helix.clone(), protein.clone())).getCenter(new THREE.Vector3());
    // slide 9: the CA of the middle residue (ink) and the CA atoms of its buried side (blue: the atoms in the mean of the label), and a blue
    // arrow from the axis point along the buried direction, with its name
    const counted = new THREE.Group();
    const countedMaterial = new THREE.MeshStandardMaterial({ color: BURIED_BLUE, roughness: 0.4, transparent: true });
    const residueMaterial = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.4, transparent: true });
    for (const p of extras.buried.counted) counted.add(new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), countedMaterial).translateX(p[0]).translateY(p[1]).translateZ(p[2]));
    counted.add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 18, 14), residueMaterial).translateX(extras.buried.residueCA[0]).translateY(extras.buried.residueCA[1]).translateZ(extras.buried.residueCA[2]));
    counted.userData.materials = [countedMaterial, residueMaterial];
    const side = makeArrow({ ...extras.buriedArrow, length: 13 });
    side.userData.material.color.set(BURIED_BLUE);
    const sideLabel = textSprite('buried side', '#2a78d6', 2.6, '#ffffff');
    const tip = new THREE.Vector3(...extras.buriedArrow.origin).addScaledVector(new THREE.Vector3(...extras.buriedArrow.direction), 13 + 3.5);
    sideLabel.position.copy(tip).add(new THREE.Vector3(0, 2.5, 0));
    const inner = new THREE.Group();
    inner.add(helix, protein, momentArrow, buriedArrow, ring, counted, side, sideLabel);
    const group = new THREE.Group();
    group.add(inner);
    return { kind: 'protein', group, inner, helix, protein, momentArrow, buriedArrow, ring, counted, side, sideLabel, centre, mixed: 0, turned: 0 };
  }

  makePca({ points, colors }) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true }), points.length);
    const matrix = new THREE.Matrix4();
    points.forEach((p, i) => {
      mesh.setMatrixAt(i, matrix.makeTranslation(p[0], p[1], p[2]));
      mesh.setColorAt(i, new THREE.Color().setRGB(...colors[i], THREE.SRGBColorSpace));
    });
    const group = new THREE.Group();
    group.add(mesh);
    return { kind: 'pca', group, mesh, turned: 0 };
  }

  // The folding path of the toy chain: a small deterministic simulation from the straight line (bonds of length 1 kept, balls repel each
  // other, the hydrophobic balls are pulled toward a point at the left side of the fold, all balls weakly toward the centre). The frames
  // are recorded and re-centred; during the transition the balls follow this path, so the folding looks physical.
  static foldPath() {
    const n = CHAIN_LENGTH;
    const p = Array.from({ length: n }, (_, i) => [i - (n - 1) / 2, 0.06 * Math.sin(1.7 * i), 0.06 * Math.cos(2.3 * i)]);
    const core = [-1.4, 0.3, 0.2];
    const frames = [];
    const record = () => {
      const c = [0, 1, 2].map((d) => p.reduce((sum, q) => sum + q[d], 0) / n);
      frames.push(p.map((q) => [q[0] - c[0], q[1] - c[1], q[2] - c[2]]));
    };
    const keep = (i, j, low, high) => { // move balls i and j so that their distance is in [low, high]
      const d = [0, 1, 2].map((k) => p[j][k] - p[i][k]);
      const length = Math.hypot(...d) || 1e-6;
      const target = Math.min(Math.max(length, low), high);
      if (target === length) return;
      const shift = (length - target) / (2 * length);
      for (let k = 0; k < 3; k += 1) { p[i][k] += shift * d[k]; p[j][k] -= shift * d[k]; }
    };
    record();
    for (let step = 1; step <= 1800; step += 1) {
      const c = [0, 1, 2].map((d) => p.reduce((sum, q) => sum + q[d], 0) / n);
      p.forEach((q, i) => {
        const pull = HYDROPHOBIC.includes(i) ? 0.03 : 0;
        for (let k = 0; k < 3; k += 1) q[k] += pull * (core[k] + c[k] - q[k]) + 0.002 * (c[k] - q[k]);
        q[1] += 0.002 * Math.sin(0.9 * i + step / 90); // a small, fixed perturbation so that the chain leaves the plane
        q[2] += 0.002 * Math.cos(1.3 * i + step / 70);
      });
      for (let iteration = 0; iteration < 4; iteration += 1) {
        for (let i = 0; i < n - 1; i += 1) keep(i, i + 1, 1, 1); // bonds
        for (let i = 0; i < n - 2; i += 1) keep(i, i + 2, 1.5, 2); // a stiff chain: no sharp turns
        for (let i = 0; i < n; i += 1) for (let j = i + 3; j < n; j += 1) keep(i, j, 1.05, Infinity); // the balls do not overlap
      }
      if (step % 30 === 0) record();
    }
    return frames;
  }

  makeChain() {
    const frames = Stage3D.foldPath();
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 20, 14), new THREE.MeshStandardMaterial({ roughness: 0.45, transparent: true }), CHAIN_LENGTH);
    const bonds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 10), new THREE.MeshStandardMaterial({ color: 0xa9a69f, roughness: 0.6, transparent: true }), CHAIN_LENGTH - 1);
    for (let i = 0; i < CHAIN_LENGTH; i += 1) balls.setColorAt(i, CHAIN_GREY);
    const group = new THREE.Group();
    balls.frustumCulled = false; // the instances move far (build, fold): the cached bounds would hide them
    bonds.frustumCulled = false;
    group.add(balls, bonds);
    return { kind: 'chain', group, balls, bonds, frames, turned: 0, highlighted: -1 };
  }

  applyChain(actor, s, state) {
    const zoom = s.scale; // angstrom per bond
    actor.group.position.set(...s.pos);
    actor.group.scale.setScalar(zoom);
    actor.group.rotation.set(s.tilt * DEG, actor.turned, 0);
    actor.balls.material.opacity = s.opacity;
    actor.bonds.material.opacity = s.opacity;
    actor.group.visible = s.opacity > 0.005;
    if (!actor.group.visible) return;
    // the shape: between two recorded frames of the folding path
    const u = s.fold * (actor.frames.length - 1);
    const f0 = Math.floor(u);
    const f1 = Math.min(f0 + 1, actor.frames.length - 1);
    const w = u - f0;
    const shape = actor.frames[f0].map((q, i) => q.map((v, k) => v + w * (actor.frames[f1][i][k] - v)));
    // the build: ball i comes in from beyond the right edge of the screen, then the next one; each takes about 2 slots of the build
    const right = (this.offscreen(state, { ...s, helix: undefined, scale: 0 }, +1)[0] - s.pos[0]) / zoom + 1;
    const placed = [];
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    for (let i = 0; i < CHAIN_LENGTH; i += 1) {
      const local = Math.min(Math.max((s.build * (CHAIN_LENGTH + 2) - i) / 2, 0), 1);
      const e = 1 - (1 - local) ** 3;
      position.set(right + e * (shape[i][0] - right), shape[i][1], shape[i][2]);
      placed.push(local);
      matrix.makeScale(local > 0 ? 1 : 1e-6, local > 0 ? 1 : 1e-6, local > 0 ? 1 : 1e-6).setPosition(position);
      actor.balls.setMatrixAt(i, matrix);
      shape[i] = [position.x, position.y, position.z];
    }
    actor.balls.instanceMatrix.needsUpdate = true;
    // the bonds: between two balls that are both in place
    const up = new THREE.Vector3(0, 1, 0);
    const quaternion = new THREE.Quaternion();
    for (let i = 0; i < CHAIN_LENGTH - 1; i += 1) {
      const a = new THREE.Vector3(...shape[i]);
      const b = new THREE.Vector3(...shape[i + 1]);
      const length = a.distanceTo(b);
      const shown = placed[i] >= 1 && placed[i + 1] >= 1;
      quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      matrix.compose(a.clone().add(b).multiplyScalar(0.5), quaternion, new THREE.Vector3(1, shown ? length : 1e-6, 1));
      actor.bonds.setMatrixAt(i, matrix);
    }
    actor.bonds.instanceMatrix.needsUpdate = true;
    if (Math.abs(s.highlight - actor.highlighted) > 1e-3) { // the hydrophobic balls turn yellow
      for (const i of HYDROPHOBIC) actor.balls.setColorAt(i, CHAIN_GREY.clone().lerp(CHAIN_YELLOW, s.highlight));
      actor.balls.instanceColor.needsUpdate = true;
      actor.highlighted = s.highlight;
    }
  }

  // the textures of the attention cards (public/cards/), by path
  async cardTextures(heads) {
    const loader = new THREE.TextureLoader();
    const entries = await Promise.all(heads.slice(0, 8).map(async (head) => {
      const texture = await loader.loadAsync(head.card);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return [head.card, texture];
    }));
    return Object.fromEntries(entries);
  }

  // the pixel ratio follows the scale of the reveal.js stage, so the canvas stays sharp at every window size
  setScale(scale) {
    this.renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * scale, 3));
    this.renderer.setSize(this.size[0], this.size[1], true);
  }

  // Rule of the deck (AGENTS.md). Forward (direction +1): an object that appears enters from beyond the right edge of the screen; an object
  // that disappears fades out where it is (the right edge stays free for the objects of the next slide). Backward (-1): the reverse: an object
  // that disappears goes back out to the right (nothing new comes in), and an object that appears fades in at its place. An object that
  // stays on screen moves straight to its new place.
  goTo(name, animate = true, direction = 1) {
    const from = structuredClone(this.current);
    const final = { ...sceneState(name), name };
    const to = structuredClone(final);
    if (animate && this.actors) {
      // a slide without 3D: the canvas stays while its objects leave, then it is hidden; from a slide without 3D: the canvas is shown at once
      if (final.canvas < 0.001) {
        to.canvas = Math.max(from.canvas, 1);
        to.camera = from.camera; to.target = from.target; to.offsetX = from.offsetX;
      }
      if (from.canvas < 0.001) {
        from.canvas = 1;
        from.camera = final.camera; from.target = final.target; from.offsetX = final.offsetX;
      }
      for (const name of Object.keys(final.actors)) {
        const wasShown = shown(from.actors[name]) && this.current.canvas > 0.001;
        const isShown = shown(final.actors[name]) && final.canvas > 0.001;
        // the turn of `spin` starts again from zero when an object comes back, so each visit of a slide plays the same way; when the
        // next state has no spin, the object turns back to zero with the movement (e.g. the chain unfolds without a turn)
        const actor = this.actors[name];
        actor.unturn = false;
        if (!wasShown) actor.turned = 0;
        else if (isShown && !final.actors[name].spin) {
          actor.turnFrom = ((((actor.turned + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; // the nearest way back
          actor.unturn = true;
        }
        if (!wasShown && isShown) {
          if (direction > 0 && 'build' in final.actors[name] && !final.actors[name].wheel) { // the chain and the helix (not its wheel) enter ball by ball
            from.actors[name] = { ...structuredClone(final.actors[name]), build: 0 };
          } else {
            from.actors[name] = direction > 0
              ? { ...structuredClone(final.actors[name]), pos: this.offscreen(final, final.actors[name], +1) } // forward: enters from the right
              : faded(final.actors[name]); // backward: fades in at its place
            if (direction > 0 && 'face' in final.actors[name]) from.actors[name].face = 0; // the face angle of slide 9 plays once the wheel is in
          }
        } else if (wasShown && !isShown) {
          to.actors[name] = direction > 0
            ? faded(from.actors[name]) // forward: fades out where it is
            : { ...structuredClone(from.actors[name]), pos: this.offscreen(from, from.actors[name], +1) }; // backward: goes out to the right
        }
      }
    }
    // the timing of each key: [delay, seconds, curve]. The helix turns to the top view and then changes into the wheel (going back: the
    // reverse order), and its letters come in once the wheel is there.
    const linear = (t) => t;
    const back = direction < 0;
    const timings = {
      build: [0, BUILD_SECONDS, linear], fold: [0, FOLD_SECONDS, ease], arrows: [0, ARROWS_SECONDS, linear],
      sum: back ? [0, TRANSITION_SECONDS, ease] : [0, SUM_SECONDS, linear], wheel: [0, WHEEL_SECONDS, ease], letters: [0, FADE_SECONDS, fadeEase],
    };
    const wheelFrom = from.actors.helix?.wheel ?? 0;
    const wheelTo = to.actors.helix?.wheel ?? 0;
    if (animate && wheelTo > wheelFrom + 1e-3) {
      timings.wheel[0] = TRANSITION_SECONDS;
      timings.letters[0] = TRANSITION_SECONDS + 0.7 * WHEEL_SECONDS;
    } else if (animate && wheelTo < wheelFrom - 1e-3) {
      for (const key of ['top', 'scale', 'tilt', 'pos', 'turn']) timings[key] = [WHEEL_SECONDS, TRANSITION_SECONDS, ease];
    }
    // the cloud of slide 6: the square comes in, then the points are projected on it (quickly), then the plane turns to face the camera;
    // going back, the reverse order
    timings.average = [0, AVERAGE_SECONDS, ease];
    // the circuit slides: sequences in one time going forward, one movement going back; the parts of the circuit fade as the slide text
    timings.fit = back ? [0, FADE_SECONDS, ease] : [0, FIT_SECONDS, linear];
    timings.deal = back ? [0, TRANSITION_SECONDS, ease] : [0, DEAL_SECONDS, linear];
    timings.drop = back ? [0, TRANSITION_SECONDS, ease] : [0, DROP_SECONDS, linear];
    timings.compare = [0, COMPARE_SECONDS, ease];
    for (const key of ['seq', 'card0', 'wVis']) timings[key] = [0, FADE_SECONDS, fadeEase];
    timings.face = back ? [0, TRANSITION_SECONDS, ease] : [TRANSITION_SECONDS * 0.8, FACE_SECONDS, linear]; // slide 9: after the wheel is there
    const projectFrom = from.actors.cloud?.project ?? 0;
    const projectTo = to.actors.cloud?.project ?? 0;
    const turnKeys = ['yaw', 'tilt', 'rock'];
    if (animate && projectTo > projectFrom + 1e-3) {
      timings.project = [FADE_SECONDS, PROJECT_SECONDS, ease];
      for (const key of turnKeys) timings[key] = [FADE_SECONDS + PROJECT_SECONDS, TRANSITION_SECONDS, ease];
    } else if (animate && projectTo < projectFrom - 1e-3) {
      timings.project = [TRANSITION_SECONDS, PROJECT_SECONDS, ease];
      timings.plane = [TRANSITION_SECONDS + PROJECT_SECONDS, FADE_SECONDS, fadeEase];
    }
    this.timingOf = (key) => timings[key] ?? (OPACITY_KEYS.includes(key) ? [0, FADE_SECONDS, fadeEase] : [0, TRANSITION_SECONDS, ease]);
    this.duration = Math.max(TRANSITION_SECONDS, ...Object.values(timings).map(([delay, seconds]) => delay + seconds));
    this.from = from;
    this.to = to;
    this.final = final; // set at the end of the transition: the objects that left are hidden, the canvas of a slide without 3D is hidden
    this.started = animate ? performance.now() : -Infinity;
  }

  // the position of an actor beyond the left (side -1) or right (+1) edge of the screen, at its depth and height, for the camera of `state`
  offscreen(state, actor, side) {
    const depth = Math.max(Math.abs(state.camera[2] - actor.pos[2]), 1);
    const halfWidth = depth * Math.tan((this.camera.fov / 2) * DEG) * this.camera.aspect; // half the visible width at that depth (angstrom)
    const shift = (state.offsetX / (this.size[0] / 2)) * halfWidth; // the sideways offset of the image moves the edges too
    // how far the object reaches from its centre (protein, chain of balls or PCA cloud)
    const radius = 'seq' in actor ? 10 : 'helix' in actor ? 40 * actor.scale : 'wheel' in actor ? 30 * actor.scale : 'build' in actor ? (CHAIN_LENGTH / 2) * actor.scale : 1.3 * actor.scale;
    return [state.target[0] - shift + side * (halfWidth + radius + 10), actor.pos[1], actor.pos[2]];
  }

  applyProtein(actor, s, seconds, period) {
    actor.group.position.set(...s.pos);
    actor.group.scale.setScalar(s.scale);
    actor.inner.position.copy(actor.centre).multiplyScalar(-s.centre);
    actor.group.rotation.y = (s.yaw + s.rock * Math.sin((2 * Math.PI * seconds) / period)) * DEG + actor.turned;
    const fade = (object, material, opacity) => { material.opacity = opacity; object.visible = opacity > 0.005; };
    fade(actor.helix, actor.helix.material, s.helix);
    fade(actor.protein, actor.protein.material, s.protein);
    fade(actor.momentArrow, actor.momentArrow.userData.material, s.momentArrow);
    fade(actor.buriedArrow, actor.buriedArrow.userData.material, s.buriedArrow);
    fade(actor.ring, actor.ring.userData.material, s.ring);
    // the blue atoms are half transparent, so that the blue arrow of the buried side stands out; the residue stays opaque
    const [countedMaterial, residueMaterial] = actor.counted.userData.materials;
    countedMaterial.opacity = 0.45 * s.counted;
    residueMaterial.opacity = s.counted;
    actor.counted.visible = s.counted > 0.005;
    fade(actor.side, actor.side.userData.material, s.side);
    fade(actor.sideLabel, actor.sideLabel.material, s.side);
    if (Math.abs(s.mix - actor.mixed) > 1e-3) { // mix the two colour sets of the helix
      const [a, b] = this.helixColours;
      const out = actor.helix.geometry.getAttribute('color');
      for (let i = 0; i < a.length; i += 1) out.array[i] = a[i] + s.mix * (b[i] - a[i]);
      out.needsUpdate = true;
      actor.mixed = s.mix;
    }
    actor.group.visible = Math.max(s.helix, s.protein, s.momentArrow, s.buriedArrow, s.ring, s.counted, s.side) > 0.005;
  }

  applyPca(actor, s) {
    actor.group.position.set(...s.pos);
    actor.group.scale.setScalar(s.scale);
    actor.group.rotation.set(s.tilt * DEG, actor.turned, 0);
    actor.mesh.material.opacity = s.opacity;
    actor.group.visible = s.opacity > 0.005;
  }

  loop() {
    const frame = (now) => {
      if (!this.ready) return;
      const dt = Math.min((now - this.last) / 1000, 0.1);
      this.last = now;
      const elapsed = Math.max((now - this.started) / 1000, 0);
      if (elapsed >= this.duration && this.final && this.to !== this.final) {
        this.to = this.final; // the end of a transition: the objects that left are out of view (or faded), hide them
        this.from = this.final;
      }
      // each key has its timing (this.timing, set by goTo): fades as the slide text, sequences (build, fold, arrows, sum), movements
      const fractions = {};
      const timing = (key) => {
        if (!(key in fractions)) {
          const [delay, seconds, curve] = this.timingOf(key);
          fractions[key] = curve(Math.min(Math.max((elapsed - delay) / seconds, 0), 1));
        }
        return fractions[key];
      };
      const state = interpolate(this.from, this.to, timing);
      this.current = state;
      if (state.canvas > 0.001) { // nothing is drawn on slides without 3D
        this.camera.position.set(...state.camera);
        this.camera.lookAt(...state.target);
        // offsetX (stage pixels): moves the 3D image sideways, e.g. +480 puts the target at the centre of the left half of the slide
        this.camera.setViewOffset(this.size[0], this.size[1], state.offsetX, 0, this.size[0], this.size[1]);
        const seconds = (now - this.start) / 1000;
        for (const [name, actor] of Object.entries(this.actors)) {
          const s = state.actors[name];
          if (actor.unturn) actor.turned = actor.turnFrom * (1 - timing('turn'));
          else actor.turned += s.spin * dt;
          if (actor.kind === 'protein') this.applyProtein(actor, s, seconds, state.rockPeriod);
          else if (actor.kind === 'chain') this.applyChain(actor, s, state);
          else if (actor.kind === 'acts') actor.apply(s, seconds);
          else if (actor.kind === 'circuit') actor.apply(s, seconds, elapsed);
          else if (actor.kind === 'steer') actor.apply(s, seconds, elapsed, state.rockPeriod);
          else if (actor.kind === 'cloud') actor.apply(s, seconds, state.rockPeriod);
          else if (actor.kind === 'helix') actor.apply(s, this.offscreen(state, { pos: s.pos, helix: 0, scale: 0 }, +1)[0] + 2 * s.scale, seconds);
          else this.applyPca(actor, s);
        }
        this.scene.updateMatrixWorld();
        // the 15 angstrom circles face the camera: undo the turn of their parents, then take the turn of the camera
        for (const actor of Object.values(this.actors)) {
          if (actor.kind !== 'protein' || !actor.ring.visible) continue;
          const parent = actor.ring.parent.getWorldQuaternion(new THREE.Quaternion());
          actor.ring.quaternion.copy(parent.invert().multiply(this.camera.quaternion));
        }
        this.holder.style.opacity = state.canvas;
        this.renderer.render(this.scene, this.camera);
      } else {
        this.holder.style.opacity = 0;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  fail(reason) {
    this.ready = false;
    this.onFail?.(reason);
  }
}
