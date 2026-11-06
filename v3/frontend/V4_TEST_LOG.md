# v4 test log

Branch `v4-dashboard`, base `36d0a83` (v3 + landing page). Stack for the smoke test: `run.command 3`
(vehicle :8200 + dashboard API :8000 + Vite :5173, auto-paired, sedan unit 8), Google Chrome 155 driven by
Playwright with a fake microphone (`node e2e/smoke.mjs`).

## Before (v3, 17 Oct 2026)

| Check | Result |
|---|---|
| `pytest` (repo root, `tests/`) | 72 passed, 3 skipped |
| `npm test` | 26 / 26 pass |
| `npm run build` (tsc, then vite) | built |
| `node e2e/smoke.mjs` | 16 / 16 pass, no console errors |
| x-ray GLBs, unmodified `convert_models.py` run twice | byte-identical (`shasum` below), so the after-check is `shasum` |

```
27e922a8e3696445efafa2a2284e21e29e69c62d  coupe.glb
61a81b18874d79ff6972ee5fcb43d756b09c6ae7  hatchback.glb
04348db4fe1f800c15a7926399e767fce4fd49d0  pickup.glb
2a4cdbdd81c0ad159bfe2314b5d6908864f18038  sedan.glb
254f6e62bb26d9a901f89f54523c2811e086b688  suv.glb
```

Smoke detail: live frames 1 Hz · Mark serviced · Health check 8 checks · Live drive chart moves ·
Signature lab verdict + detectors · samples healthy_071 → unsure, misfire_072 → misfire,
belt_issue_031 → belt_squeal · upload → misfire · live mic → `/api/live-audio/analyze` 200 ·
vibration live 19 frames · CSV analyze · Insights · Evidence 11 tables · Ask answers · Health report.

## After (v4, branch `v4-dashboard`, 17 Oct 2026)

| Check | Result |
|---|---|
| `pytest` (repo root, `tests/`) | 72 passed, 3 skipped (unchanged) |
| `npm test` | 47 / 47 pass (26 existing + ladder 10, director 9, contrast 2) |
| `npm run build` (tsc, then vite) | built; the 3-D stage is its own lazy chunk |
| `node e2e/smoke.mjs --v4` | 17 / 17 pass (the 16 above + "Activate sixth sense"), no console errors |
| `node e2e/v4-check.mjs` | 8 / 8: same canvas after 10 rapid switches, one GLB per session, `?page=evidence` fetches none, 30 / 30 tab pairs, Health check framing for all 8 checks, idle stage on Insights, no console errors |
| `node e2e/intro-check.mjs` | 19 / 19: dots identical (0.00 px) at 1440x900 and 1280x800, full intro click → usable cockpit 6.46 s, painted car freed (GPU textures 43 → 5), `?intro=1` dropped, Back restores the landing, short intro 1.77 s, Esc skip ~0.2 s, direct visit has no intro, reduced motion fades straight in |
| `node e2e/ladder.mjs` (step 1) | knock 61 "Drive moderately", belt 85 "Service required", oil pressure 40 "Stop safely", healthy 100: Cockpit, banner, Health check and report agree |
| `node scripts/check-paint-alignment.mjs` | 5 / 5: bodies within 0.01 cm, front lamps within 0.00 cm |
| x-ray GLBs from the default `convert_models.py` after adding `--paint` | byte-identical to the step 0 hashes |
| Single-port mode (`:8000`) | `/` 200, `/dashboard` 200, `/models/paint/sedan.glb` 200 (1.97 MB), `/audio/idle.mp3` 200, `/audio/starter.mp3` 200 |
| Lighthouse 12.8 desktop, `:8000/dashboard` | performance 83 (FCP 1.6 s, LCP 2.1 s, TBT 0 ms, CLS 0.002). The mobile preset (4x CPU, slow 4G) scores 23: the brief's target is a MacBook |
| `git diff --stat main` outside `frontend/` | `blender/convert_models.py` (additive `--paint`), `docs/V4_BACKEND_CONTRACT.md` (new) |

## Bug B6: the car takes too long to appear (17 Oct 2026)

Measured with `node e2e/load-timing.mjs [--throttle]`: the median of 3 runs, in ms from DOMContentLoaded, on
`/dashboard?page=overview`. The marks come from `src/lib/timing.js` (`window.__apTiming`). "Throttled" means 4x CPU
and 40 Mbit/s with 20 ms latency. The ~8 s seen on the target laptop did not reproduce on this M4, so throttling is the
stand-in for it.

| Run (throttled) | Before: full fade-in | After: car visible | After: full fade-in |
|---|---|---|---|
| dev, cold cache | 2910 | 1410 | 1843 |
| dev, warm | 1589 | — | 1064 |
| single-port `:8000`, cold | 2395 | — | 1447 |
| single-port `:8000`, warm | 1204 | — | 835 |
| re-style hitch (zone or theme change) | ~300 | | 0 on 3 of 4 rows; 52 on dev cold, taken from the theme switch's style recalculation |

Unthrottled, after the fix: dev cold 765, warm 703; single-port cold 690, warm 683; re-style hitch 0.

There is one GLB request per run, and it starts before DOMContentLoaded (the `<link rel=preload>` in
`dashboard.html`).

What changed:
- The last car type is preloaded.
- The car is built once per type. Zone and theme changes only re-colour the materials.
- Feature edges and silhouette adjacency are computed in a Web Worker. The outline then fades in over 0.2 s.
- The first fade-in takes 0.5 s.
- The x-ray GLBs are meshopt-compressed.

| x-ray GLB | Original (`blender/out/`) | meshopt (`public/models/`) |
|---|---|---|
| coupe | 3.35 MB | 1.05 MB |
| hatchback | 0.37 MB | 0.13 MB |
| pickup | 0.86 MB | 0.31 MB |
| sedan | 3.86 MB | 1.25 MB |
| suv | 4.46 MB | 1.35 MB |
| total | 12.9 MB | 4.1 MB |

`scripts/build-xray.sh` rebuilds `public/models/` from `blender/out/`. The originals are what
`blender/convert_models.py` writes, and they are also in git history. The new hashes:

```
12686f9c4eb96a73c85ec6fe3eb5886d774476b3  coupe.glb
c2f2d2d8b36b9548bb632d23721b1ed9d3680e60  hatchback.glb
21347de69617ee10df81261116f77a546dfb84df  pickup.glb
69a68ded3c0818e30bad33fb1ebe6fd27dda739b  sedan.glb
80c527ee9fe198de95d1d2875e985ce888bbcf22  suv.glb
```

Checks after the change:
- `scripts/check-paint-alignment.mjs`: 5 / 5 within 0.02 cm.
- Pinned-pose screenshots before and after meshopt: Cockpit 0.14 % and Signature dive 0.16 % of pixels differ by
  more than 24/255. They look the same.
- `tests/carGeometry.test.js`: the worker's feature edges match three's `EdgesGeometry` on 4 shapes.
- `npm test`: 56 / 56.
- `e2e/v4-check.mjs`: all passed.
- `e2e/intro-check.mjs`: all passed (full intro 6.46 s).

Fixed in the same commit:
- Since B2, Escape and letter keys gave `Number(key)` = NaN, which passed the tab-key guard (a page error during the
  intro skip).
- The B14 event labels could still overlap when the two markers were about 10 s apart. Rows are now 15 px, and a
  label tries the other side of its line before it drops a row.

## Bug B7: the launch intro's black slab, and the garage left over after D6 (17 Oct 2026)

Each intro was recorded at DPR 2 with `node e2e/intro-record.mjs <dir> full|short dark|light`. The recorder takes
every frame Chrome's screencast delivers: 35–55 fps when run alone, 19–24 fps inside `v4-check`. It flags:
- **slab:** a straight hard edge between near-black and lit pixels, over 30 % of the frame and at least 3 px deep on
  both sides;
- **lingers:** more near-black than the settled cockpit 0.7 s after D6.

It also checks:
- that the full intro's beats arrive in order;
- that the short intro shows the x-ray car under the headlights.

| Recording | Before | After |
|---|---|---|
| short, dark | 63 frames flagged (slab, 77 % of the frame wide); car not visible | 0 flagged; car in 29 frames before D6 |
| short, light | car not visible | 0 flagged; car in 13 frames (in daylight) |
| full, dark | 11 frames flagged (black background and floor over the cockpit after D6) | 0 flagged; lamps > caption > scan > D6 |
| full, light | (not recorded before) | 0 flagged; lamps > caption > scan > D6 |

Causes:
- **The slab.** In the short intro, `B.d3` is undefined, so the pool's opacity and `scene.environmentIntensity` were
  NaN. The NaN pixels spread through the bloom's low-resolution mips as hard black blocks. The render size was
  already correct.
- **The haze.** The short intro's camera sits inside the low-beam cones, which washed the screen grey.
- **The trapezoid.** The garage (black background, floor, pool) stayed until the end of the intro, 1 s after the
  cockpit had assembled.

Fixes:
- The garage terms are 0 in the short intro, and the beams are full-intro only.
- At D6 the floor, pool, strip, beams and scan are removed. The composer stops, and the background fades to
  transparent over 0.5 s while the backdrop fades in.
- The composer targets have 4x MSAA at size x DPR.
- The short intro has fog set from the real camera distance, and daylight in the cream theme.
- `?intro=full` and `?intro=short` force a version, documented in `docs/V4_NOTES.md`.
- Switching from the full to the short intro mid-compile no longer disposes materials that `gl.compileAsync` is
  still checking. This threw "reading 'isReady'" under load.

Stills of each beat at DPR 2 (`e2e/intro-frames.mjs <dir> dark|light full|short 2`): edges are sharp, and the
paint is antialiased.

Checks:
- `e2e/v4-check.mjs`: all passed, including B7 short and full, and `?intro=full` after an intro has played.
- `e2e/intro-check.mjs`: all passed in 6 consecutive runs. The 2 runs straight after the StageCanvas edit timed out
  waiting for the first headlights event. The likely cause is the dev server recompiling the edited modules on the
  first load, but this isn't confirmed. On a timeout, the check now prints the events it did see.

## Bugs B8, B10 and B17: tab switches (26 Oct 2026)

