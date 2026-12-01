"""Export the residue cloud of the hydrophobic moment slide (run from the biomanifolds repository root):

    uv run python local/mats11-slides/tools/export_cloud.py

The PCA of paper figure 1c (small bins), again with its frame: after layer 3 of ESM-2 150M, the train residues of notebook 15 (49,877 helix
residues) give the cos and sin directions (ridge, figure1.pca_space) and the PCA of the train bin means (48 bins of the angle of the moment x 9
rings of its length, at least 15 residues). In this frame (figure1.view_frame: cos up, sin right, z normal to the plane of cos and sin) it
writes public/models/cloud.json:
  means       the test bin means (the points of figure 1c and of pca.json "moment"), centred and scaled as pca.json (radius about 1)
  colours     their colours (figure 1: hue = angle of the moment, shade = its length)
  residues    a random sample of test residues of these bins (single embeddings, same frame, centring and scale), and `bin`: the index of the
              mean of each one
  arrows      the cos and sin directions (figure1 arrow_scale 4, same scale)
  trainResidues, trainProteins  the size of the train set
"""
import json
import pathlib
import sys

import numpy as np

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT / "scripts" / "nb18"))
import figure1 as f1  # noqa: E402
import figure_split as fs  # noqa: E402
from biomanifolds import config  # noqa: E402

SLIDES = pathlib.Path(__file__).resolve().parents[1]
SAMPLE, SEED = 4000, 0
FAR = 20  # the column of the residue itself in "hydrophobicity" (as figure1.moment_space)
n_bins, min_count = f1.FINE["moment_bins"], f1.FINE["min_count"]


def load(split):
    d = np.load(config.data_path("steering") / "nb15" / f"{split}.npz")
    return dict(label=d["moment"].astype(np.float64), own=d["hydrophobicity"][:, FAR].astype(np.float64), after=d["after"],
                accession=d["accession"])


def bin_of(label):
    return list(zip(np.floor((f1.angle_of(label) + 180) / (360 / n_bins)).astype(int) % n_bins, np.digitize(np.linalg.norm(label, axis=1), f1.LENGTH_EDGES) - 1))


train, test = load("train"), load("test")
# the same computation as figure1.pca_space, keeping the centre and the components to place single residues
W = f1.ridge(np.column_stack([train["label"], train["own"]]), train["after"])
basis = W[:2]


def means(data):
    keys = bin_of(data["label"])
    out = {}
    for key in sorted(set(keys)):
        members = np.array([k == key for k in keys])
        if members.sum() >= min_count:
            out[key] = data["after"][members].mean(0, dtype=np.float64)
    return out, keys


train_means, _ = means(train)
stacked = np.stack(list(train_means.values()))
centre = stacked.mean(0)
components = np.linalg.svd(stacked - centre, full_matrices=False)[2][:3]
test_means, test_keys = means(test)
keys = list(test_means)
points = np.stack([(v - centre) @ components.T for v in test_means.values()])
arrows = 4 * basis @ components.T
cached = f1.moment_space(True)  # check: the same points as figure 1c
assert np.allclose(np.abs(points), np.abs(cached["points"]), atol=1e-4), "the bin means differ from figure 1c"

view = f1.view_frame(arrows)
offset = (points @ view.T).mean(0)
scale = np.linalg.norm(points @ view.T - offset, axis=1).max()
place = lambda x: (x @ view.T - offset) / scale  # as pca.json

index = {key: i for i, key in enumerate(keys)}
usable = np.array([k in index for k in test_keys])
rng = np.random.default_rng(SEED)
chosen = rng.choice(np.flatnonzero(usable), SAMPLE, replace=False)
residues = place((test["after"][chosen].astype(np.float64) - centre) @ components.T)
bins = [index[test_keys[i]] for i in chosen]

key_array = np.array(keys)
bin_angle = -180 + (key_array[:, 0] + 0.5) * 360 / n_bins
length = [np.linalg.norm(test["label"][[k == key for k in test_keys]], axis=1).mean() for key in keys]
colours = fs.shade(f1.ANGLE_MAP((bin_angle + 180) / 360), f1.length_saturation(length))

means_view = place(points)
arrows_view = arrows @ view.T / scale
out = {
    "means": means_view.round(4).tolist(), "colours": np.asarray(colours).round(4).tolist(), "residues": residues.round(4).tolist(), "bin": bins,
    "arrows": arrows_view.round(4).tolist(), "trainResidues": int(len(train["label"])), "trainProteins": int(len(set(train["accession"]))),
}
(SLIDES / "public" / "models" / "cloud.json").write_text(json.dumps(out))
spread = np.linalg.norm(residues, axis=1)
print(f"{len(keys)} means, {SAMPLE} residues; train: {out['trainResidues']} residues, {out['trainProteins']} proteins")
print("radius of the means: max 1; residues: median", np.median(spread).round(2), "90%", np.quantile(spread, 0.9).round(2))
print("z (normal to the plane): means std", means_view[:, 2].std().round(3), "residues std", residues[:, 2].std().round(3))
print("arrows (view frame):", arrows_view.round(3))
