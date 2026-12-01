"""Export the toy alpha helix of the "Hydrophobic Moment" slides (run from the biomanifolds repository root):

    uv run python local/mats11-slides/tools/export_helix.py

Writes:
  public/models/helix_wheel.json  a 30-residue amphipathic sequence (made for the talk, not a real protein: residues whose angle on the helix,
                100 degrees per residue, is near +90 degrees are hydrophobic), the Eisenberg consensus hydrophobicity of each residue
                (biomanifolds.angle_study.constants.EISENBERG), its colour in the red-blue scale of paper figure 2 (figure_split.WHEEL["hydro"],
                normalised to +-max|Eisenberg| as figure_split.HYDRO_NORM), and the colour of its letter (white on dark discs, as figure 2).
  public/keys/hydrophobicity_key.png  the colour key of paper figure 2, vertical (hydrophobic at the top).
  public/keys/hydrophobicity_key_figure4.png  the same, with the colours of paper figure 4 (the steering slide).
"""
import json
import pathlib
import sys

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.cm import ScalarMappable  # noqa: E402

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT / "scripts" / "nb18"))
import figure_split as fs  # noqa: E402
from biomanifolds import theme  # noqa: E402
from biomanifolds.angle_study.constants import EISENBERG  # noqa: E402

SLIDES = pathlib.Path(__file__).resolve().parents[1]
N, TURN, FACE = 30, 100, 90  # residues; degrees per residue; the angle of the hydrophobic face (the moment points there)

# the residue at each position, from how much it faces the hydrophobic side (cos of the angle to the face); each class cycles its letters
classes = [(0.55, "LIFLVLIA"), (0.0, "AMVGA"), (-0.55, "STQNG"), (-2, "KERDKE")]
used = {letters: 0 for _, letters in classes}
sequence = ""
for k in range(N):
    facing = np.cos(np.radians(TURN * k - FACE))
    letters = next(letters for low, letters in classes if facing > low)
    sequence += letters[used[letters] % len(letters)]
    used[letters] += 1
h = np.array([EISENBERG[a] for a in sequence])
colours = fs.WHEEL["hydro"](fs.HYDRO_NORM(h))[:, :3]
dark = colours @ np.array([0.299, 0.587, 0.114]) < 0.45
angles = np.radians(TURN * np.arange(N))
moment = (h[:, None] * np.c_[np.cos(angles), np.sin(angles)]).sum(0)
out = {
    "sequence": sequence, "turn": TURN, "hydrophobicity": h.round(2).tolist(),
    "colours": [f"#{''.join(f'{round(255 * v):02x}' for v in c)}" for c in colours],
    "letterColours": ["#ffffff" if d else fs.INK for d in dark],
}
(SLIDES / "public" / "models" / "helix_wheel.json").write_text(json.dumps(out, indent=1))
print(sequence, "moment angle", round(np.degrees(np.arctan2(moment[1], moment[0])), 1), "norm", round(np.linalg.norm(moment), 2))

# the vertical key
theme.use()
fig = plt.figure(figsize=(1.7, 4.2), dpi=200)
bar_axes = fig.add_axes([0.18, 0.12, 0.17, 0.76])
bar = fig.colorbar(ScalarMappable(fs.HYDRO_NORM, fs.WHEEL["hydro"]), cax=bar_axes, orientation="vertical", ticks=[-2, 0, 2])
bar.outline.set_visible(False)
bar.ax.tick_params(labelsize=13, length=3, colors="#6f6f6b")
bar_axes.text(0.5, 1.04, "hydrophobic", transform=bar_axes.transAxes, ha="left", va="bottom", fontsize=15, color=fs.INK)
bar_axes.text(0.5, -0.04, "hydrophilic", transform=bar_axes.transAxes, ha="left", va="top", fontsize=15, color=fs.INK)
fig.savefig(SLIDES / "public" / "keys" / "hydrophobicity_key.png", transparent=True)

# the same key with the colours of paper figure 4 (theme.HYDROPHOBICITY, the full red-blue scale, +-max |Eisenberg|): the steering slide
fig = plt.figure(figsize=(1.7, 4.2), dpi=200)
bar_axes = fig.add_axes([0.18, 0.12, 0.17, 0.76])
bar = fig.colorbar(ScalarMappable(fs.HYDRO_NORM, theme.HYDROPHOBICITY), cax=bar_axes, orientation="vertical", ticks=[-2, 0, 2])
bar.outline.set_visible(False)
bar.ax.tick_params(labelsize=13, length=3, colors="#6f6f6b")
bar_axes.text(0.5, 1.04, "hydrophobic", transform=bar_axes.transAxes, ha="left", va="bottom", fontsize=15, color=fs.INK)
bar_axes.text(0.5, -0.04, "hydrophilic", transform=bar_axes.transAxes, ha="left", va="top", fontsize=15, color=fs.INK)
fig.savefig(SLIDES / "public" / "keys" / "hydrophobicity_key_figure4.png", transparent=True)
print("saved helix_wheel.json and hydrophobicity_key.png")