- **B8:** `e2e/v4-check.mjs` now samples every frame of all 30 tab switches. It counts the panels on screen
  (opacity above 0.15, inside the viewport). After the first 250 ms no frame may be empty: passed, 30 of 30.
  - New base delays: dive 0.6, pull-out 0.35, glide 0.15, lights down 0.1, lights up 0.25, slide 0.05 s.
  - The old panels' 0.18 s fade starts 50 ms before the new panels, so the two cross-fade (`panelLeave`).
  - One run showed a 260 ms gap on Live drive → Signature lab while the vehicle's engine was switching off. That
    swaps the Signature lab layout mid-transition. It didn't recur with the engine running.
- **B17:** `.content.entering` never cleared. It is now removed when the last panel's entry animation ends, with a
  timeout fallback. This was also the cause of most of B8's gaps: a page still carrying the entry animation lost
  its panels at once when left. v4-check confirms no `.content.entering` remains 4 s after a switch.
- **B10:** not reproduced. After each of the 9 car tab → no-car tab switches, within 1 s:
  - the log says `lightsDown/away`;
  - `renderer.info.render.frame` stops;
  - a canvas-only screenshot (everything else hidden) has 0 lit pixels.

  The check is in v4-check. No code change.
- **Checks:**
  - `npm test`: 57 / 57 (new B8 timing test).
  - Build OK; `pytest` unchanged (72 + 3 skipped); `v4-check` all passed twice with the engine running.
  - `intro-check` passed 1 of 3 runs. One full intro fell back to the short one because the painted SUV loaded
    late, and one short intro took 1.81 s against a 1.8 s cap. That intro is replaced by spec 5A.

## Bug B15: dark boxes behind the glass (26 Oct 2026)

**Changes:**
- Panels animate `opacity` and `transform` only (no `filter: blur` on entry or exit).
- `.main { isolation: isolate }` and `.car-stage { contain: strict }`.
- The canvas is hidden (`visibility: hidden`) whenever the stage stops rendering. That only happens once nothing is
  visible.
- Any scroll of `.main` wakes the stage.
- **Nested glass:** none found. On all six tabs no element with `backdrop-filter` sits inside another one, so the
  "one level of glass" rule already held.
- `isolation: isolate` doesn't change the glass. Screenshots with and without it differ less than two screenshots
  400 ms apart (live data).

**Check:** `node e2e/glass-check.mjs`, also run by v4-check, in both themes, 8 / 8. It records the screencast
(~55 fps) while:
- scrolling Signature lab top → bottom → top;
- switching through all six tabs twice;
- idling 20 s on Signature lab.

It flags a solid box (≥ 36 blocks of 8 × 8 px, ≥ 48 px each way) that is more than 8 levels darker for one frame than
the frames on either side. It also counts frames where the canvas is hidden while the car should show: 0.
- **Self-test:** `--inject` flashes a half-black 400 × 300 box for one frame. It is caught in both themes.
- **False positives:** looser settings flagged moving edges during switches and the 30 px Model agreement barcode
  redrawing. Those are why the box size limits are where they are.

**Composited layers on Signature lab (CDP LayerTree):**
- With the old `.main` and `.car-stage` styles: 41. Now: 40 (light theme: 38).
- Mid-switch: 51 both with the old blur keyframes and without.
- So the change doesn't reduce layers much. Its effect is that panel animations no longer carry a `filter`.

## Bugs B11, B12 and B16: nothing clipped or spilling (26 Oct 2026)

- **B11:** `Record demo` is full width. Share is a 28 px link icon in the tile's top-right corner
  (`aria-label="Copy share link"`, title "Copy link", a check for 1.5 s after copying).
- **B12:** the share list was already the top 3. The guidance line is clamped to two lines and the title to one.
  The tile is left out whenever the Recognition card would overflow, and comes back when there is room
  (ResizeObserver).
- **B16:** Signature lab's grid has a minimum height instead of a fixed one, and its first row is at least as tall
  as the Detectors card's content. The card grows instead of scrolling, so "Mark serviced" is never cut. The side
  list keeps its own scroll (`contain: size`) and doesn't set the row height.
- **Check:** in v4-check, both themes at 1280 × 800, 1440 × 900 and 1465 × 806, all passed:
  - the record tile holds both controls, idle and while recording;
  - the guidance tile is whole or absent, and absent when the card is forced to overflow;
  - "Mark serviced" is inside its card and cell, also with a 40-sentence note.
- The live states (knock, overheating, belt, healthy) were checked only as the vehicle happened to be. The forced
  cases above stand in for the longer ones.
- **Suite:** `npm test` 57 / 57, build OK, `v4-check` all passed, `smoke --v4` all passed, `pytest` unchanged.

## Spec 5A, the ignition intro: phase 1, the hold (26 Oct 2026)

It runs behind the development flag `/dashboard?intro=ignition` until phase 5 makes it the default. The spec-02 intro
still plays on `?intro=1`.

