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

The local server that matches Cloudflare Pages: `vite build --watch` writes the production `dist/` on each save, and `wrangler pages dev`
(Cloudflare's own Pages emulator) serves it and reloads the browser. A change shows in about 1 s.

```
npm install
npm run watch   # terminal 1: rebuild dist/ on each save (the same build as Cloudflare)
npm run pages   # terminal 2: serve dist/ like Cloudflare Pages on port 8788, with live reload
```

On marcos-machine both run as systemd user services, reachable over Tailscale at http://marcos-machine.tail43bd00.ts.net:8788:

```
systemctl --user status slides-watch slides-pages      # state
journalctl --user -u slides-watch -f                   # build log (errors show here)
systemctl --user restart slides-watch slides-pages     # restart
```

`npm run dev` (Vite dev server, hot module reload) is faster but is not the production build; check with the commands above before a push.

## Structure

- `index.html`: the slides. One `<section>` per slide, designed on a 1920 x 1080 stage; reveal.js scales the stage to the window with black bars and never reflows it.
- `src/scenes.js`: the 3D states. A slide picks one with `data-scene="<name>"`; a fragment with `data-scene-step="<name>"` moves to another state on the same slide (one key press). When the state changes, all values move smoothly (the transition); `spin` is the movement while the slide stays on screen.
- `src/stage3d.js`: the persistent WebGL canvas (one renderer for all slides). If WebGL is not available or the context is lost, each slide shows its `data-fallback` image instead.
- `src/main.js`: reveal.js setup, keys, fullscreen button, the link between slides and 3D states.
- `public/models/`: `protein.glb` (the helix of paper figure 1, coloured by the helix face angle and by the hydrophobic moment, and the rest of the protein) and `pca.json` (the PCA points of paper figure 1). Made by `tools/export_assets.py` from the biomanifolds repository.
- `public/fallback/`: the fallback images.

No request goes to another site at run time: the fonts (Nunito), reveal.js and Three.js are bundled, so the built `dist/` folder also works offline.
