"""Export the data of the "Hydrophobic Moment Circuit" slides (run from the biomanifolds repository root, it loads ESM-2 150M for the head
weights only):

    uv run python local/mats11-slides/tools/export_circuit.py

The same computation as paper figure 3 (notebooks/18_pt3_paper_figure_3.ipynb), on the train residues of notebook 15 (49,877 helix residues):
the cos and sin directions after layer 3 (ridge), the hydrophobicity vector w_H of layers 2 and 3 (ridge of the stream read by the layer on the
centred hydrophobicity of the residue itself), the OV circuit of each head, and the mean attention of each head to each offset (-12..+12).
The output of a head on the hydrophobic moment plane is A * plane_coordinates(OV w_H / sigma), with A its mean attention to its main offset.

Writes public/models/circuit.json:
  heads     the 11 fixed-offset heads of layers 2 and 3 (mean attention of 0.3 or more to one offset, as the paper), the first 8 are the cards
            of the slides (layer 2 head 6 of figure 3 first): layer, head, offset, attention, colour, vector (cos, sin), card (texture path)
  ideal     the vectors of the hydrophobic moment formula for the offsets -5..+5 (figure 3d)
  sequence  the helix of the "Hydrophobic Moment" slides (helix_wheel.json) and its hydrophobicity
  moment    for one residue of this helix: the hydrophobic moment (sequence_labels) and the sum of the head outputs times the (centred)
            hydrophobicity of the residue at each head's offset
  activations  1500 train residues: the stream read by layer 2, in 3 axes (w_H, then the 2 main components of the rest), each axis scaled to
            the same spread, then turned so that w_H points up and to the right; their hydrophobicity colour; the w_H direction in this frame
and the card textures public/cards/head_<layer>_<head>.png (the mean attention pattern, as figure 3b, in the colour of the head).
"""
import json
import pathlib
import sys

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.colors import LinearSegmentedColormap  # noqa: E402

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT / "scripts" / "nb18"))
import figure_split as fs  # noqa: E402
from biomanifolds import circuit_analysis as ca  # noqa: E402
from biomanifolds import config, theme  # noqa: E402
from biomanifolds import moment_circuit as mc  # noqa: E402
from biomanifolds.angle_study.constants import EISENBERG  # noqa: E402
from biomanifolds.angle_study.models import Esm2  # noqa: E402

SLIDES = pathlib.Path(__file__).resolve().parents[1]
MODEL = "facebook/esm2_t30_150M_UR50D"
BLOCKS = (2, 3)
REACH, FAR, THRESHOLD, N_CARDS = 12, 20, 0.3, 8
EXAMPLE = (2, 6)
COLOURS = ["#2a78d6", "#e8871e", "#149469", "#7b4fc4", "#d0479b", "#19a7b8", "#8c7a12", "#8b5a2b", "#5a6b7d", "#4b3a9e", "#79a21e"]
offsets = np.arange(-REACH, REACH + 1)

train = np.load(config.data_path("steering") / "nb15" / "train.npz")
moment, own = train["moment"].astype(np.float64), train["hydrophobicity"][:, FAR].astype(np.float64)
after = train["after"]


def ridge(X, Y, alpha=1.0):
    X_mean, Y_mean = X.mean(0), Y.mean(0, dtype=np.float64)
    X_centred = X - X_mean
    return np.linalg.solve(X_centred.T @ X_centred + alpha * np.eye(X.shape[1]), X_centred.T @ Y - np.outer(X_centred.sum(0), Y_mean))


basis = ridge(np.column_stack([moment, own]), after)[:2]
model = Esm2(MODEL)
heads = []
x2 = None
for b in BLOCKS:
    x = train[f"x{b}"]
    if b == 2:
        x2 = x
    w_H = ridge((own - own.mean())[:, None], x)[0]
    OV = ca.ov_circuit(ca.head_weights(model, b))[0]
    inverse_sigma = float((1 / train[f"sigma{b}"]).mean())
    profile = train[f"attention{b}"].mean(0).astype(np.float64)  # (heads, offsets)
    p = ca.plane_coordinates(basis, inverse_sigma * OV @ w_H)  # (heads, 2)
    for h in range(profile.shape[0]):
        top = int(profile[h].argmax())
        if profile[h, top] >= THRESHOLD:
            heads.append(dict(layer=b, head=h, offset=int(offsets[top]), attention=float(profile[h, top]), vector=(profile[h, top] * p[h]).tolist(),
                              profile=profile[h]))
    if b == 2:
        w_H2 = w_H
print(f"{len(heads)} fixed-offset heads:", [(d['layer'], d['head'], d['offset'], round(d['attention'], 2)) for d in heads])
# the cards: layer 2 head 6 first, then the heads with the most attention to their offset
heads.sort(key=lambda d: (-((d["layer"], d["head"]) == EXAMPLE), -d["attention"]))
for d, colour in zip(heads, COLOURS):
    d["colour"] = colour