**The scene:** the paired car's painted model on the persistent stage (`intro/ignition/scene.js`, a `kind:
'ignition'` intro in `StageCanvas`).
- **Framing:** head-on, about 48 % of the width, low.
- **Lighting:**
  - A dim environment of two thin strips: one low and far in front (the bonnet's leading edge, the badge, the
    grille), one overhead (the roofline).
  - One very dim rim light.
  - Tinted, slightly rough glass, so no highlight reads as a lamp in the windscreen.
- **Lower body:** fades into the mist by world height (alpha and colour, premultiplied).
- **Post-processing:** `postprocessing` with ACES, threshold-1 bloom, 4× MSAA and half-float targets.
- **The mist:** a 1:1 port of the mockup's SVG feTurbulence layers (`Mist.jsx`, `ignition.css`). Back, puffs and mid
  sit under the transparent canvas; front, pushes, vignette and grain over it. The same camera drift (16 s) runs on
  the canvas and the mist.
- **The overlay** (`Ignition.jsx`, portalled into `<body>`):
  - Brand, live rpm, Skip.
  - Eyebrow `SUV · unit 8 · engine off · last check` with the health chip (rung colour, `colors.js`).
  - `Give it a pulse.` and the sub line.
  - The 96 px Start control (0.6 s hold fills the ring; Space works too; releasing cancels). With no car paired:
    `No car paired` and Pair (opens the pairing drawer).
- **Checks:**
  - Frame time in the hold: 16.7 ms average, 17 ms worst (1440 × 900, M-series).
  - Esc and Skip end the intro: cockpit shown, car on screen, no page errors.
  - `npm test` 60 / 60 (new colour and framing tests), build OK.
  - `v4-check` and `intro-check` all passed (the default dashboard is unchanged); `pytest` unchanged.
- **Not yet:**
  - The lamps' halo rings (grey at 0.09 in the hold) come with the lamp build in phase 2.
  - The paired car during this phase was the SUV, so the framing was checked on it; the sedan comes with phase 2's
    lens work.
  - The dev-only `?ignOff=1` shows the engine-off hold while the vehicle runs.

## Spec 5A, the ignition intro: phase 2, the eyes (27 Oct 2026)

Still behind `/dashboard?intro=ignition`. Dev-only `?ignEyes=1` opens the eyes 1.2 s after the car is in (no engine
start yet, that's phase 3); dev-only `?ignRung=none|advisory|warning|critical` forces the colour.

- **The lamps** (`intro/ignition/lamps.js`): found from the model's `light_front_*` / `headlight(s)-frame*` meshes in
  the front of the car, without the low fog lamps (sedan: 0.377 × 0.179 m each). One mesh across both lamps (the
  pickup) is split in the middle, a missing side mirrors the other, and no lamps at all (the hatchback) falls back to a
  place from the car's box. On each lamp, one light plane just in front of the glass, drawn by one shader in the
  mockup lamp's own units: its lens path, two halo rings, the bottom strip.
  - **Unlit:** grey rings at 0.09, the strip at 0.07, a highlight along the lens top, pin-points on the projectors.
  - **Lit:** per guide a near-white core (×4.2), a saturated tube (×2.4) and a soft bloom, clipped to the lens; the
    lens interior washed in the colour (brightest along the bottom); a faint ring reflection in the cover; a soft
    veil around the lamp. The rings are larger than the mockup's (r 45 / 51 for 38 / 44) so the lens cuts their tops
    and bottoms: ")(" arcs as in ref 01, not donuts.
  - **The lid:** an upper eyelid along the lens brow (12.3°, mirrored on the right lamp), feathered ±9 mockup units,
    applied in the shader to every lit layer, so the threshold-1 bloom only sees the uncovered light.
- **Timing** (`intro/ignition/lid.js`, tested): the spec's lid table with the mockup's easing per segment (sliver,
  hold, ease-out opening, narrowed glare); a brightness swell while the lid passes the rings; the right eye 30 ms
  late; the glare streak at 1.8 s settling to 30 %; reduced motion fades the eyes on in 0.3 s.
- **Beams** (`Beams` in `Mist.jsx`): the mockup's tinted beam fog and floor spill, placed under the lamps on screen
  every frame (`store.intro.screen`), on 1.8 s into the blink over 1.4 s.
- **Checks:**
  - Frames at t = −0.5, 0.3, 0.7, 1.3, 1.8, 2.2 and 3.5 s in all four colours, compared with refs 01 / 02.
  - Frame time through the blink: 6.3 ms average, 24 ms worst (1440 × 900, Chrome, RTX 4060 laptop at 165 Hz).
  - `npm test` 78 / 78 (new lid tests), build OK, `pytest` 72 passed, 3 skipped.
- **Not yet / short of the spec:**
  - The rings are drawn on a plane, not torus meshes; head-on they read the same, at an angle they don't. To revisit
    when the camera moves (phase 4).
  - The beams light the DOM mist and a floor spill only. 3-D spot lights on a floor, and the lamp colour on the
    bodywork, come with the floor and gloss (phase 4).
  - Only the sedan was checked on screen (it was the paired car). The other types' lamp placement is untested.
  - Two white glints at the badge and the lower grille already bloom hard in the phase 1 hold; worth taming.
  - `e2e/intro-check.mjs` now fails on `?intro=1`: the spec-02 intro plays its short version in a fresh browser.
    The ignition intro replaces it in phase 5.

## Spec 5A rework after Krish's phase 2 review: wake, approach, floor (27 Oct 2026)

Spec §5R (`docs/intro-ref/TORQUETWIN_V5_IGNITION_INTRO.md`). Still behind `/dashboard?intro=ignition`; dev
`?ignEyes=1` starts the wake, `?ignRung=` forces the colour, `store.intro.debugT` freezes the clock for frames.

- **Earlier review fixes (same day):** front wheels modelled steered 26.5° straightened (`wheels.js`, only the
  parts on the hub turn); mist 40 % fainter, swaying on irregular paths with the wind to the left; the lamps' light
  confined to the model's own lamp (stencil) with a 3 % halo; rings fitted to the model's lens (`lensfit.js`).
- **The lamps:** as `Headlight-lamp-light.png`: two rings cut only at the top, blue-tinted projector lenses,
  reflector bowls, a chrome strip; engine off, only thin white catch-lines (`engine_not_started.png`). The brow
  LED, bottom strip, lid, glare streak, light cones and DOM beam columns are gone. The beam columns' top edge was the
  hard line through the mist at the lamps' height.
- **The wake** (`wake.js`, tested): each ring from its bottom up both sides in 0.7 s, the inner ring first, the outer
  90 ms later.
- **The approach:** the car rolls from 32 % to 50 % of the width in 3.8 s (gentle start, long deceleration), wheels
  spinning with the distance, the camera turning to follow, the body emerging from the dark.
- **The floor** (`floor.js`): three's Reflector at half resolution with a mipmap blur, a wet / dry noise, the lamps'
  light pool in the health colour; additive, so the mist still shows. The halos are left out of the mirror.
- **Checks:**
  - Frames at engine off, the wake (0.15–1.0 s), the approach (25 / 50 / 75 / 100 %), in red and white.
  - Frame time through wake and approach: 6.7 ms average, 12.1 ms p95, 18 ms worst (1440 × 900, RTX 4060).
  - `npm test` 82 / 82, typecheck and build OK, `pytest` unchanged.
- **Not yet / short of the references:**
  - The badge and grille-centre glints still flare a little; §3 wants two small highlights there.
  - A faint smudge of the lamps' reflection remains at the very bottom edge mid-approach.
  - Only the sedan was checked; the other models' lens fits are untested.
  - The detailed sedan (subdivision on) is still waiting on the Sketchfab source.

## Spec 5A phase 3 and Krish's second review: start, angel eyes, the metal body (27 Oct 2026)

- **Start → crank → catch** (`Ignition.jsx`, `crank.js` tested): a completed hold makes the vehicle laptop's own
  start call (`POST /vapi/control {ignition:true}`); copy `… · cranking` / `Waiting for a pulse…` / live rpm; the
  lamps wake once the live link holds 500 rpm for 0.5 s (`Pulse found.`); no catch in 8 s → `Didn't start. Try
  again.`; a refused call (another laptop) → `Start it on the vehicle laptop.`, still waiting for the catch. An
  engine already running, or started from the vehicle laptop, wakes the lamps from the hold. Tested for real with
  the vehicle node: engine off, hold Start, caught in 1.47 s, lamps woke, car rolled in, no page errors.
- **Angel eyes:** each ring one even, solid line in the health colour with a soft edge (the white core in a
  coloured tube read as neon); the 3 % halo is gone (it bled past the car); tighter bloom (0.7, radius 0.3); the
  rings fitted to the lens's front-facing part only (vertex normals), so none sits on the part wrapping round the
  corner.
- **The metal body:** a dark studio for the clearcoat (overhead softbox along the car, side strips, the low front
  and high rear strips), up to 0.9 as the car comes close; a light ahead of each lamp in its colour, so the bumper,
  grille and bonnet edge catch the lamps.
- **Checks:** frames engine off → wake → approach in red and white; frame time 7.0 ms average, 12.2 ms p95, 24 ms
  worst (1440 × 900, RTX 4060); `npm test` 85 / 85, typecheck and build OK, `pytest` 72 passed, 3 skipped.

## Spec 5A, Krish's third review: the pitch-black "eye" look (27 Oct 2026)

From his target image and prompt (rings stay in the health colour, his choice):
- **The eye:** the inner ring (nearer the grille) still wakes first, then settles to 22 % once the outer ring is lit
  (`innerLevel`, `wake.js`, tested); the outer rings dominate.
- **Pitch black:** the room's light on the body peaks at 0.34 (was 0.9), rim 0.07; the overhead and side
  softboxes are thin lines and the paint's base roughness 0.2, so the body is a silhouette with razor-sharp glints
  only (bonnet crown, grille edges, mirror caps), no light blobs. The lamps' gleam on the bumper is a tenth of a
  candela over 1.1 m. Bloom 0.5, radius 0.28.
- **Smoke:** darker tiles (grey ~0.6), the layers lower (56 / 62 / 70 % from the top) and 35 % fainter again.
- **Floor:** the light pool about a third of before, the reflection 0.1.
- **Checks:** frames engine off → wake → approach in red and white; the real start again (caught in 1.35 s, no page
  errors); 6.9 ms average, 12.2 ms p95; `npm test` 86 / 86, typecheck and build OK.

## Spec 5A, Krish's fourth review: the lamp shape and the metal outline (27 Oct 2026)

Target: his screenshot of a dark sedan whose roofline, pillars, bonnet shoulders and mirrors are traced by a thin
edge light, with thick bright rings that nearly touch (kept as a reference only, not copied into the repo).
- **Rings** (`lensfit.js`, `lamps.js`): a thick solid band (about 14 % of the ring's radius across) instead of a thin
  line; bigger rings that fill the lamp (the top ~15 % of the diameter cut straight by the brow, the bottom inside
  with a margin); positioned at 28.5 % and 71.5 % of the lens, so the two nearly touch (a gap of ~5 %); the
  projector lens 36 % of the ring.
- **The edge light** (`scene.js`, `fadeBottom`): a thin grazing-angle highlight on all the paint, glass and trim
  (a smoothstep on `1 − |N·V|`, squared, in a cool grey): a trace engine off (0.22), 0.55 once the car has come
  in. It outlines the roofline, the A-pillars, the bonnet's shoulders, the mirrors and the fenders, and fades
  with the rest of the car toward the underbody.
- **Checks:** frames engine off → wake → approach in red and white; the real start again (caught in 1.47 s, no page
  errors); 7.0 ms average, 12.2 ms p95; `npm test` 86 / 86, typecheck and build OK.

## Spec 5D: the ignition screen's look, six look-dev rounds (27 Oct 2026)

Spec `docs/intro-ref/TORQUETWIN_V5D_IGNITION_LOOK.md`; references in `docs/5d-reference/`, rounds in `docs/5d/`
(`round-N.md` scored on the frozen `?lookdev=1&state=cranking` frame and on the real end of the roll-in).
- **Model (§2.1):** sedan.glb 1.97 MB, ~110k triangles, 124 meshes, 17 materials; coupe.glb 1.53 MB, ~114k
  triangles, 84 meshes, 10 materials; both meshopt, smooth normals, separate front-lamp meshes, no outline pass (the
  "strokes" were my fresnel edge light, now gone). No `hero-coupe.glb`; the intro always uses our coupé (Krish).
- **Lamps:** our own units over the model's (whose lamp meshes take the body paint), sized from the car (24 % ×
  10 % of its width) at the model lamps' outer edges: a slanted housing, a recessed smoked-chrome interior behind a
  bevelled rim (real depth and parallax while rolling), two thick crisp rings, small dark projectors, the LED eyebrow.
- **Light:** a black studio, two soft strips above the wings and two vertical strips front-left/right; paint
  `#07080a` / 0.2 / 0.3 / clearcoat 1; ACES at 0.9; bloom 0.9 / 0.85 / 0.45; no floor.
- **Smoke:** ~120 canvas-noise sprites in three layers, soft against the car's depth (a half-resolution pre-pass),
  drifting left to right; the DOM fog is gone (vignette and grain stay).
- **Framing:** the roll-in stops at 40 % of the width, the lamp line ~56 %, the bumper bottom ~76 %.
- **Text:** 5D §7 sizes and greys.
- **Checks:** all 12 checklist items ✅ in round 6 on both frames (notes in `round-6.md`); 6.1 ms average frame time
  through wake and roll-in (1440 × 900, RTX 4060); a full real run (hold → Start → crank → catch in 0.95 s → wake →
  roll-in, `docs/5d/fullrun-*.png`), no page errors; `npm test` 87 / 87, typecheck and build OK, `pytest` unchanged.
  The HUD → dashboard step (phase 5) is not built yet.
- **Still short of the target:** the coupé's softer, smaller nose and grille; the edge highlights fainter than the
  target's; the smoke more even than its billows.

## Spec 5D add-on: image-based headlamps, smoke as a ground bed (27 Oct 2026)

