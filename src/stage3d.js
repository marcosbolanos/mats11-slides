// One persistent WebGL canvas behind all slides. It holds the protein (helix ribbon + rest of the protein) and the two PCA clouds, and it
// moves smoothly between the 3D states of src/scenes.js. If WebGL is not available, or the context is lost during the talk, `onFail`
// runs and the slides show their fallback images.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { scene as sceneState, TRANSITION_SECONDS } from './scenes.js';

const KEYS = ['helix', 'helixMoment', 'protein', 'pcaAngle', 'pcaMoment', 'pcaScale', 'spin', 'canvas', 'offsetX'];
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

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
    this.camera = new THREE.PerspectiveCamera(35, width / height, 1, 2000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbbb, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(60, 80, 100);
    this.scene.add(sun);
    this.pivot = new THREE.Group(); // the content turns around the vertical axis of this group (spin)
    this.scene.add(this.pivot);

    this.current = sceneState('none');
    this.from = this.current;
    this.to = this.current;
    this.started = 0;
    this.angle = 0;
    this.last = performance.now();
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
    const [gltf, pca] = await Promise.all([
      new GLTFLoader().loadAsync(`${base}protein.glb`),
      fetch(`${base}pca.json`).then((response) => response.json()),
    ]);
    const meshes = {};
    gltf.scene.traverse((node) => { if (node.isMesh) meshes[node.name] = node; });
    // the helix: one mesh; its colours are mixed on the CPU between the two colour sets (angle, moment) when helixMoment changes
    const helix = meshes.helix_angle;
    // the GLB stores the vertex colours as normalized 8-bit sRGB values: read them as 0..1 floats, then convert to linear RGB
    const colours = (mesh) => {
      const attribute = mesh.geometry.getAttribute('color');
      const out = new Float32Array(attribute.count * 4);
      for (let i = 0; i < attribute.count; i += 1) {
        out[4 * i] = srgbToLinear(attribute.getX(i));
        out[4 * i + 1] = srgbToLinear(attribute.getY(i));
        out[4 * i + 2] = srgbToLinear(attribute.getZ(i));
        out[4 * i + 3] = attribute.itemSize > 3 ? attribute.getW(i) : 1;
      }
      return out;
    };
    this.helixColours = [colours(meshes.helix_angle), colours(meshes.helix_moment)];
    helix.geometry.setAttribute('color', new THREE.BufferAttribute(this.helixColours[0].slice(), 4));
    helix.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, transparent: true });
    this.helix = helix;
    const protein = meshes.protein;
    protein.material = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.8, transparent: true, depthWrite: false });
    this.protein = protein;
    this.pivot.add(helix, protein);
    // the PCA clouds: instanced spheres with one colour per point
    this.pca = {};
    for (const name of ['angle', 'moment']) {
      const { points, colors } = pca[name];
      const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 14, 10),
        new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true }), points.length);
      const matrix = new THREE.Matrix4();
      points.forEach((p, i) => {
        mesh.setMatrixAt(i, matrix.makeTranslation(p[0], p[1], p[2]));
        mesh.setColorAt(i, new THREE.Color().setRGB(...colors[i], THREE.SRGBColorSpace));
      });
      this.pca[name] = mesh;
      this.pivot.add(mesh);
    }
    this.ready = true;
    this.goTo(this.to.name ?? 'none', false);
    this.loop();
  }

  // the pixel ratio follows the scale of the reveal.js stage, so the canvas stays sharp at every window size
  setScale(scale) {
    this.renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * scale, 3));
    this.renderer.setSize(this.size[0], this.size[1], true);
  }

  goTo(name, animate = true) {
    const target = { ...sceneState(name), name };
    this.from = { ...this.current };
    this.to = target;
    this.started = animate ? performance.now() : -Infinity;
  }

  apply(state) {
    this.camera.position.set(...state.camera);
    this.camera.lookAt(...state.target);
    // offsetX (stage pixels): moves the 3D image sideways, e.g. +480 puts the target at the centre of the left half of the slide
    this.camera.setViewOffset(this.size[0], this.size[1], state.offsetX, 0, this.size[0], this.size[1]);
    this.helix.material.opacity = state.helix;
    this.helix.visible = state.helix > 0.005;
    this.protein.material.opacity = state.protein;
    this.protein.visible = state.protein > 0.005;
    for (const [name, key] of [['angle', 'pcaAngle'], ['moment', 'pcaMoment']]) {
      const mesh = this.pca[name];
      mesh.material.opacity = state[key];
      mesh.visible = state[key] > 0.005;
      mesh.scale.setScalar(state.pcaScale);
    }
    if (Math.abs(state.helixMoment - (this.mixed ?? -1)) > 1e-3) { // mix the two colour sets of the helix
      const [a, b] = this.helixColours;
      const out = this.helix.geometry.getAttribute('color');
      const m = state.helixMoment;
      for (let i = 0; i < a.length; i += 1) out.array[i] = a[i] + m * (b[i] - a[i]);
      out.needsUpdate = true;
      this.mixed = m;
    }
    this.holder.style.opacity = state.canvas;
  }

  loop() {
    const frame = (now) => {
      if (!this.ready) return;
      const dt = Math.min((now - this.last) / 1000, 0.1);
      this.last = now;
      const t = Math.min((now - this.started) / (TRANSITION_SECONDS * 1000), 1);
      const k = ease(Math.max(t, 0));
      const lerp = (a, b) => a + k * (b - a);
      const state = { camera: this.from.camera.map((v, i) => lerp(v, this.to.camera[i])), target: this.from.target.map((v, i) => lerp(v, this.to.target[i])) };
      for (const key of KEYS) state[key] = lerp(this.from[key], this.to[key]);
      this.current = state;
      this.angle += state.spin * dt;
      this.pivot.rotation.y = this.angle;
      if (state.canvas > 0.001) { // nothing is drawn on slides without 3D
        this.apply(state);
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
