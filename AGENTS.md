# Notes for agents

The MATS 11 talk "Protein Language Models Encode Structural Context in Feature Manifolds" as a static web app: reveal.js on a fixed
1920 x 1080 stage, with one persistent Three.js canvas for the 3D content. Deployed by Cloudflare Pages on each push to `main`
(https://mats11slides.marcosbolanos.io). The content comes from the paper of the biomanifolds repository (the parent of `local/`).

## Rules

### Layout
- One fixed 16:9 stage of 1920 x 1080 px. No responsive design: reveal.js scales the whole stage to the window (black bars) and nothing reflows.
  All sizes in `index.html` and `src/style.css` are stage pixels.
- Every slide after the title has the slide number (bottom left) and the progress bar (top, MATS red `#801323`); `src/main.js` adds them.
- Colours, colour scales and geometry come from the paper figures (`scripts/nb18/` in biomanifolds), not new choices.

### 3D movement
- **Going forward (next slide or step): an object that appears enters from beyond the right edge of the screen; an object that disappears
  fades out where it is, because the right edge must stay free for the objects that come in. Going backward: the reverse: an object that
  disappears goes out beyond the right edge (nothing new comes in, so it is not in the way); an object that appears fades in at its place.
  An object that stays on screen in the next state moves straight to its new place.** If an object must disappear, its actor must have zero
  opacities in the next state (a state that keeps it, even elsewhere, moves it instead). This is done in `Stage3D.goTo` (`src/stage3d.js`,
  with the direction from `src/main.js`) for every actor, also for slides without 3D (`canvas: 0`) and for fragment steps: do not add other
  appear or disappear effects to actors.
- 3D fades use the timing of the slide fade of reveal.js (0.8 s, `cubic-bezier(.26,.86,.44,.985)`, in `src/scenes.js`): the 3D objects of
  a slide must never stay on screen with the text of the next slide. Movements (positions, camera, colours) take 1.2 s.
- Two kinds of movement: the transition between states (positions, colour mix, opacities of parts such as arrows) and the movement while a
  slide stays on screen (`spin`, `rock`). A state is a named entry of `SCENES` in `src/scenes.js`; a slide picks it with `data-scene`, a
  fragment with `data-scene-step`.
- The exception to the enter rule: the chain of balls (actor `chain`, slide 3) enters ball by ball from the right edge (its `build`, linear
  in 2.2 s), not as one block. Its fold follows a path recorded at load by a small simulation (`Stage3D.foldPath`), in 2.4 s.
- The helix of slides 4 and 5 (actor `helix`, `src/helix.js`): it is built ball by ball as the chain. On slide 5 it first turns to the top
  view, then changes into the wheel of paper figure 2, then its letters come in (going back: the reverse order). The timing of each key
  (delay, duration, curve) is set in `Stage3D.goTo`. The residue vectors are added into the moment one by one (3.6 s); going back, in one
  movement. The moment is drawn at a fixed scale (15 A for the full sum), so that it stays inside the wheel.
- The residue cloud of slide 6 (actor `cloud`, `src/cloud.js`): single residues in the PCA frame of paper figure 1c, which move to the means
  of their bins. When the plane comes in, the square fades in, then the points are projected on it (0.6 s), then it turns to face the camera
  (going back: the reverse order); set in `Stage3D.goTo`.
- The circuit slides 7 and 8 (actors `circuit` and `acts`, `src/circuit.js`, paper figure 3): the steps of slide 7 are sequences driven by
  one key each (`fit` 3 s, `deal` 6 s, `drop` 3.4 s; going back, one movement); the loop of bullet 1 is driven by the time since the step
  started, so it starts again at each visit. The part of the head outputs outside the moment plane (before they drop on it) is drawn, not
  measured; their parts in the plane are the values of figure 3.
- Slide 9 (Helix Face Angle): the wheel enters as one block (no ball-by-ball build for wheel states), then the `face` key plays (arrow up
  at 0 degrees, the rest of the wheel dimmed); entering a state sets `face` back to 0 so that it plays at each visit. Then an endless loop
  (FACE_RESIDUES and FACE_LOOP in `src/helix.js`): one residue after the other, the sector builds up in 1.3 s while its angle counts up in
  degrees, it stays 3 s; the loop starts when `face` reaches 1. The protein steps use `proteinB` with `counted` (the 34 CA atoms of the buried side, `protein_extras.json` "buried") and `side`
  (the blue arrow and its label).
- Slide 10 (The Helix Face Angle Circuit): the plot of the 180 heads of layers 22 to 30 (the heads of the ablations of figure 3b) is SVG
  from `src/heads.js`; `src/main.js` sets `data-step` (the number of visible fragments) on each slide and `src/style.css` dims or highlights
  the bars for each step. The fixed-offset heads (bars and the bold words) use one colour, `--fixed-offset` in `src/style.css` (the blue of
  the head of figure 3).
- Slide 11 (Steering Helix Face Angle, actor `steer`, `src/steer.js`, `src/steerplot.js`, data `tools/export_steering.py`): the PCA of figure
  1 (helix face angle), the ellipse fitted to it, a red sphere that moves erratically (a fixed pseudo-random path, driven by the time since
  the step started), then (`swing`) back and forth between 0 and 180 degrees; the SVG plot (probabilities of the example residue of figure
  4a, every 5 degrees, linear between them) and E[H] follow the angle of the sphere. Slide 12 (Conclusion) has no 3D.
- Each visit of a slide plays the same way: the turn of `spin` starts from zero when an object comes back, and an object turns back to zero
  when the next state has no spin.

### Reliability
- No request to another site at run time: fonts, reveal.js and Three.js are bundled, assets are in `public/`. The built `dist/` works offline.
- Every slide with 3D has a `data-fallback` image, shown when WebGL is not available or the context is lost.
- 3D assets are exported by `tools/export_assets.py` from the biomanifolds data (run from the biomanifolds root:
  `uv run --with trimesh python local/mats11-slides/tools/export_assets.py`). Do not edit `public/models/` by hand.
  The residue cloud of slide 6 comes from `tools/export_cloud.py` (it also gives the train set size of the slide text).
  The circuit data and the attention cards (`public/cards/`) come from `tools/export_circuit.py` (it loads ESM-2 150M for the head weights).
  The helix sequence, its colours and the hydrophobicity key come from `tools/export_helix.py` (`uv run python local/mats11-slides/tools/export_helix.py`).

## Work

- Local server that matches Cloudflare Pages (systemd user services on marcos-machine, port 8788, Tailscale
  http://marcos-machine.tail43bd00.ts.net:8788): `slides-watch` runs `vite build --watch` (the production build), `slides-pages` runs
  `wrangler pages dev dist` with live reload. Build errors: `journalctl --user -u slides-watch -f`.
- Check a change in a browser before reporting it: headless Chromium screenshots for still states (use a new `--user-data-dir` for each run,
  or the old build is cached), Playwright with real time for transitions (headless virtual time does not advance the animation), and the
  browser console for errors.
- Push only when the user asks: a push to `main` deploys to the public site.
