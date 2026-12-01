// The 3D states. A slide names one with data-scene="<name>"; a fragment with data-scene-step="<name>" moves to another on the same slide.
// When the state changes, every number below (also inside arrays and actors) moves smoothly to its new value: this is the transition.
// `spin` (radians per second) and `rock` (a slow back-and-forth turn, degrees) are movements while the slide stays on screen.
//
// Global:  camera [x, y, z] looking at target; offsetX: sideways shift of the 3D image, in stage pixels; canvas: opacity of the 3D canvas
//          (0 on slides without 3D); rockPeriod: seconds for one back-and-forth turn.
// Actors (each placed and turned on its own):
//   proteinA, proteinB  copies of the figure 1 protein. pos [x, y, z] (angstrom); scale; helix, protein: opacities of the helix ribbon and of
//                       the rest of the protein; mix: helix colours, 0 = helix face angle, 1 = hydrophobic moment; centre: turn around the
//                       helix centre (0) or the protein centre (1); yaw: degrees around the vertical axis (-50 = the camera of paper
//                       figure 1); rock: amplitude of the back-and-forth turn (degrees); spin; momentArrow, buriedArrow, ring: opacities of
//                       the 0 degree arrow of the moment, the buried direction arrow and the 15 angstrom circle of figure 1.
//   pcaMoment, pcaAngle the PCA clouds of figure 1 (radius about 1, drawn at `scale` angstrom). pos; scale; opacity; spin; tilt (degrees
//                       around the horizontal axis).

const PROTEIN = {
  pos: [0, 0, 0], scale: 1, helix: 0, protein: 0, mix: 0, centre: 0, yaw: 0, rock: 0, spin: 0, momentArrow: 0, buriedArrow: 0, ring: 0, counted: 0,
  side: 0,
};
const PCA = { pos: [0, 0, 0], scale: 10, opacity: 0, spin: 0, tilt: 0 };
// a toy protein: a chain of balls (amino acids). build: fraction of the balls in place (they come in one by one from the right edge and line
// up); highlight: the hydrophobic balls turn yellow; fold: 0 = straight line, 1 = folded (the hydrophobic balls clumped together); scale:
// angstrom per bond; tilt (degrees around the horizontal axis)
const CHAIN = { pos: [0, 0, 0], scale: 2.6, opacity: 0, build: 0, highlight: 0, fold: 0, spin: 0, tilt: 0 };
// the alpha helix of the "Hydrophobic Moment" slides: the keys are explained in src/helix.js
// the residue cloud of slide 6: the keys are explained in src/cloud.js
const CLOUD = { pos: [0, 0, 0], scale: 25, opacity: 0, tilt: 0, yaw: 0, rock: 0, spin: 0, average: 0, plane: 0, project: 0, axes: 0 };
// the circuit slides (7 and 8): the keys are explained in src/circuit.js
const CIRCUIT = {
  pos: [0, 0, 0], opacity: 0, seq: 0, card0: 0, fit: 0, wVis: 0, wPos: [45, -4, 0], wDir: [0.707, 0.707, 0], wLen: 30, deal: 0, drop: 0, compare: 0,
  moments: 0,
};
const ACTS = { pos: [0, 0, 0], scale: 32, opacity: 0 };
// the steering slide (11): the keys are explained in src/steer.js
const STEER = { pos: [0, 0, 0], scale: 32, opacity: 0, tilt: 0, rock: 0, swing: 0, eh: 0 };
const HELIX = {
  pos: [0, 0, 0], scale: 1.75, wheelScale: 1.8, opacity: 0, build: 0, colour: 0, tilt: 0, top: 0, wheel: 0, spin: 0, letters: 0, arrows: 0, norm: 0,
  sum: 0, face: 0,
};

export const DEFAULT = {
  camera: [0, 0, 200], target: [0, 0, 0], offsetX: 0, canvas: 1, rockPeriod: 9,
  actors: { proteinA: PROTEIN, proteinB: PROTEIN, pcaMoment: PCA, pcaAngle: PCA, chain: CHAIN, helix: HELIX, cloud: CLOUD, circuit: CIRCUIT, acts: ACTS, steer: STEER },
};