Spec `docs/intro-ref/TORQUETWIN_V5D_ADDON_LAMP_TEXTURES.md`; rounds 7–8 in `docs/5d/`.
- **The lamp kit** (`public/intro/lamp/`, Krish's own images): off, on, glow, mask, the preview. The chat delivered
  them as RGB on white, so the mask (tightened) is the alpha. `imageLamps.js`: a base layer (the off image at the
  room's light, alpha = mask) and an emission layer (on − off, tinted with the hot core kept white, gained so only
  the rings, projector and strip bloom); the lid's edge parallel to the measured LED strip (slope −0.26), mirrored
  with the image for the left lamp. Each lamp 23 % of the front width, outer ends on the model lamps' edges. The
  procedural lamps stay behind dev `?lamps=procedural`.
- **Smoke:** a ground bed (dense to the bumper line, gone by the lamps' bottom, only the side plumes rise), crossing
  the lower bumper and the wheels; darker under the car (and a contact-shadow plane); two soft pools of lamp light on
  the ground ahead of the lamps; a 0.15 m soft fade.
- **Framing:** measured on the compares, the roll-in now ends with the car 40 % wide (the target ~39 %).
- **Not done:** a separate additive spill of the lamps onto the bodywork (add-on §3); the bloom does that job, and
  Krish asked earlier that the body's light be the room's, not the lamps'.
- **Checks:** the add-on lamp checklist all ✅ (`round-8.md`), `lamp-tints.png` in every health colour; 6.2 ms
  average frame time; the real start caught in 1.16 s, no page errors; `npm test` 87 / 87, typecheck and build OK.

## Spec 5D add-on 3: the lamps in the car's own openings, the smoke as a fog platform (27 Oct 2026)

Spec `docs/intro-ref/TORQUETWIN_V5D_ADDON3_LAMP_FIT_SMOKE_LIMIT.md`; rounds 9–11 in `docs/5d/`. Add-on 2 never
arrived (Krish: skip it): round 8's contact shadow and studio strips stand in for its §3–4, and there's no floor.
- **Lamps, route 1a:** `imageLamps.js` projects the kit onto the model's own lamp meshes (`light_front_{l,r}_1`–`_5`;
  `_1` is the lens and covers the opening front-on). `lampFit.js` renders the opening front-on into a mask and fits
  an affine from it to the image's interior (its own frame cropped off: the LED strip on the opening's top edge, the
  rings in its widest part). The lamp sits 4 mm behind the lens, with a 7 px shut-line and a glass layer with a faint
  top highlight; the faces that wrap round the corner go dark. §1d all ✅ in white and red. The model's opening is
  ~5.4 : 1 against the image's ~1.9 : 1, so the rings stay a little oval. For a pixel-exact fit (route 1c),
  `node scripts/lookdev-compare.mjs --opening` writes `docs/5d/lamp-opening-front.png` and `lamp-opening-mask.png`
  (2048 px). Round 8's plane lamps stay behind dev `?lamps=plane`.
- **Found on the way:** in the real flow, round 8's lamps sat on `findLamps`'s fallback box. The car stood back for
  the hold when the model came in, and `findLamps` measures in the world. The fit is now made in the model's own
  frame.
- **The smoke bug:** each sprite's allowed rise (up to ~2.6 m, for the side plumes) was fixed at its spawn point on
  the frame's edge, while every sprite drifted across the whole 13 m band. Frozen at 8 / 60 / 180 / 600 s, the top
  60 % of round 8's frame read 12.8 / 38.6 / 29.6 / 26.5.
- **The new smoke** (`smoke.js`):
  - **Fog platform:** three flat fBm layers (top at 0.24 m) with a horizon behind the car. The contact shadow
    darkens it; health-tinted lamp streaks run across it; the fog parts round the front tyres and settles within
    ~2 s.
  - **Sprites:** 40, each wrapping inside its own band: front-edge lumps ≤ 0.35 m, side wisps no higher than the
    bumper, a high haze with opacity ≤ 0.03.
  - **Rising haze (Krish):** a soft haze rising off the bed, fading out by 15 % of the frame's height above it
    (≤ ~0.57 m, under the lamps). This overrides the add-on's "nothing above the bumper" limit.
  - **No body fade:** the lower body no longer fades out; that fade left a black band under the bumper.
  - **Clock:** the smoke's time runs from the intro's start.
  - **Amount** (`scripts/smoke-amount.mjs`): it adds 1.42 (cranking) and 1.07 (idle) to the frame's mean brightness,
    against round 8's 9.39 and 8.41 (15 % and 13 %; the limit is 17.5 %).
- **`e2e/smoke-longrun.mjs`** (new; 3 minutes, frames at 0 / 30 / 60 / 120 / 180 s):

  | Case | Top 60 % | Lamps + bonnet | Result |
  |---|---|---|---|
  | Idle (`ignOff=1`) | 7.79 throughout | 8.31–8.35 | ✅ all checks |
  | Lamps woken (`ignEyes=1&ignOff=1`) | 10.17–10.22 | 33.71–33.93 | ✅ all checks |

  Strips: `docs/5d/smoke-longrun.png`, `smoke-longrun-eyes.png`. The idle case needs `ignOff=1`: a running engine
  wakes the lamps mid-run (it did once, the engine having been started from another browser).
- **Checks:**
  - Frame time: 6.2 ms on average, 6.2 ms p95.
  - `npm test`: 95 / 95, including new tests for the lamp fit, the band wrap and the smoke limits.
  - Typecheck and build: OK.
- **`e2e/intro-check.mjs`** (the landing → dashboard intro) stops at its second step on this laptop: the painted car
  takes over 2.5 s, so the intro falls back to its short version. It does the same on the committed code without this
  change, so it predates add-on 3.

## Spec 5D add-on 4: the coupé's lamp zone rebuilt for lamp kit v2 (27 Oct 2026)

Spec `docs/intro-ref/TORQUETWIN_V5D_ADDON4_RESHAPE_CAR_FOR_LAMPS.md`; round 12 in `docs/5d/round-12.md`.
- **Lamp kit v2:** Krish's eight `lamp-{left,right}-{on,off,glow,mask}.png` (665 × 420, with alpha) copied from
  `docs/Car lamps/` into `public/intro/lamp/`, replacing v1's right-hand images.
- **Route A** (Blender 5.2.3 is installed), built by `scripts/build-hero.sh`:
  - **Script:** `scripts/model/reshape_coupe_lamps.py` produces `public/models/paint/coupe-hero.glb` (1.62 MB,
    110,874 triangles) and `coupe-hero.json`.
  - **Outlines:** traced from the kit masks with the mounting tabs opened away (`scripts/model/lamp_outline.py`).
  - **Body changes:** the brow is pushed 1.5 cm forward; the old lamp parts are removed and the old lens is kept as
    body panel.
  - **New parts:** a recess, a lamp face carrying the image, a 3 mm rim and a glass layer.
  - **Not a boolean:** the opening is cut at load time by a discard in every car material (`lampZone.js`). Blender's
    boolean, even hole-tolerant, deleted the whole bonnet.
- **Decisions (Krish):**
  - **Placement:** the outer end 2.5 % in from the side, so the inner end lands 27.5 % from the centre, not the
    table's 9–10 %.
  - **Size:** 20 % of the width, the middle option. At the table's 24 % the lamp would have notched about 1 m into the
    bonnet.
- **§4 checks:**
  - **Opening vs outline (IoU):** 0.999 / 1.000 against the placed outline, and 0.997 / 0.998 against the kit masks on
    the faces.
  - **Placement:** width 20 %, outer gap 2.5 %, centre at 59 % of the front height, aspect 1.66 : 1, brow 15.2°; the
    outer end is 2.3× taller than the inner end.
  - **Silhouette:** front, side and top are pixel-identical before and after.
  - **Colours:** white and every health colour, on both lamps.
- **Fog** (Krish): the platform's top is 15 % of the screen's height above the ground at the car, about 0.33 m at the
  1440 × 900 stop framing. It replaces add-on 3's 15–25 cm.
  - **Amount:** it adds 1.30 (cranking) and 0.98 (idle) to the frame's mean brightness, against round 8's 9.39 and
    8.41.
  - **`e2e/smoke-longrun.mjs`:** all 8 checks pass.

    | Case | Top 60 % | Lamps + bonnet |
    |---|---|---|
    | Idle | 7.80–7.81 | 8.53–8.58 |
    | Lamps woken | 10.72–10.77 | 39.34–39.53 |

- **Checks:** 6.2 ms average frame time (p95 6.2 ms); `npm test` 94 / 94 (the add-on 3 fit's tests removed with
  `lampFit.js`; new zone, measure and lid tests); typecheck and build OK.
- **Removed:** add-on 3's projection (`lampFit.js`) and round 8's plane lamps (`planeLamps.js`, `?lamps=plane`).
  `?lamps=procedural` still shows the drawn lamps on the original coupé.
- **New dev flags:**
  - `?lookdev=zone`: the opening check (`lookdev-compare.mjs --zone`);
  - `?orbit=±12`: the camera turned round the car;
  - `?lampsOff=1`: the lamps stay dark.

## Spec 5B Part A: the black boxes (27 Oct 2026)

The full bisect is in `docs/BLACKBOX_BISECT.md`.

- **Where it happens:** Safari (WebKit) only. Chrome is clean.
- **The grey blob:** at the left panel's edge. It disappears only with `?noglass` or `?nocanvas`, so it is the
  backdrop blur re-sampling the live WebGL canvas.
- **The fix, Safari only:**
  - Solid glass (`--glass-mode`) on everything that can sit over the car.
  - The canvas pixel ratio capped at 1.5.
  - For all browsers: blobs as gradients moved with `transform`, and the light cone as a baked image (no CSS filter
    layers).
- **Measured:**
  - Safari, solid against the old frosted glass: worst grey smudge 22 vs 67, dark-patch frames 2 vs 31, 17 ms a
    frame.
  - Chrome: 0 dark boxes, 0 soft scroll frames and 17 ms a frame in both themes. `v4-check` (now with the Chrome
    repro), `intro-check`, `npm test` 60 / 60, build and `pytest` all pass.
- **Not reproduced in the ~5 fps window captures:** the dark patches behind the pins and the soft page while
  scrolling. Their likely causes are removed anyway; Krish to confirm by eye.

## Spec 5B Parts B–E: glossary, declutter, chart hover, Stethoscope (27 Oct 2026)

Part A (the black boxes) was already done and is skipped. No new black or grey boxes showed up during this work.
The grey smudge at the left panel's edge in headless Chromium is the same on the base commit (3388499): it is the
frosted panel blurring the bright car behind it.

**Setup.** Run in a cloud container: Linux, headless Chromium with software WebGL, the full stack started as for
`run.command 3`, and knock plus a front-left puncture injected on the vehicle node.

