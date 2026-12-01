"""Export the data of the "Steering Helix Face Angle" slide (run from the biomanifolds repository root; one pass of ESM-2 150M):

    systemd-run --user --scope -q -p MemoryMax=8G uv run python local/mats11-slides/tools/export_steering.py

Writes public/models/steering.json:
  pca        the helix face angle PCA of paper figure 1 (small bins, zero of the angle = the buried direction), in the frame of pca.json "angle"
             (export_assets.py): the points, the angle of each bin (degrees), and the ellipse fitted to them: point ~ c + cos(t) A + sin(t) B
             (least squares over the bins), with its R^2
  residue    the example residue of paper figure 4a (scripts/nb18/figure4_v2_example.py: the same residue, the same edit after layer 30, the
             same softmax over the full vocabulary), but with all 72 target angles of the run (every 5 degrees): the probabilities of the 20
             amino acids for each target (normalised over the 20, as the bar charts of figure 4), E[H] for each target (sum of the
             probabilities times the Eisenberg consensus hydrophobicity, as figure 4 and the paper), and the unedited values; the colour of each
             amino acid as the bars of figure 4 (theme.HYDROPHOBICITY, normalised to +- max |Eisenberg|), and 21 colours of this scale from
             -max to +max (the colour of E[H] on the slide).
"""
import json
import pathlib
import sys

import numpy as np
import polars as pl
import torch

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT / "scripts" / "nb18"))
import figure1 as f1  # noqa: E402
import figure4_v2_run as run  # noqa: E402
from biomanifolds import config, theme  # noqa: E402
from biomanifolds.angle_study import steering  # noqa: E402
from biomanifolds.angle_study.constants import AA, EISENBERG  # noqa: E402
from biomanifolds.angle_study.models import Esm2  # noqa: E402

SLIDES = pathlib.Path(__file__).resolve().parents[1]
LABEL = "buried_direction"

# the PCA of figure 1c (helix face angle), as pca.json "angle"
space = f1.angle_space("buried", True)
view = f1.view_frame(space["arrows"])
points = space["points"] @ view.T
points -= points.mean(0)
points /= np.linalg.norm(points, axis=1).max()
angle = -180 + (space["keys"][:, 0] + 0.5) * 360 / f1.FINE["angle_bins"]
t = np.deg2rad(angle)
design = np.column_stack([np.ones_like(t), np.cos(t), np.sin(t)])
coefficients = np.linalg.lstsq(design, points, rcond=None)[0]  # rows: c, A, B
r2 = 1 - ((points - design @ coefficients) ** 2).sum() / ((points - points.mean(0)) ** 2).sum()
print(f"ellipse fit on {len(points)} bins: R^2 {r2:.3f}")

# the example residue of figure 4a, with every target angle
saved = np.load(run.OUT / "residue_example.npz")
results = pl.read_parquet(run.OUT / f"residue_{LABEL}" / f"source_{int(saved['source'])}.parquet")
row = results.filter((pl.col("accession") == str(saved["accession"])) & (pl.col("i") == int(saved["i"]))).row(0, named=True)
sequence = run.proteins_of("test").filter(pl.col("accession") == row["accession"])["sequence"][0]
model = Esm2(run.MODEL)
fit = run.load_fits(LABEL)[run.RESIDUE_LAYER]
input_ids, _ = model.token_ids([sequence])
position = row["i"] + model.offset
input_ids[0, position] = model.mask_id
deltas = steering.edit_vectors({"harmonic": np.vstack([fit["intercept"], fit["coefficients"]])}, row["n"], row["angle"], model.hidden_size)
n_targets = len(steering.TARGETS)
with torch.no_grad():
    h = model.run(model.embed(input_ids), 0, run.RESIDUE_LAYER)[0, position]
    logits = model.head(h + torch.tensor(deltas[: 1 + n_targets], dtype=h.dtype, device=model.device))
    log_probs = logits.log_softmax(-1)[:, model.ids(AA)].float().cpu().numpy()  # (1 + targets, 20)
k180 = steering.EDITS.index("target -180")
assert np.allclose(log_probs[0], saved["unedited"], atol=1e-3) and np.allclose(log_probs[k180], saved["steered"], atol=1e-3), "not the saved example"
p = np.exp(log_probs)
p /= p.sum(1, keepdims=True)
eisenberg = np.array([EISENBERG[a] for a in AA])
eh = p @ eisenberg
targets = np.array(steering.TARGETS, dtype=float)
order = np.argsort(targets)
top = [AA[k] for k in p[1:].argmax(1)]
print(f"residue {row['accession']} {row['i'] + 1} ({saved['aa']}), own angle {row['angle']:.1f}: E[H] unedited {eh[0]:+.2f}; "
      f"steered to 0 {eh[1 + steering.TARGETS.index(0)]:+.2f}, to 180 {eh[k180]:+.2f}; top predictions over the targets: {sorted(set(top))}")

limit = np.abs(eisenberg).max()
hex_of = lambda rgb: "#" + "".join(f"{round(255 * v):02x}" for v in rgb[:3])
colours = [hex_of(theme.HYDROPHOBICITY((e + limit) / (2 * limit))) for e in eisenberg]
scale = [hex_of(theme.HYDROPHOBICITY(v)) for v in np.linspace(0, 1, 21)]
out = {
    "pca": {"points": points.round(4).tolist(), "angle": angle.round(2).tolist(), "ellipse": coefficients.round(5).tolist(), "r2": round(float(r2), 4)},
    "residue": {
        "accession": row["accession"], "position": int(row["i"]) + 1, "aa": str(saved["aa"]), "ownAngle": round(float(row["angle"]), 2), "layer": run.RESIDUE_LAYER,
        "order": list(AA), "eisenberg": eisenberg.tolist(), "colours": colours, "scale": scale, "limit": float(limit), "unedited": p[0].round(5).tolist(), "uneditedEH": round(float(eh[0]), 4),
        "targets": targets[order].tolist(), "probabilities": p[1:][order].round(5).tolist(), "eh": eh[1:][order].round(4).tolist(),
    },
}
(SLIDES / "public" / "models" / "steering.json").write_text(json.dumps(out))
print("written", SLIDES / "public" / "models" / "steering.json")