const PAPER_YAW = -50; // the camera of paper figure 1 (structure_render.VIEW_TURN)

export const SCENES = {
  // title: the protein (helix coloured by the hydrophobic moment) above the hydrophobic moment PCA, at the right. The protein turns around
  // its own centre; its turning circle (radius about 255 px at 185 A) stays more than 40 px from the end of the title text
  title: {
    camera: [0, 0, 185], offsetX: -530,
    actors: {
      proteinA: { pos: [0, 21, 0], centre: 1, mix: 1, helix: 1, protein: 0.45, spin: 0.12 },
      pcaMoment: { pos: [0, -24, 0], scale: 15, opacity: 1, spin: 0.12 },
    },
  },
  // paper figure 1: moment at the left, helix face angle at the right; the structures rock around the figure 1 camera, the PCA clouds spin
  features: {
    camera: [0, 0, 200], offsetX: 0,
    actors: {
      proteinA: { pos: [-51, 12, 0], scale: 0.8, centre: 1, mix: 1, helix: 1, protein: 0.4, yaw: PAPER_YAW, rock: 12, momentArrow: 1 },
      proteinB: { pos: [51, 12, 0], scale: 0.8, centre: 1, mix: 0, helix: 1, protein: 0.4, yaw: PAPER_YAW, rock: 12, buriedArrow: 1, ring: 1 },
      pcaMoment: { pos: [-51, -39, 0], scale: 15.5, opacity: 1, spin: 0.2 },
      pcaAngle: { pos: [51, -39, 0], scale: 15.5, opacity: 1, spin: 0.2 },
    },
  },
  // slide 3, "A protein is a chain of amino acids": the chain is built in the right half, then the hydrophobic residues are highlighted, then
  // the chain folds (the hydrophobic residues clump together, on the left side of the fold), then it spins
  'chain-build': { camera: [0, 0, 200], actors: { chain: { pos: [54, -10, 0], scale: 3.4, opacity: 1, build: 1 } } },
  'chain-hydrophobic': { camera: [0, 0, 200], actors: { chain: { pos: [54, -10, 0], scale: 3.4, opacity: 1, build: 1, highlight: 1 } } },
  'chain-fold': { camera: [0, 0, 200], actors: { chain: { pos: [54, -10, 0], scale: 11, opacity: 1, build: 1, highlight: 1, fold: 1, tilt: 12 } } },
  'chain-spin': { camera: [0, 0, 200], actors: { chain: { pos: [54, -10, 0], scale: 11, opacity: 1, build: 1, highlight: 1, fold: 1, tilt: 12, spin: 0.35 } } },
  // slides 4 and 5, "Hydrophobic Moment": the helix is built in the right half (axis up, a little diagonal, spinning), then coloured by
  // hydrophobicity; on slide 5 it turns to the top view (and comes nearer), then changes into the wheel of paper figure 2, then the vectors
  // of the residues appear, take their norms, and are added into the hydrophobic moment
  'hm-build': { actors: { helix: { pos: [44, -6, 0], opacity: 1, build: 1, tilt: -14, spin: 0.5 } } },
  'hm-colour': { actors: { helix: { pos: [44, -6, 0], opacity: 1, build: 1, colour: 1, tilt: -14, spin: 0.5 } } },
  'hm-wheel': { actors: { helix: { pos: [44, -6, 0], scale: 3.5, opacity: 1, build: 1, colour: 1, tilt: -14, top: 1, wheel: 1, letters: 1 } } },
  'hm-arrows': { actors: { helix: { pos: [44, -6, 0], scale: 3.5, opacity: 1, build: 1, colour: 1, tilt: -14, top: 1, wheel: 1, letters: 1, arrows: 1 } } },
  'hm-norm': { actors: { helix: { pos: [44, -6, 0], scale: 3.5, opacity: 1, build: 1, colour: 1, tilt: -14, top: 1, wheel: 1, letters: 1, arrows: 1, norm: 1 } } },
  'hm-sum': {
    actors: { helix: { pos: [44, -6, 0], scale: 3.5, opacity: 1, build: 1, colour: 1, tilt: -14, top: 1, wheel: 1, letters: 1, arrows: 1, norm: 1, sum: 1 } },
  },
  // slide 6: single residues after layer 3 in the PCA frame of figure 1c (left half, seen at an angle to the plane of the cos and sin
  // directions), then the means of their bins, then the plane (projection, then a turn to face the camera), then the two directions
  'cloud-residues': { actors: { cloud: { pos: [-56, -8, 0], opacity: 1, yaw: 55, tilt: 14, rock: 16 } } },
  'cloud-means': { actors: { cloud: { pos: [-56, -8, 0], opacity: 1, yaw: 55, tilt: 14, rock: 16, average: 1 } } },
  'cloud-plane': { actors: { cloud: { pos: [-56, -8, 0], opacity: 1, average: 1, plane: 1, project: 1 } } },
  'cloud-axes': { actors: { cloud: { pos: [-56, -8, 0], opacity: 1, average: 1, plane: 1, project: 1, axes: 1 } } },
  // slides 7 and 8, "The Hydrophobic Moment Circuit" (paper figure 3), in the right half: a fixed-offset head on a sequence; the residues
  // and the hydrophobicity vector; the vector through the heads (cards); the outputs on the moment plane; then (slide 8) the outputs and the
  // ideal vectors side by side, and the two sums
  'circ-attention': { actors: { circuit: { opacity: 1, seq: 1, card0: 1 } } },
  'circ-fit': { actors: { circuit: { opacity: 1, fit: 1, wVis: 1 }, acts: { pos: [45, -4, 0], opacity: 1 } } },
  'circ-deal': { actors: { circuit: { opacity: 1, fit: 1, wVis: 1, wPos: [32, -40, 0], wDir: [1, 0, 0], wLen: 22, deal: 1 } } },
  'circ-drop': { actors: { circuit: { opacity: 1, fit: 1, wVis: 1, wPos: [32, -40, 0], wDir: [1, 0, 0], wLen: 22, deal: 1, drop: 1 } } },
  'circ-compare': { actors: { circuit: { opacity: 1, fit: 1, wVis: 1, wPos: [32, -40, 0], wDir: [1, 0, 0], wLen: 22, deal: 1, drop: 1, compare: 1 } } },
  'circ-moments': {
    actors: { circuit: { opacity: 1, fit: 1, wVis: 1, wPos: [32, -40, 0], wDir: [1, 0, 0], wLen: 22, deal: 1, drop: 1, compare: 1, moments: 1 } },
  },
  // slide 9, "Helix Face Angle": the wheel of slide 5 again (it enters as one block), with the helix face angle of one residue; then the
  // protein of figure 1 (helix coloured by the face angle) with the 15 angstrom ring and the CA atoms of the buried side; then the buried
  // side arrow
  'face-wheel': { actors: { helix: { pos: [44, -6, 0], scale: 3.5, opacity: 1, build: 1, colour: 1, top: 1, wheel: 1, letters: 1, face: 1 } } },
  'face-buried': {
    actors: { proteinB: { pos: [48, -4, 0], scale: 1.35, mix: 0, helix: 1, protein: 0.4, yaw: PAPER_YAW, rock: 10, ring: 1, counted: 1 } },
  },
  'face-side': {
    actors: { proteinB: { pos: [48, -4, 0], scale: 1.35, mix: 0, helix: 1, protein: 0.4, yaw: PAPER_YAW, rock: 10, ring: 1, counted: 1, side: 1 } },
  },
  // slide 11, "Steering Helix Face Angle": the helix face angle PCA (faded), its ellipse and the red sphere in the right half, moving
  // erratically; then the group is smaller, higher (the probability plot comes under it) and the sphere goes back and forth (0 to 180)
  'steer-ring': { actors: { steer: { pos: [51, -6, 0], scale: 32, opacity: 1, tilt: 16, rock: 12 } } },
  'steer-swing': { actors: { steer: { pos: [26, 24, 0], scale: 15, opacity: 1, tilt: 16, rock: 12, swing: 1 } } },
  // the sphere takes the colour of the expected hydrophobicity at its angle
  'steer-eh': { actors: { steer: { pos: [26, 24, 0], scale: 15, opacity: 1, tilt: 16, rock: 12, swing: 1, eh: 1 } } },
  // examples for later slides (not used now): the helix alone, and one PCA, in the left half
  'helix-angle': { camera: [0, 6, 74], target: [0, 3, 0], offsetX: 480, actors: { proteinA: { helix: 1, protein: 0.1, spin: 0.3 } } },
  'helix-moment': { camera: [0, 6, 74], target: [0, 3, 0], offsetX: 480, actors: { proteinA: { helix: 1, protein: 0.1, mix: 1, spin: 0.3 } } },
  'pca-angle': { camera: [0, 8, 46], offsetX: 480, actors: { pcaAngle: { opacity: 1, spin: 0.2 } } },
  'pca-moment': { camera: [0, 8, 46], offsetX: 480, actors: { pcaMoment: { opacity: 1, spin: 0.2 } } },
  none: { canvas: 0 },
};

