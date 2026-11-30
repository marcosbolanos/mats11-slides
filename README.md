# mats11-slides

The MATS 11 talk as a static web app: reveal.js on a fixed 16:9 stage, with a persistent Three.js canvas for the 3D content.
Deployed by Cloudflare Pages on each push to `main` (build `npm run build`, output `dist/`).

## Use

| key | action |
|---|---|
| → ↓ Space PageDown N Enter | next |
| ← ↑ PageUp P Backspace | back |
| Home / End | first / last slide |
| F (or the button at the lower right) | fullscreen |
| B or . | black screen |
| Esc / O | overview |

Each slide has its own URL (`#/3`), so a reload keeps the slide.

## Develop

```
npm install
npm run dev                       # editing (hot reload)
npm run build && npm run preview  # the deployed version, locally
```

## Structure

- `index.html`: the slides. One `<section>` per slide, designed on a 1920 x 1080 stage; reveal.js scales the stage to the window with black bars and never reflows it.
- `src/scenes.js`: the 3D states. A slide picks one with `data-scene="<name>"`; a fragment with `data-scene-step="<name>"` moves to another state on the same slide (one key press). When the state changes, all values move smoothly (the transition); `spin` is the movement while the slide stays on screen.
- `src/stage3d.js`: the persistent WebGL canvas (one renderer for all slides). If WebGL is not available or the context is lost, each slide shows its `data-fallback` image instead.
- `src/main.js`: reveal.js setup, keys, fullscreen button, the link between slides and 3D states.
- `public/models/`: `protein.glb` (the helix of paper figure 1, coloured by the helix face angle and by the hydrophobic moment, and the rest of the protein) and `pca.json` (the PCA points of paper figure 1). Made by `tools/export_assets.py` from the biomanifolds repository.
- `public/fallback/`: the fallback images.

No request goes to another site at run time: the fonts (Nunito), reveal.js and Three.js are bundled, so the built `dist/` folder also works offline.
