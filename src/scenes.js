// The 3D states. A slide names one with data-scene="<name>"; a fragment with data-scene-step="<name>" moves to another on the same slide.
// When the state changes, every number below moves smoothly to its new value (the transition). `spin` is a movement that runs while
// the slide stays on screen (radians per second around the vertical axis).
//
//   camera:  [x, y, z] position, looking at `target`; offsetX: sideways shift of the 3D image, in stage pixels; (angstrom for the protein; the PCA clouds are drawn at `pcaScale` angstrom)
//   helix:   opacity of the helix ribbon; helixMoment: 0 = colours of the helix face angle, 1 = colours of the hydrophobic moment
//   protein: opacity of the rest of the protein
//   pcaAngle, pcaMoment: opacity of the two PCA clouds
//   canvas:  opacity of the whole 3D canvas (0 on slides without 3D)

export const DEFAULT = {
  camera: [0, 6, 70], target: [0, 0, 0], offsetX: 0, helix: 1, helixMoment: 0, protein: 0.35, pcaAngle: 0, pcaMoment: 0, pcaScale: 10, spin: 0,
  canvas: 1,
};

// offsetX: +480 puts the 3D content in the centre of the left half (text on the right); -450 puts it on the right (title text on the left)
export const SCENES = {
  title: { camera: [0, 20, 125], offsetX: -450, helix: 1, protein: 0.45, spin: 0.12 },
  'helix-angle': { camera: [0, 6, 74], target: [0, 3, 0], offsetX: 480, helix: 1, protein: 0.1, spin: 0.3 },
  'helix-moment': { camera: [0, 6, 74], target: [0, 3, 0], offsetX: 480, helix: 1, helixMoment: 1, protein: 0.1, spin: 0.3 },
  'pca-angle': { camera: [0, 8, 46], offsetX: 480, helix: 0, protein: 0, pcaAngle: 1, spin: 0.2 },
  'pca-moment': { camera: [0, 8, 46], offsetX: 480, helix: 0, protein: 0, pcaMoment: 1, spin: 0.2 },
  none: { canvas: 0, spin: 0 },
};

export const TRANSITION_SECONDS = 1.2;

export function scene(name) {
  return { ...DEFAULT, ...(SCENES[name] ?? SCENES.none) };
}