export const TRANSITION_SECONDS = 1.2; // movements (positions, camera, colour mix)
// opacities (fades of actors and of the canvas) use the same timing as the slide fade of reveal.js (reveal.css: opacity .8s
// cubic-bezier(.26,.86,.44,.985)), so the 3D objects of a slide fade out exactly while its text fades out
export const FADE_SECONDS = 0.8;
export const FADE_BEZIER = [0.26, 0.86, 0.44, 0.985];
export const OPACITY_KEYS = ['helix', 'protein', 'momentArrow', 'buriedArrow', 'ring', 'counted', 'side', 'opacity', 'canvas'];
export const BUILD_SECONDS = 2.2; // the chain is built ball by ball (linear in time)
export const FOLD_SECONDS = 2.4; // the chain folds
export const WHEEL_SECONDS = 1.6; // the helix seen from the top changes into the wheel (after its turn to the top view)
export const ARROWS_SECONDS = 1.8; // the residue vectors appear one by one
export const SUM_SECONDS = 3.6; // the vectors are added one by one into the moment (going back: one movement of TRANSITION_SECONDS)
export const AVERAGE_SECONDS = 1.8; // the residues move to the means of their bins
export const PROJECT_SECONDS = 0.6; // the points are projected on the plane
export const FIT_SECONDS = 3.6; // the hydrophobicity vector appears, wiggles and settles
export const DEAL_SECONDS = 6; // the cards spread and stack, the vector is copied into them, the outputs come out
export const DROP_SECONDS = 3.4; // the outputs go to the moment plane and drop on it
export const FACE_SECONDS = 1.2; // slide 9: the arrow up grows and the wheel is dimmed; then the loop of the face angles (src/helix.js)
export const COMPARE_SECONDS = 2.2; // the plane faces the camera at the left, the ideal vectors come at the right