# the card textures: the mean attention pattern of positions 1..13 (figure 3b), white to the colour of the head
(SLIDES / "public" / "cards").mkdir(parents=True, exist_ok=True)
theme.use()
positions = np.arange(1, REACH + 2)
for d in heads:
    fig = plt.figure(figsize=(3.2, 3.6), dpi=200)
    fig.patch.set_facecolor("white")
    ax = fig.add_axes([0.13, 0.08, 0.82, 0.73])
    pattern = d["profile"][(positions[None, :] - positions[:, None]) + REACH]
    ax.imshow(pattern, cmap=LinearSegmentedColormap.from_list("a", ["white", d["colour"]]), vmin=0, vmax=1, interpolation="nearest",
              extent=(0.5, len(positions) + 0.5, len(positions) + 0.5, 0.5))
    for r in positions:
        ax.add_patch(plt.Rectangle((r - 0.5, r - 0.5), 1, 1, fill=False, edgecolor=fs.INK, linewidth=0.5))
    ax.set_xticks([])
    ax.set_yticks([])
    for spine in ax.spines.values():
        spine.set_color(fs.INK)
        spine.set_linewidth(0.8)
    ax.set_xlabel("key", fontsize=11, labelpad=3, color=fs.INK)
    ax.set_ylabel("query", fontsize=11, labelpad=3, color=fs.INK)
    fig.text(0.54, 0.93, f"layer {d['layer']}, head {d['head']}", ha="center", va="center", fontsize=14, color=d["colour"], fontweight=500)
    fig.text(0.54, 0.85, f"offset {d['offset']:+d}", ha="center", va="center", fontsize=11, color="#6f6f6b")
    d["card"] = f"cards/head_{d['layer']}_{d['head']}.png"
    fig.savefig(SLIDES / "public" / d["card"])
    plt.close(fig)

# the ideal vectors (figure 3d)
used = [d for d in range(-5, 6) if d != 0]
ideal = [dict(offset=d, vector=mc.moment_terms([d])[0].tolist()) for d in used]

# the example: a residue of the helix of the slides
helix = json.loads((SLIDES / "public" / "models" / "helix_wheel.json").read_text())
sequence = helix["sequence"]
h = np.array([EISENBERG[a] for a in sequence])
true_moment = mc.hydrophobic_moment(sequence)  # (residues, 2) cos, sin


def model_moment(i):
    return sum((h[i + d["offset"]] - own.mean()) * np.array(d["vector"]) for d in heads if 0 <= i + d["offset"] < len(sequence))


angle = lambda v: np.degrees(np.arctan2(v[1], v[0]))
for i in range(5, len(sequence) - 5):
    m = model_moment(i)
    print(f"residue {i + 1}: moment angle {angle(true_moment[i]):+.0f} norm {np.linalg.norm(true_moment[i]):.2f}; heads angle {angle(m):+.0f} norm {np.linalg.norm(m):.2f}")
EXAMPLE_RESIDUE = len(sequence) // 2  # the middle of the helix
m = model_moment(EXAMPLE_RESIDUE)

# the activations of bullet 2: the stream read by layer 2
rng = np.random.default_rng(0)
chosen = rng.choice(len(own), 1500, replace=False)
X = x2[chosen].astype(np.float64)
X -= x2.mean(0, dtype=np.float64)
u = w_H2 / np.linalg.norm(w_H2)
along = X @ u
rest = X - np.outer(along, u)
pcs = np.linalg.svd(rest, full_matrices=False)[2][:2]
coords = np.column_stack([along, rest @ pcs.T])
coords /= coords.std(0)
turn = np.array([[0.7, -0.7, 0.0], [0.7, 0.7, 0.0], [0.0, 0.0, 1.0]])  # w_H (the first axis) points up and to the right
turn[:, :2] /= np.linalg.norm(turn[:, :2], axis=0)
coords = coords @ turn.T
coords /= np.quantile(np.linalg.norm(coords, axis=1), 0.98)
target = turn @ np.array([1.0, 0.0, 0.0])
amino = train["amino_acid"][chosen]
hydro = np.array([EISENBERG.get(a, 0.0) for a in amino])
colours = fs.WHEEL["hydro"](fs.HYDRO_NORM(hydro))[:, :3]
print(f"activations: correlation of the w_H coordinate with the hydrophobicity: {np.corrcoef(along, hydro)[0, 1]:.2f}")

out = {
    "heads": [{k: v for k, v in d.items() if k != "profile"} for d in heads], "cards": N_CARDS, "ideal": ideal,
    "sequence": sequence, "hydrophobicity": h.round(2).tolist(),
    "moment": {"residue": EXAMPLE_RESIDUE, "ideal": true_moment[EXAMPLE_RESIDUE].tolist(), "heads": m.tolist()},
    "activations": {"points": coords.round(4).tolist(), "colours": np.round(colours, 4).tolist(), "target": target.round(4).tolist()},
}
(SLIDES / "public" / "models" / "circuit.json").write_text(json.dumps(out))
print(f"example residue {EXAMPLE_RESIDUE + 1}: moment {np.round(true_moment[EXAMPLE_RESIDUE], 2)}, heads {np.round(m, 2)}")
