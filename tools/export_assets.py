"""Export the 3D assets of the slides from the biomanifolds data (run from the biomanifolds repository root):

    uv run --with trimesh python local/mats11-slides/tools/export_assets.py

Writes into local/mats11-slides/public/models/:
  protein.glb   meshes "helix_angle" and "helix_moment" (the same ribbon of the figure 1 helix, A5EBK6 185-203, with vertex colours of
                the helix face angle and of the hydrophobic moment, as in paper figure 1) and "protein" (a thin grey tube along the CA trace
                of the rest of the protein). Coordinates in angstrom, centred on the helix, the helix axis along +y.
  protein_extras.json  the 0 degree arrows of the moment and of the helix face angle and the 15 angstrom sphere of paper figure 1, and the
                yaw of the figure 1 camera, in the frame of protein.glb.
  pca.json      the PCA points of paper figure 1 (small bins): {"angle": {"points": [[x,y,z]...], "colors": [[r,g,b]...]}, "moment": {...}},
                each cloud scaled to a radius of about 1, in the view frame of figure 1 (cos direction up).
"""
import json
import pathlib
import sys

import numpy as np
import trimesh

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT / "scripts" / "nb18"))
import figure1 as f1  # noqa: E402
import figure_split as fs  # noqa: E402
import structure_render as sr  # noqa: E402
from biomanifolds.labels import sequence_labels  # noqa: E402

OUT = pathlib.Path(__file__).resolve().parents[1] / "public" / "models"
OUT.mkdir(parents=True, exist_ok=True)
ACCESSION, START, END = fs.EXAMPLE


def tube(curve, frame_axis, colours, width, thickness, sides=16):
    """A tube with an elliptical cross-section along curve (n, 3); colours (n, 3) per ring. Returns a trimesh with vertex colours."""
    tangent = sr.unit(np.gradient(curve, axis=0))
    w = sr.unit(frame_axis - (frame_axis * tangent).sum(1, keepdims=True) * tangent)
    r = np.cross(tangent, w)
    phi = 2 * np.pi * np.arange(sides) / sides
    rings = curve[:, None, :] + width * np.cos(phi)[None, :, None] * w[:, None, :] + thickness * np.sin(phi)[None, :, None] * r[:, None, :]
    vertices = rings.reshape(-1, 3)
    faces = []
    for j in range(len(curve) - 1):
        for k in range(sides):
            a, b, c, d = j * sides + k, j * sides + (k + 1) % sides, (j + 1) * sides + k, (j + 1) * sides + (k + 1) % sides
            faces += [[a, c, b], [b, c, d]]
    rgba = np.c_[np.repeat(colours, sides, axis=0), np.ones(len(vertices))]
    return trimesh.Trimesh(vertices=vertices, faces=faces, vertex_colors=(255 * rgba).astype(np.uint8), process=False)


s = sr.structure_of(ACCESSION)
CA = np.asarray(s["CA"], dtype=float)
g, _ = sr.helix_geometry(s, START, END)
moment, angle = fs.helix_labels(ACCESSION, START, END)

# the helix ribbon: a smooth curve through the CA atoms, 16 samples per residue, the label vector interpolated between residues
curve, u = fs.catmull_rom(CA[START:END], 16)
low = np.minimum(np.floor(u).astype(int), END - START - 2)
f = (u - low)[:, None]
axis = sr.unit((1 - f) * g["axis"][low] + f * g["axis"][low + 1])
interpolate = lambda values: (1 - f) * values[low] + f * values[low + 1]
helix_angle = tube(curve, axis, fs.angle_colour(interpolate(angle)), 1.25, 0.42)
helix_moment = tube(curve, axis, fs.moment_colour(interpolate(moment)), 1.25, 0.42)

# the rest of the protein: a thin grey tube along the CA trace (without the helix), 6 samples per residue
pieces = []
for a, e in [(0, START + 1), (END - 1, len(CA))]:
    if e - a > 2:
        c, _ = fs.catmull_rom(CA[a:e], 6)
        up = np.tile(np.array([0.0, 0.0, 1.0]), (len(c), 1))
        pieces.append(tube(c, up, np.full((len(c), 3), 0.78), 0.45, 0.45, sides=8))
protein = trimesh.util.concatenate(pieces)