- **Part B.**
  - `src/copy/glossary.js`: one entry per term, with the spec's wording.
  - `<Term>` / `<Hint>` hover cards on solid glass.
  - A Details drawer on every tab: `components/details.jsx`, sections listed in `src/copy/details.js`.
  - `tests/glossary.test.js` checks the wording, that every Details term has a detail, and jargon coverage (no acronym
    in the pages' visible strings without an entry).
- **Part C.**
  - Signature lab per C2a/C2b; the KPI strip is removed.
  - The headline glow: a plain radial gradient.
    - Dark theme: the spec's page colour at .72 / .45.
    - Light theme: the cards' lighter cream at .97 / .9. The amber headline is only 4.8:1 on the cream page itself.
  - Mono only on numbers, and the lab's text in four styles.
  - The other tabs per `docs/COPY_AUDIT.md`.
- **Part D.** `charts/useChartHover.js`, applied to:
  - LineChart: the Spectrum card, Signals, the Cockpit signature, Insights, Evidence, Vibration and Stethoscope clips.
  - VBars, Heatmap, the Timeline, the operating-point scatter, the Evidence chart and the Cockpit sparklines.
- **Part E.** "Sixth sense" is now Stethoscope (labels, comments, the e2e text matches).

**Measured.**

- **Words on screen** (`e2e/copy-audit.mjs`, base commit → this branch). The counts move a little with the live
  state; these are the audit document's numbers.

  | Tab | Before | After |
  |---|---|---|
  | Signature lab | 693 | 358 (48 % fewer; one later run gave 290) |
  | Evidence | 1670 | 1144 |
  | Insights | 168 | 136 |
  | Health check | 111 | 91 |
  | Live drive | 176 | 160 |
  | Cockpit | 215 | 207 |

- **Repeated sentences:**
  - Signature lab: 1 → 0.
  - Cockpit: 1 → 0.
  - Live drive keeps "Puncture · front-left tyre" in both the banner and the alert list. The list is where Guidance
    leads.
- **Type** (`e2e/type-audit.mjs`, Signature lab, both themes).
  - Before: 11 sizes (54.72, 24, 20, 15, 14, 13, 12.5, 12, 11, 10.5, 10 px).
  - After: 5 sizes (54.72, 14, 13.5, 12.5, 11 px).
  - Families: 2 before and after (Geist, Geist Mono).
- **Mono → sans** (words only; numbers stay mono):
  - the Diagnosis sub-line (via the `Nums` helper)
  - the model names in Model votes
  - the timeline marker labels
  - the evidence chart's unit, bracket and marker labels
  - the dial's F1–F4 labels
  - the "ease off" label
  - table headers
  - heatmap category labels
  - tooltip headers (digits only in mono)
  - the Cockpit's "trim"
- **`e2e/layout-check.mjs`** at 1280 × 800 and 1440 × 900, both themes:
  - No overlapping blocks and no clipped text.
  - Headline and sub-line contrast, as the share of the pixels behind the letters that keep 4.5:1. The car's
    hairlines go down to 1.8:1 on single pixels.

    | Theme | Headline | Sub-line |
    |---|---|---|
    | Dark | 6.2 to 6.5:1 | 5.0 to 5.3:1 |
    | Light | 4.6 to 4.7:1 | 5.0 to 5.6:1 |

- **Chart hover:**
  - The tooltips read e.g. "5.86 kHz · This second −60.9 dB · inside knock band 5.5–8 kHz",
    "Deviation · 2.9 · 3.5 line · −55 s" and "90 °C · −48 s".
  - Keyboard (focus, ←, Shift+←, Esc) checked on Insights.
  - Frame time on Insights: 16.7 ms idle, 17.3 ms mean (16.7 ms p95) while the pointer sweeps a chart.
- **Unit tests and build:** `npm test` 68 / 68 (8 new), build OK. `pytest` 72 passed, 3 skipped (unchanged).

**Not run to the end here.**

- **`smoke.mjs` and `v4-check.mjs`** stop in this container on the base commit too, at the same step: a Playwright
  click whose wait never finishes while the software-rendered car starves the animation frames. `v4-check` passes
  its first four checks before that, on both the base commit and this branch. Krish to re-run both on a laptop with
  Chrome.
- **Safari:** not available on Linux. The hover cards and chart tooltips use solid glass in every browser (no
  backdrop-filter), so they add nothing to Part A's WebKit concern.

## Spec 5E: the landing loader, "AutoPulse" written as a signature (28 Oct 2026)

Spec `docs/intro-ref/TORQUETWIN_V5E_LANDING_LOADER.md`; notes and frames in `docs/loader/README.md`.
- **What changed:** the loader in `index.html` no longer shows the "AUTOPULSE" wordmark. A pen writes the name in
  Mrs Saint Delafield (about 1.1 s), then the crossbars, an underline flourish and `CALIBRATING SIGNATURES` under
  the right half. The counter, the bar and everything the loader waits for are unchanged, except that it can't leave
  before the signature has finished (about 1.95 s; the old floor was 1.1 s).
- **Built from the font, not typed in:** `scripts/loader/glyphs.mjs` (outlines) → `guide.mjs` (the pen's path, from the
  letters' own skeleton) → `inline.mjs` (into `index.html`). The font is not loaded at run time; Geist 500 is the only
  font added (the caption).
- **Checks (`e2e/loader.mjs --frames --checks`):** all pass.
  - **End state (1440 × 900, DPR 2):** first pass: the masked letters equal the unmasked letters (0 px differ by more
    than 12 %). Since the ink was slimmed (an even line, an orange marker added, 27 Oct), the check is "the slim ink
    lies inside the letters and keeps a real share of them" (67 %, 0 px outside). The flourish: 0 px differ.
  - **Real load:** the loader left 3.4 s after the pen started, the counter reached 100, `is-loading` was lifted, no
    console errors.
  - **Phone (390 × 844):** the signature is 80 % wide and the caption fits.
  - **Fallbacks:** reduced motion and "signature can't run" both work. A slow load holds the finished signature.
  - **Ignition:** `/dashboard?intro=ignition` never shows the loader.
- **Unit tests and build:** `npm test` 99 / 99 (5 new), typecheck and build OK.
- **Dev server:** `vite.config.js` now ignores `docs/`, `scripts/` and `e2e/` in its file watcher. Writing images
  there while the server ran crashed it twice (EBUSY on OneDrive).
- **`e2e/intro-check.mjs`:** unchanged, still stops at its second step on this laptop (as before).

## Spec 5F: finish the ignition sequence (28 Oct 2026)

Spec `TORQUETWIN_V5F_IGNITION_FINISH.md`. Frames in `v3/docs/5f/`. Decisions: the existing alarm banner announces an
alarm at hand-off (the 5C card doesn't exist); the cockpit's on-car Fuel chip will show fuel level; Launch switches to
ignition as the last step.

### Step 1: the swap under the scan line (§1)
- **What changed:** after the roll-in stops, a thin line sweeps the coupé from the bonnet to the rear (0.8 s). Ahead of
  it the coupé is unchanged; behind it the coupé is gone and the paired car's x-ray linework shows, placed in the
  coupé's footprint (same ground position, width and heading: `footprint.js`). The line is drawn where a plane across
  the car meets what is left of the coupé (the pre-pass's depth buffer, about 1 px wide whatever the slope, plus a soft
  glow). The fog platform fades to 0 by 1.4 s. The lamps stay lit until the line passes them, then two glows at the
  x-ray model's lamps (out over 0.4 s from 1.4 s).
- **How:** every coupé material (and the lamp shaders, contact shadow) takes one clipping plane from the start; the
  x-ray car takes the opposite plane and is compiled with it before the clock starts, so the scan doesn't stall.
  `hud.js` has the beat timeline (pure). The x-ray root is moved back to identity when the intro finishes.
- **Dev:** `window.__ignSeek(t)` (seconds after the eyes open; the HUD starts at 4.7 s) and
  `?lookdev=1&state=scan|lock|assemble|verdict` (frozen in the middle of each beat; only `scan` draws anything yet).
- **Evidence:** `scan-strip-sedan.png` (the paired car is the sedan) and `scan-strip-coupe.png` (the live feed's car
  type rewritten in the browser to `coupe`; the vehicle node itself was not touched), 0.05 to 0.4 s in 0.05 s steps.
- **Checks:** `npm test` 106 / 106 (7 new: `tests/ignitionHud.test.js`), typecheck and build OK. A real run (no
  seeking; `?ignEyes=1`) starts the scan 4.7 s after the eyes open, the fog reaches 0, no console errors.
- **Known:** the fog and contact shadow aside, the x-ray colours follow the dashboard theme (the dark theme here);
  checking the light theme is for step 2. The scan line is a soft glow rather than a hairline on surfaces that
  face the camera squarely (nothing to draw there).

### Add-on 1, Part 1: the x-ray car's twisted front wheels (29 Oct 2026)
Krish's add-on 2 (the nano flip) replaces 5F's scan line next; add-on 1's Part 1 (the wheel fix) comes first. References
now live in `v3/docs/5f-reference/` (the nano clip, the circuit cube, add-on 2, add-on 1 Part 1's text).
- **Cause: the steer baked into the sedan's x-ray model** (cause 2 of the four). Measured on the GLBs: the sedan's front
  wheels are modelled steered **26.5°**; every other x-ray model's are straight (within 0.3°). It showed on the dashboard
  too, not only in the intro. The punctured side looked worse because a faulty part draws its hidden lines at 0.9
  opacity, so the rim and spokes show through the tyre.
  - Not causes: the roll-in's wheel spinner only touches the coupé's own model; the footprint match moves only the x-ray
    root; no deflated-tyre visual exists (Krish: the punctured tyre stays round and red).
- **Fix:** one straightening for every place: `src/stage/straighten.js` (pure: the angle fit, moved from `wheels.js`) and
  `straightenScene.js` (applies it to a three.js scene). `buildCar` straightens the clone before any line is built, so the
  dashboard and the intro get the same straight wheels; the intro's coupé uses the same function; the nano plan script will
  load models through `scripts/nano/loadGlb.mjs`, which applies it too. The x-ray models' hub groups sit at the car's origin
  (not at the axle), so the turn is about the tyre's own centre, and the rim and spoke **lines** turn with the tyre.
- **Checks:** `e2e/wheels-compare.mjs` (front, three-quarter and side; the intro's x-ray car at the end of the swap next to
  the dashboard's own at the same camera; sedan and coupé): wheel centres 0 px apart, wheel outline boxes within 1 px
  (`v3/docs/5f/wheels/`, `report.json`). The intro draws the x-ray without the dashboard's depth fog and through bloom +
  ACES, so its lines are brighter (a hand-off concern for step 4, not a geometry one). The before/after front crop is
  `sedan-front-before-after.png`. `npm test` 109 / 109 (3 new in `tests/straighten.test.js`: straight, in place, rims
  turned; the plan loader's wheels within 3 mm of the page's), typecheck, build, loader checks OK.

### Add-on 2, step 1: the nano plan and `?nanodebug=1` (29 Oct 2026)
- **`scripts/nano/plan.mjs`** builds `public/intro/nano/plan-coupe-<paired>.bin` for all five paired cars (a JSON header,
  the cubes, the grow paths, the reveal grid). Rules and file format in `src/intro/ignition/nano/planCore.js` (pure,
  shared with the page and the tests). Both models load through `scripts/nano/loadGlb.mjs`, the same parse,
  dequantize and front-wheel straightening as the page; the coupé's frame and the camera come from the new shared
  `src/intro/ignition/frame.js` (scene.js uses it too), the x-ray car's placement from `footprint.js`.
- **Near side:** cubes go only where some camera on the orbit sees the coupé's skin (a software depth buffer per camera,
  9 cameras; seats behind the glass get none), not facing away, not the underside. 6,076 cubes near side vs 20,057 for the
  whole car (cameras all round it), at 5.5 cm.
- **The orbit** (front-on -> 40° toward the car's left, the front-left tyre's side) is defined once in `frame.js`
  (`orbitPose`): the aim moves from the grille to the car's middle and the camera backs off so the whole car stays in
  frame (rotating about the car while aiming at the grille, as `?orbit=` does, put half the car out of frame).
- **Counts (5.5 cm):** coupé -> sedan 9,890 cubes (stay 2,470, grow 3,814 of which fly 881, fold 3,606), 1.85 MB;
  coupé -> coupé 6,076 (all stay), 0.81 MB; hatchback 12,003 (2.4 MB), SUV 13,957 (3.0 MB), pickup 13,166 (2.8 MB). Every pair
  lands by 2.1 s. At 7.5 cm coupé -> sedan would be 5,602 cubes (1.1 MB); the size is chosen on frames in step 2.
- **Two places I went beyond the spec text, both for check 1 (no holes):**
  - *Spacing:* blue noise at the cube size leaves gaps (average neighbour distance 1.2–1.5x the minimum). Every surface
    point must be within half a cube of a cube's centre, so the spacing is size / 2.2 (the spec's 1.1 margin).
  - *Grow also where the paired car is inside the coupé:* the coupé's flanks stand ~10–12 cm outside the sedan's (the
    footprint matches the box widths, mirrors included), so they fold; grow cubes rebuild the sedan's flank under them,
    as well as the parts outside the coupé (the taller roof). Otherwise the folded flank would leave a hole.
- **Grow timing:** cubes leaving one parent the same way (45° sectors) roll in a staggered line, nearer first; one that
  would land after 2.1 s flies instead (379 for the sedan), so the lock-on never waits past the spec's 2.2 s cap.
- **Dev:** `?nanodebug=1` (cubes by role over the parked coupé: stay grey, grow green at its landing pose, fold magenta;
  roll paths green, flights yellow), `?nanodebug=2` (the paint hidden), `?nanoOrbit=0..1` (the camera on the orbit).
  Frames: `v3/docs/5f/nano-flip/nanodebug-*.png`.
- **Checks:** `npm test` 118 / 118 (9 new in `tests/ignitionNano.test.js`: roles, roll paths, the wave, the turns,
  blue-noise spacing, the reveal grid with its fallback and forced reveal, the file format, the built sedan and coupé
  plans), typecheck, build OK.

### Add-on 2, step 1 reworked: turning, not moving (29 Oct 2026)
Krish, on the first plan: coupé -> sedan had become mostly moving cubes (2,470 stay vs 3,606 fold + 3,814 grow; starbursts
of roll paths, flights across the roof). Reworked as he set out:
1. **Stay** within 3 cube widths of the paired car's skin (the straight-line distance to its nearest point; along its
   normal a corner could look closer), and slide onto it during the turn. Only bigger differences are spare.
2. **Reuse:** spare cubes pair with the places the paired car still needs a cube, nearest pair first, and travel there
   after their turn (roll up to 8 steps, else fly): role `move`. Only the leftovers fold away.
3. **A front, not a starburst:** the places left are filled from landed cubes (stay, move, grow), at most 3 children each,
   new cubes passing it on (`growFront` in `planCore.js`). In rounds: spares within 1.2 m, the front; spares within 3 m, then
   5 m (a few flown to the far tail of a much bigger body), the front again from them.
4. **Scale:** 1.15x at rest (no gaps), 0.85x while turning or travelling (`REST_SCALE`, `MOVE_SCALE`; the shader in step 2).
   The blue-noise spacing follows the drawn size, so the near side is 4,770 cubes (15,527 whole car) at 5.5 cm.

| coupé -> | cubes | stay | move (fly) | grow (fly) | fold | unreached | longest | file |
|---|---|---|---|---|---|---|---|---|
| sedan | 6,504 | 4,164 | 481 (38) | 1,734 (6) | 125 | 0 | 179 cm | 1.47 MB |
| coupé | 4,770 | 4,770 | 0 | 0 | 0 | 0 | — | 0.85 MB |
| hatchback | 8,740 | 3,834 | 846 (128) | 3,970 (8) | 90 | 0 | 157 cm | 2.2 MB |
| SUV | 9,315 | 3,092 | 1,568 (670) | 4,545 (54) | 110 | 147 | 379 cm | 2.5 MB |
| pickup | 8,434 | 2,654 | 1,588 (481) | 3,664 (17) | 528 | 173 | 216 cm | 2.3 MB |

At most 3 children per cube in every plan; every cube lands by 2.1 s. 7.5 cm look-dev variants (`--tag 75`, loaded with
`?nanoPlan=75`): sedan 3,888 cubes (stay 2,684), coupé 2,823.
- **The SUV and the pickup** are much taller and boxier than the coupé: only a third of their cubes simply turn, and 147 /
  173 places at the very back of the body (the last 1–2 % of the length, seen almost edge-on from the three-quarter camera)
  can't be filled by 2.1 s. Measured on frames by the no-holes check in step 5.
- **Checks:** `npm test` 121 / 121 (12 in `tests/ignitionNano.test.js`: the 3-width rule, the scales, the greedy pairing, the
  front's 3 children and order, the built plans: most coupé cubes stay for the sedan, every stay slides at most 3 widths),
  typecheck, build OK. Frames `v3/docs/5f/nano-flip/nanodebug-*.png` (stay grey, move blue, grow green, fold magenta).

### Add-on 2, step 2: the stay cubes, the turn, the reveal, the orbit (29 Oct 2026)
Krish: the demo car is the sports coupé, so **coupé -> coupé is the main path** (the strips we polish); coupé -> sedan is
the secondary check; the SUV and pickup are left as they are.
- **The cubes** (`src/intro/ignition/nano/nano.js`): one instanced unit cube, every motion in the vertex shader (one
  time uniform). Top: the snapshot of the painted coupé at its rest corners (two snapshots at t = 0, front-on and the
  orbit's three-quarter end; each cube uses the one facing it better). Sides: the circuit atlas (`circuitAtlas.js`,
  8 variants, traces in the health colour, a pulse across them while turning). Bottom: dark glass with softly lit
  edges. The turn: half 180° in 0.24 s, half 2 x 90° with a 0.08 s pause; a stay cube slides onto the paired skin in
  the same turn; 1.15x at rest, 0.85x mid-turn. `motion.js` mirrors the shader's turn (tested: monotone, exact end,
  the pause, the scale).
- **Drawn over the car in their own pass** (a second render pass, depth cleared, colour kept), so a turning cube shows
  over the paint, and tone mapping and bloom treat it as the paint.
- **Paint hide at the end of the covering cube's turn** (Krish): `stage/reveal.js` patches every coupé material with a
  3-D grid of hide times (each coupé cube's start + turn, 1 voxel ~5 cm round it). Where no cube covers the paint (a
  tyre's underside, a deep opening, seen from the low camera) it stays until the dissolve. The x-ray car's materials
  show through the same mechanism once the nearest cube has landed (the plan's 3-D reveal grid; empty voxels: wave +
  0.3 s; `force` at the dissolve).
- **Look-dev changes on frames:** the glass edges at full strength made the landed skin a white wire net (the cubes
  overlap by design), so they are thin and soft (0.22, the faulty zone 0.6); the circuit traces are drawn bold (a cube is
  15-25 px on screen; fine traces vanished); the glass is drawn first, writing the cubes' own depth (the neighbours'
  sides under a landed window showed through as grey metal); a cube's sides show only while it turns (on curved panels
  the landed neighbours' sides poked out along every crease).
- **The orbit:** `hud.js orbitAt` (0.10-1.80 s, ease-in-out) drives `frame.js orbitPose`.
- **No holes** (`e2e/nano-frames.mjs --holes`: a magenta background, the silhouette of the painted coupé + the paired
  x-ray car's body, eroded 2 px; a hole is a pixel inside it showing the background), coupé -> coupé, every 0.1 s 0-2 s:
  - 5.5 cm: worst 0.30 % (t = 0.1 s); 7.5 cm: worst 0.28 % (t = 0.1 s). Those are the coupé's own grille perforations
    (a see-through mesh with nothing behind it in the model) before the grille's cubes turn, not the cube skin.
  - From 0.3 s on: 5.5 cm worst 0.22 %, 7.5 cm worst 0.21 % (both at 1.8 s, specks at the silhouette's edge; seeking
    straight to 2.0 s measures 0 px).
  - Before the paint-hide change (waveTime - 0.05, then the covering cube's turn end with a 6-voxel reach): 26 %, 2.1 %,
    1.3 %.
  - coupé -> sedan: 25 % / 24 %, but those are the sedan's parts outside the coupé (its taller roof, its higher bonnet)
    that nothing builds yet: grow and move are step 3. The check is re-defined there (the silhouette counted part by part
    as it is due).
- **Frames** (`v3/docs/5f/nano-flip/`): `strip-coupe-none.png` / `-75-none.png` (white), `strip-coupe-warning.png`,
  `strip-coupe-critical.png`, `strip-sedan-none.png`; `compare-size-coupe.png` and `compare-size-coupe-full.png` (5.5 vs
  7.5 cm); `compare-rungs-coupe.png`; `crop3x-mid-turn-*.png`; the hole runs (`strip-*-holes*.png`, `.json`).
- **Not yet:** move / fold travel and grow cubes (step 3), the dissolve and the hand-off (step 4), fps (step 5; the cube
  counts are 4,770 / 2,823 for the coupé).
- **Checks:** `npm test` 122 / 122, typecheck, build, `e2e/loader.mjs --checks` OK.

### Add-on 2: adaptive timing (30 Oct 2026)
Krish: preload during the intro; one clock at an adaptive rate; stretch the wave, not the turns; never stall.
- **Preload** (`nano/preload.js`, `nano/readiness.js`): from the moment the intro registers (during the hold, the crank,
  the eyes and the roll-in) the plan and the circuit atlas load for the paired car; the stage marks the x-ray car built,
  the page the first live data and the cockpit mounted and measured (its title and the four car chips laid out). Measured on
  this laptop (dev server, ms after the intro started; `e2e/nano-timing.mjs`, three runs): the atlas 85-95, the plan
  106-129, the first live data 215-238, the cockpit 223-296, the x-ray car 554 / 2,177 / 2,276 (the slowest, and the most
  variable). All of it is in long before the flip starts (~6 s in, with `?ignEyes=1`), so the flip plays at full speed.
- **One clock** (`nano/clock.js`): a rate r eased toward a target (time constant 0.4 s, never a jump) = designed time left
  until the lock-on (the plan's last landing + 0.1 s, 1.6-2.2 s) / the loading time still expected (each pending item's
  usual time left, an overdue one another 0.75 s each time), clamped 0.4-1; loaded: 1. Two clocks from it: the wave clock
  W at r (cube starts, the orbit, the reveal and paint grids, the fog, the lamp glows; the dissolve in step 4), the turn
  clock R at √r (a 0.24 s turn becomes at most 0.38 s). A cube's turn runs on R from R's value when W reached its start (a
  table R(W) the shader reads, only from entries W has passed: a turn in flight never jumps or runs back).
- **Never stall:** past the designed end with loading not done, W stops: the landed glass car holds, circuit pulses run
  under the glass, the camera drifts ±3° (both easing in and out); after 8 s a quiet "Connecting to the car…" shows; Skip
  and Esc work throughout. When loading is done the rate eases back to 1.
- **Measured** (`?nanoSlow=` dev: the loading finishes that long after the roll-in stops):
  - ready early: r = 1.0 throughout, the designed version (`timing-coupe.json`);
  - 4 s late: r settles at 0.40 at once, the wave reaches the designed end at 4.0 s as the loading ends, no hold, r eases
    back to 1.0 over ~1 s, the biggest change in any 100 ms 0.13 (`timing-coupe-slow4000.*`);
  - 14 s late: held 4.05-13.91 s, "Connecting to the car…" from 12 s, resumed smoothly (`timing-coupe-slow14000.*`).
- **The calmer base version** for comparison (`?nanoRate=0.5`: the same transform at a steady half rate, ~4 s; turns
  x1.41, 0.34 s): `compare-length-coupe.png` (2 s above, 4 s below, frame for frame), and recordings of real runs
  `run-default.webm`, `run-calm.webm`, `run-slow-hold.webm`.
- **Checks:** `npm test` 130 / 130 (8 new in `tests/ignitionClock.test.js`: the target, the easing, ready early, the
  stretch bound, no turn running back as r changes, the hold, the seek, the readiness estimate), typecheck, build, loader
  checks OK.
- **Note:** the circuits under the glass while holding are subtle at 15-20 px a cube; easy to strengthen if wanted.

### Add-on 2: Krish's decisions and the coupé polish (30 Oct 2026)
- **Decisions:** 7.5 cm cubes (the plans rebuilt at 7.5 cm; the -75 look-dev variants removed); the default length is the
  calmer 4 s version (`clock.js BASE_RATE` 0.5 under the adaptive rate: the wave and the orbit x2, a turn 0.34 s; a slow
  load still stretches it, a turn at most 0.54 s); the hold's circuit pulses a little stronger.
- **The wave from the headlights over the surface:** `plan.mjs` builds a graph of the coupé's visible skin (49,158 points
  1.5 cm apart, joined within 4 cm) and runs Dijkstra from the two lamp faces; a cube starts at `waveFromDistance` (0.05 +
  distance / farthest + 0.03 noise, on the designed clock). The farthest cube is 5.35 m over the surface. The front now shows
  a band spreading out from the lamps, then back along the sides and the roof to the tail.
- **Ordered cubes:** every cube's tangent from one smooth field (the car's length direction projected onto the surface,
  turning to vertical across the front and rear faces), and the turn axis is the tangent across the wave there
  (`axisAcrossWave`), so the cubes roll with the wave; the random 180° / 2 x 90° choice and the direction stay. (The cubes
  had no random spin about the normal; the confetti look came from the random choice of turn axis.)
- **The silhouette:** a cube shrinks (x0.85 ... x0.42) until all four corners of its face at rest size lie on the paint
  (831 of 2,823 near the outline: the bumper's lower edge, the lamps, the mirrors, the arches). The sawtooth under the
  bumper is gone.
- **Holes** (coupé -> coupé, 0-4 s every 0.2 s): worst 2.45 % at 0.2 s and 2.28 % at 0.4 s, which are the coupé's own see-through
  grille (the wave reaches it later now that it starts at the lamps); from 0.6 s on at most 0.19 %.
- **Frames:** `strip-coupe-polish-4s.png`, `polish-front-wave.png`, `polish-three-quarter.png`, the hole run
  (`strip-coupe-polish-holes*`); a real run recorded: `run-polish-coupe.webm`.
- **Checks:** `npm test` 131 / 131, typecheck, build, loader checks OK.

### Add-on 2: no dark blocks on the x-ray, lamp glows on the real lamps (30 Oct 2026, `9c0fad2`)
Krish's recordings: black rectangular patches in the final x-ray of the sedan (windscreen, front pillar), SUV (grille,
bonnet, front door), pickup (windscreen base), hatchback (bonnet, front door); a red glow ball beside the hatchback and
above the pickup's roof.
- **Diagnosis** (`?nanodebug=1` and `e2e/nano-diag.mjs`: the last frame with the cubes off, the cubes off + force reveal,
  the paint off; `diag/sedan-crop.png`, `diag/sedan-faces.png`): the patches go with the cubes and stay without the paint,
  so not paint, not (b) an unrevealed x-ray, not (c) the model. Switching the glass and solid meshes off one at a time and
  hiding cubes by role: they are **`stay` cubes**, so a variant of (a). A stay cube slides onto the nearest paired-skin
  sample, whose normal was only "away from the car's middle", backwards on pillars, glass and inner panels; landed on it,
  the cube's dark top (the coupé's paint snapshot) faced the camera and its glass faced in. Flipped landings per plan:
  coupé 124, sedan 191, SUV 441, pickup 342, hatchback 423.
- **Fix:** `plan.mjs` lands a stay cube on the nearest paired skin within 3 widths whose normal agrees with its own (within
  60°), the normal turned to the cube's side (`planCore facing`); plans regenerated: 0 flipped stay landings. In the
  shader a landed cube never draws its top (whatever its landing), and `move` / `fold` cubes (off the paired skin until
  step 3 gives them their travel) fade out over 0.15 s as they land.
- **Result:** no dark 8 px blocks on any car's last frame (`diag/*-sheet.png`); the coupé's holes unchanged (worst 2.45 %
  at 0.2 s = its own grille, at most 0.20 % from 0.6 s: `strip-coupe-fix-holes*`). The per-car match against the
  dashboard is the hand-off check below (step 4: the look).
- **Lamp glows:** `lampPair` (now in `carGeometry.js`, pure) takes the `LightFront` meshes' vertices in the front 30 % of
  the car, split by side: the pickup's lamps (one mesh across both, plus a blinker strip the length of the car) now split
  into two at its headlamps; a side without lamp vertices gets no glow (the hatchback has no lamp meshes: none, never a
  guess). `glows/glows-sheet.png`: coupé, sedan, SUV, pickup on their lamps; hatchback none. (The SUV's lamp material
  covers both its bumper DRL and its headlamp, so its glow sits between them, on the lamp cluster.)
- **Checks:** `npm test` 135 / 135, typecheck, build.

### Add-on 2 step 4 for the coupé: hold, dissolve, lock-on, assemble, verdict, hand-off (30 Oct 2026)
- **Timeline** (`hud.js HUD`, nominal seconds h from the lock-on's start on the wave clock; at the base pace the real ones):
  lock-on 0-1.0, assemble 0.8-2.0, verdict 2.0-2.4, done at 2.4. The lock-on starts at the plan's last landing + 0.1 s
  (1.6-2.2 designed: the coupé 1.6, the others 2.2), i.e. 3.2 s (coupé) / 4.4 s (others) after the roll-in stops; the
  hand-off 2.0 s later, done 0.4 s after that. Without a plan (the scan fallback) the lock-on starts as the scan ends.
- **Hold:** through the lock-on the landed glass skin holds, circuits pulsing under the glass (the hold shader, in over
  0.2 s), and the camera drifts 2.5° further round the orbit's way, eased in and out so the swing starts from rest.
- **Dissolve:** at the assemble the cubes fade nose -> tail over 0.3 s on the wave clock (0.6 s real at the base pace),
  each cube over 40 % of it; from that moment the x-ray is forced fully revealed and the last paint is gone.
- **Swing:** from where the lock-on left the camera to the cockpit's turntable framing in its slot, on
  `cubic-bezier(.3,.05,.15,1)` (1.2 s), worked out in the x-ray model's own frame (`footprint.js poseInCar / poseInWorld`)
  and drawn through the footprint match. It keeps the side the orbit showed (the car's left: the punctured front-left
  tyre) and turns 0.25 rad further, the turntable's way: the dashboard's usual opening (homeAz) is on the other side,
  and swinging there panned ~100° back across the nose. The turntable turns on from wherever it starts.
- **Hand-off look:** over the swing the composer's bloom goes to 0, its exposure to the dashboard's, the dashboard's depth
  fog comes in (it stays on the scene during the intro, pushed out of reach, so no shader is rebuilt), and the
  dashboard's floor comes in. A ramp can't close the last gap: the intro draws into a linear buffer and tone-maps
  once, the dashboard tone-maps per material and blends in sRGB, so faint transparent fills (the punctured tyre's
  0.16) came out ~3x brighter in the intro (the "solid red block"). So the composer now draws offscreen, and during the
  swing the dashboard's own frame is drawn first (its tone mapping, nothing of the intro) with the intro's over it at
  1 - u; at u = 1 the canvas is the dashboard's drawing. The x-ray's dashboard shaders are compiled before the clock
  starts (no stall at the swing or the hand-off).
- **Pixel diff of the last intro frame against the dashboard's own render** (`e2e/nano-handoff.mjs`: h = 1.999, canvas
  only, the fault pulse pinned, the live feed frozen and replayed into the dashboard page; mean absolute difference
  0-255 over the drawn pixels / share differing by more than 16 / by more than 32 in luma):

  | car | mean | > 16 | > 32 | blurred 1.5 px |
  |---|---|---|---|---|
  | coupé | 0.10 | 0.16 % | 0.05 % | 0.09 |
  | sedan | 0.10 | 0.16 % | 0.05 % | 0.08 |
  | SUV | 0.14 | 0.19 % | 0.04 % | 0.10 |
  | pickup | 0.04 | 0.09 % | 0.01 % | 0.03 |
  | hatchback | 0.06 | 0.12 % | 0.08 % | 0.05 |

  The same against the frame just after the switch in the same page. With the ramps alone (no crossfade): mean 45, 82 %
  over 16. The punctured tyre is the dashboard's faint fill (`handoff/handoff-sheet.png`).
- **The HUD** (`Hud.jsx`, `hudParts.js`): brackets snap onto engine, cooling, tyres, fuel 120 ms apart (1.4x -> 1x in
  180 ms, ease-out); labels type in their live values on a dark pill (`Engine · knock 97 %` / `Engine · normal` /
  `off`, `Coolant 64 °C`, `Tyres · front-left 3 psi`, `Fuel 5 %`; `—` when missing; a battery fault takes fuel's place);
  the faulty part's in the health colour. In the assemble each label flies into its chip (FLIP onto the chip's box, 60 ms
  apart, 0.6 s) and the chip appears as it lands; the panels materialise 60 ms apart (opacity, scale .98 -> 1, blur on
  what's inside the glass) from the HUD's clock (`--ign-h`), the room fades; in the verdict the cockpit's own headline
  types in over its place in the rung colour. Every frame is a function of the stage's clock, drawn in the stage's frame
  (`S.hudTick`), so `__ignSeek` and look-dev freeze it (`?lookdev=1&state=lock|dissolve|assemble|verdict`). The values
  updated live during the captures (the engine was started on the vehicle node mid-session).
- **Cockpit:** the Fuel chip shows the fuel level (Krish); the chips carry `data-chip`.
- **Hand-off** (real runs, `e2e/nano-timing.mjs`, white / amber / red): `handed` then `done`; at done focus is on
  `h1.ck-title` (no focus ring on the heading), the live region says "Dashboard ready", and only then does the alarm
  banner alert (it keeps its place, unseen and unannounced, during the HUD: no layout shift); no chip shows before its
  label lands. Skip (Esc) at the lock-on, mid-swing and in the verdict: a clean cockpit, the x-ray back at the origin, the
  dashboard's fog, no errors (`e2e/nano-skip.mjs`).
- **Found on the way:** the cockpit's entrance animation (`.content.entering .tl`) overrode the assemble's opacity (chips
  showing early in a real run, not in seeks): the assemble rules are `!important`.
- **Frames:** `step4/strip-step4-coupe-critical.png` (3.6-5.8 s after the roll-in), `step4/swing-coupe-critical.png`,
  `step4/dissolve-crops.png`; recordings `step4/run-step4-coupe-{none,warning,critical}.webm` with contact sheets.
- **To note:** the dashboard's garage light boots (its flicker) at the hand-off, during the verdict beat, as it does
  whenever the car appears on the dashboard (5F: no overhead light during the reveal; easy to hold until done); the
  "white" run still shows the node's live faults (the vehicle node reports faults; not touched); fps and memory are step 5.
- **Checks:** `npm test` 142 / 142 (new: the inverse match and the hand-off pose round trip, the HUD timeline and curve,
  the lock drift at rest, `hudParts`), typecheck, build, loader checks OK.

### Add-on 2 step 5 for the coupé: fallbacks, clean-up and memory, checks, frame rate (30 Oct 2026)
- **Short version** (a second visit in the tab: the session flag; dev `?ignShort=1|0` forces it): the eyes already open, a
  1.2 s roll-in, the plan at 2x its designed pace (4x the default calmer one), the lock-on with two brackets (the faulty
  part plus one other: `hudParts shortParts`), a 0.5 s assemble straight into the cockpit (hand-off at its end, no verdict
  typing: `hud.js HUD_SHORT`). Measured: 3.31 s from the roll-in's start to `done` (5F's "≤ 2.5 s" predates the flip:
  the flip adds 0.8 s; the lock-on 0.8 s and the assemble 0.5 s are as specified). Grow paths forced to fly: not
  applicable until step 3 builds them.
- **Reduced motion:** the eyes fade on where the car stands (no roll, no camera travel, no cubes, no HUD), then a 0.3 s
  cross-fade to the cockpit: `done` 0.32 s after the eyes.
- **Cross-fades** (5F §3): Skip 0.25 s, reduced motion 0.3 s: the frame on screen is copied as it is drawn
  (`StageCanvas fadePicture`, in the same task as the render) and fades out over the cockpit cut in underneath.
- **Performance fallback** (add-on 2 §9): the frame times over the last second of the transform; an average over 22 ms
  drops the cubes for the rest of the run (`S.scanFallback`): the paint still goes and the x-ray still shows on the plan's
  times, and the scan line sweeps the rest of the car from where the wave had got to. One long frame counts as at most
  50 ms (a single stall must not trigger it: it did on every run before, the flip's first frame alone). Dev
  `?nanoFallbackAt=0.6` forces it (`step5/strip-fallback-coupe.png`, `flow-fallback-*.webm`); it never fires on its own
  here.
- **Performance work** (the vehicle node's engine was started mid-session: the cockpit under the intro now draws live
  charts, and the run fell to 19 fps, the hand-off at 13 s instead of 9):
  - `Hud.jsx`: no custom property on `<html>` every frame (it restyled the whole page) and no layout reads between style
    writes: reads first, a label measured once as its flight starts, the chips' boxes once per assemble, the panels styled
    directly (only when their value changes) and promoted to their own layers during the assemble;
  - the depth pre-pass drew the coupé as a bare group (no environment, no fog), so every coupé material switched programs
    twice a frame between it and the composer's pass (since 5D; it showed once frames got tight): drawn through the scene
    with everything else off;
  - step 4's fog kept on the scene during the intro did the same: the fog stays off until the swing, the coupé is hidden
    from the dissolve on (all of it discarded by then), the lamp glows take no fog;
  - with a plan the x-ray car is never clipped (unclipping it at the flip's start recompiled all of its materials);
    `clipCar` leaves materials alone when there is nothing to undo;
  - warm-up during loading (`scene.js warm`): every program, texture and target the run will use drawn or made once
    into one pixel (the composer's pass with and without the fog, the dashboard's own, the cubes'), the snapshot targets
    made ahead, the two snapshots one a frame: the flip's first frame went from 152 ms to a normal one;
  - the crossfade to the dashboard's own drawing over the swing's second half only; the cockpit painted once, unseen, as
    the intro becomes ready (its first paint was two 100 ms frames mid-swing); the intro's disposal at idle time.
- **Frame rate** (1440 x 900, Chrome, RTX 4060 Laptop through ANGLE/D3D11; real runs, engine running on the node; the
  lowest 1 s average from the roll-in's start to `done`): full 107-129 fps (dev server and production build alike), short
  131-151, Skip 156-159, fallback 127; the plain dashboard 160. One frame of ~55-60 ms is left at the assemble's start
  (the cockpit's first composite over the moving canvas; ~70 ms while a video is being recorded). Before the work: 19 fps
  on average, lowest windows 0-41.
- **Memory** (`renderer.info.memory`): the dashboard alone 90 geometries / 2 textures; at the roll-in's end 184-198 / 52;
  5 s after the hand-off 90 / 2 on every path (full, short, reduced, fallback, Skip) and in the leak probe; some runs read
  104 geometries, all of them the dashboard car's own, reachable (uploaded at a different moment), nothing of the intro's.
  Fixed on the way: the intro's environment map kept only its texture, so its render target was never freed (since 5D;
  +1 texture); three's shared sprite geometry (the lamp glows) is released; the preload cache (the plan, an unused
  atlas) is cleared at the hand-off. Programs: 27 after the intro against 6 (the x-ray materials keep their intro variants;
  not part of `info.memory`).
- **Ten re-entries in one page** (`e2e/nano-reenter.mjs`, dev `window.__ignReplay`): geometries / textures / programs flat
  (90-104 / 2 / 27), no part of any earlier intro alive after a GC (dev WeakRefs). The JS heap grows ~6 MB a run, but the
  dashboard alone grows faster with the engine running (39 -> 139 MB in 2 min: its live data), so not the intro. Found on
  the way: a re-entry got the previous run's cached (patched) model while its idle disposal was pending (shader errors):
  the model now leaves the cache when the intro detaches (`carModel dropScene`) and is freed later.
- **Hand-off on every path:** focus on `h1.ck-title`, "Dashboard ready", no console errors (`e2e/nano-flows.mjs`; the
  alarm banner had nothing to announce on these runs: the node's coupé is healthy now).
- **Recordings** (`step5/`): `flow-full-coupe-{none,warning,critical}.webm`, `flow-short-`, `flow-reduced-`,
  `flow-fallback-`, `flow-skip-coupe-critical.webm`; numbers in `flows-coupe-critical.json`, `reenter.json`.
- **Checks:** `npm test` 143 / 143, typecheck, build, loader checks OK. Safari: not runnable on this Windows laptop.