const merge = (base, part) => {
  if (!part) return structuredClone(base);
  const out = structuredClone(base);
  for (const [key, value] of Object.entries(part)) {
    out[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(base[key], value) : value;
  }
  return out;
};

export function scene(name) {
  return merge(DEFAULT, SCENES[name] ?? SCENES.none);
}

// the value of a state during a transition (numbers, arrays and nested objects); k(key) gives the fraction done for each key (the keys have
// different timings: movements, fades, the build and the fold of the chain)
export function interpolate(a, b, k, key = '') {
  const f = k(key);
  if (a === undefined || b === null || typeof b !== 'object') return typeof a === 'number' && typeof b === 'number' ? a + f * (b - a) : b;
  if (Array.isArray(a)) return a.map((v, i) => interpolate(v, b[i], k, key));
  const out = {};
  for (const name of Object.keys(b)) out[name] = interpolate(a[name], b[name], k, name);
  return out;
}

// CSS cubic-bezier(x1, y1, x2, y2) as a function of time t in [0, 1] (solved for x by bisection)
export function cubicBezier([x1, y1, x2, y2]) {
  const curve = (p1, p2, u) => 3 * p1 * u * (1 - u) ** 2 + 3 * p2 * u * u * (1 - u) + u ** 3;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 30; i += 1) {
      const u = (low + high) / 2;
      if (curve(x1, x2, u) < t) low = u; else high = u;
    }
    return curve(y1, y2, (low + high) / 2);
  };
}