# frame: centre on the helix, the helix axis along +y, the buried direction of the middle residue along +x
b = sr.buried_geometry(s, START, END)
whole = np.linalg.svd(CA[START:END] - CA[START:END].mean(0))[2][0]
whole *= np.sign(whole @ (CA[END - 1] - CA[START]))
x = sr.unit(b["direction"] - (b["direction"] @ whole) * whole)
frame = np.stack([x, whole, np.cross(x, whole)])  # rows: new x, y, z
centre = CA[START:END].mean(0)
transform = np.eye(4)
transform[:3, :3] = frame
transform[:3, 3] = -frame @ centre
scene = trimesh.Scene()
for name, mesh in [("helix_angle", helix_angle), ("helix_moment", helix_moment), ("protein", protein)]:
    mesh = mesh.copy()
    mesh.apply_transform(transform)
    scene.add_geometry(mesh, node_name=name, geom_name=name)
scene.export(OUT / "protein.glb")
print(f"protein.glb: helix {len(helix_angle.vertices)} vertices x2, protein {len(protein.vertices)} vertices; "
      f"extent {np.ptp(scene.bounds, axis=0).round(1)} A")

# the arrows and the sphere of paper figure 1, in the same frame: the 0 degree arrow of the moment (the hydrophobic moment of the middle residue,
# from its local axis, toward the hydrophobic face) and of the helix face angle (the buried direction), both at 90 degrees from the axis of the
# whole helix (as in figure_split.render_coloured), and the 15 angstrom sphere around the axis point of the middle residue
k = b["residue"] - START
flat = lambda v: sr.unit(v - (v @ whole) * whole)
moment_dir = flat(sr.moment_vectors(g, sequence_labels.eisenberg_hydrophobicity(s["sequence"])[START:END])[k])
to_frame = lambda point: (frame @ (np.asarray(point) - centre)).round(3).tolist()
to_frame_dir = lambda vector: (frame @ np.asarray(vector)).round(4).tolist()
extras = {
    "momentArrow": {"origin": to_frame(g["origin"][k]), "direction": to_frame_dir(moment_dir), "length": float(sr.BURIED_ARROW)},
    "buriedArrow": {"origin": to_frame(b["axis_point"]), "direction": to_frame_dir(flat(b["direction"])), "length": float(sr.BURIED_ARROW)},
    "sphere": {"centre": to_frame(b["axis_point"]), "radius": float(b["radius"])},
    "paperView": {"yawDegrees": -float(sr.VIEW_TURN), "note": "the camera of figure 1 looks along cos(VIEW_TURN) z + sin(VIEW_TURN) x of this frame"},
    # the buried side of the middle residue (af2_structure_labels.buried_centre): its CA, the CA atoms in the mean (nearer than 15 A to its axis
    # point, without its own helix) and their mean, the local centre
    "buried": {"residueCA": to_frame(CA[b["residue"]]), "counted": [to_frame(CA[j]) for j in b["counted"]], "centre": to_frame(b["centre"])},
}
(OUT / "protein_extras.json").write_text(json.dumps(extras, indent=1))
print("protein_extras.json:", {key: value for key, value in extras.items() if key != "paperView"})

# the PCA clouds of paper figure 1 (small bins), in the view frame of figure 1
clouds = {}
for name, space, colours in [
    ("angle", f1.angle_space("buried", True), None),
    ("moment", f1.moment_space(True), None),
]:
    view = f1.view_frame(space["arrows"])
    points = space["points"] @ view.T
    points -= points.mean(0)
    points /= np.linalg.norm(points, axis=1).max()
    n_bins = f1.FINE["angle_bins"] if name == "angle" else f1.FINE["moment_bins"]
    bin_angle = -180 + (space["keys"][:, 0] + 0.5) * 360 / n_bins
    hue = f1.ANGLE_MAP((bin_angle + 180) / 360)
    rgb = np.asarray(hue)[:, :3] if name == "angle" else fs.shade(hue, f1.length_saturation(space["length"]))
    clouds[name] = {"points": points.round(4).tolist(), "colors": np.asarray(rgb).round(4).tolist()}
    print(f"pca {name}: {len(points)} points")
(OUT / "pca.json").write_text(json.dumps(clouds))
print("written to", OUT)
