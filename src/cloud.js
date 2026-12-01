// The residue cloud of slide 6 (actor `cloud`, data from public/models/cloud.json, made by tools/export_cloud.py): single residue embeddings
// after layer 3, in the PCA frame of paper figure 1c (cos direction up, sin direction right, z normal to their plane). The residues can move
// to the mean of their bin (the PCA of figure 1c), a square shows the plane of the cos and sin directions, the points can be projected on it,
// and the two directions can be drawn.
//
// The keys of its state (src/scenes.js): pos; scale (the cloud has a radius of about 1); opacity; tilt (degrees around the horizontal axis);
// yaw (degrees around the cos direction; 0 = the plane faces the camera); rock (amplitude of a slow back-and-forth turn of the yaw, degrees);
// average (0 = single residues, 1 = at the mean of their bin); plane (opacity of the square); project (1 = all points on the plane);
// axes (the cos and sin arrows and their names).
import * as THREE from 'three';
import { makeArrow, placeArrow, textSprite } from './helix.js';

const DEG = Math.PI / 180;
const RESIDUE = 0.022; // the radius of a point: single residue, bin mean (as pca.json in slide 2)
const MEAN = 0.035;
const AXIS = 2.4; // the drawn length of the arrows: this times the cos and sin directions (their relative length is kept)
const SIDE = 2.4; // the side of the square

export class CloudActor {
  constructor(data) {
    this.kind = 'cloud';
    this.turned = 0;
    this.residues = data.residues;
    this.means = data.bin.map((b) => data.means[b]);
    const n = this.residues.length;
    this.group = new THREE.Group();
    this.orient = new THREE.Group();
    this.group.add(this.orient);
    this.points = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true }), n);
    this.points.frustumCulled = false;
    data.bin.forEach((b, i) => this.points.setColorAt(i, new THREE.Color().setRGB(...data.colours[b], THREE.SRGBColorSpace)));
    this.placed = null;
    // the square of the plane (z = 0), light grey, with a darker edge
    this.square = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE),
      new THREE.MeshBasicMaterial({ color: 0x8a8a86, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const h = SIDE / 2;
    this.edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
      new THREE.LineBasicMaterial({ color: 0x6f6f6b, transparent: true }));
    // the cos and sin directions
    this.directions = data.arrows.map(([x, y]) => [AXIS * x, AXIS * y]);
    this.arrows = this.directions.map(() => makeArrow(0.015, 0.045, 0.11, 0x2b2b29));
    this.names = ['cos direction', 'sin direction'].map((name) => textSprite(name, '#2b2b29', 0.16, '#ffffff'));
    this.orient.add(this.points, this.square, this.edge, ...this.arrows.map((a) => a.group), ...this.names);
  }

  apply(s, seconds, period) {
    this.group.position.set(...s.pos);
    this.group.scale.setScalar(s.scale);
    this.orient.rotation.set(s.tilt * DEG, (s.yaw + s.rock * Math.sin((2 * Math.PI * seconds) / period)) * DEG + this.turned, 0);
    this.group.visible = s.opacity > 0.005;
    if (!this.group.visible) return;
    this.points.material.opacity = s.opacity;
    const key = `${s.average.toFixed(4)} ${s.project.toFixed(4)}`;
    if (key !== this.placed) { // the points move only while average or project change
      const matrix = new THREE.Matrix4();
      const size = RESIDUE + s.average * (MEAN - RESIDUE);
      this.residues.forEach((r, i) => {
        const m = this.means[i];
        const x = r[0] + s.average * (m[0] - r[0]);
        const y = r[1] + s.average * (m[1] - r[1]);
        const z = (r[2] + s.average * (m[2] - r[2])) * (1 - s.project); // projected along the normal of the plane
        // projected on the plane, the balls become flat discs (2D circles, as a true PCA plot)
        this.points.setMatrixAt(i, matrix.makeScale(size, size, size * (1 - 0.95 * s.project)).setPosition(x, y, z));
      });
      this.points.instanceMatrix.needsUpdate = true;
      this.placed = key;
    }
    this.square.visible = s.plane > 0.005;
    this.edge.visible = this.square.visible;
    this.square.material.opacity = 0.14 * s.opacity * s.plane;
    this.edge.material.opacity = 0.6 * s.opacity * s.plane;
    this.arrows.forEach((arrow, i) => {
      const [x, y] = this.directions[i];
      arrow.material.opacity = s.opacity;
      placeArrow(arrow, new THREE.Vector3(0, 0, 0.06), s.axes * x, s.axes * y); // just in front of the plane
      const name = this.names[i];
      name.visible = s.axes > 0.005;
      name.material.opacity = s.opacity * Math.min(Math.max((s.axes - 0.5) / 0.5, 0), 1);
      const length = Math.hypot(x, y);
      const out = 0.06 + 0.5 * (i === 0 ? name.scale.y : name.scale.x); // beyond the tip: above the cos arrow, right of the sin arrow
      name.position.set(x + (out * x) / length, y + (out * y) / length, 0.1);
    });
  }
}
