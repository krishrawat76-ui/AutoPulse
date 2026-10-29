# Spec 5F hand-off: the ignition finish and the nano flip

Written 30 Oct 2026, at the pause after the coupé polish. Everything below is committed locally on the AutoPulse repo
(never pushed). Commit trailer in use: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Specs: `TORQUETWIN_V5F_IGNITION_FINISH.md` (5F; attached in chat, not in the repo), add-on 1 Part 1 (the wheel fix) in
`v3/docs/5f-reference/addon1-part1-wheel-fix.md`, add-on 2 (the nano flip) in
`v3/docs/5f-reference/TORQUETWIN_V5F_ADDON2_NANO_FLIP.md`. References (the film clip, the circuit cube) are in
`v3/docs/5f-reference/`. The running log of every step with its numbers is the end of `v3/frontend/V4_TEST_LOG.md`.
The approved plan: `C:\Users\KRISH\.claude\plans\yeah-the-second-problem-whimsical-shell.md`.

## Status

| Step | State | Commit |
|---|---|---|
| 5F §1 the scan-line swap | done; now only the **fallback** when there is no plan (spec §9) | `0111b7f` |
| Add-on 1 Part 1: the x-ray car's twisted front wheels | done | `8394de5` |
| Add-on 2 step 1: the plan script + `?nanodebug=1` | done | `99e4e83` |
| Add-on 2 step 1 reworked (stay within 3 widths, reuse spare cubes, growth as a front, 1.15x / 0.85x) | done | `fbebf85` |
| Add-on 2 step 2: stay cubes, snapshot tops, circuit sides, glass bottoms, the turn, the reveal, the orbit | done | `282fb6c` |
| Adaptive timing (preload, one clock, stretch the wave not the turns, never stall) | done | `40883d4` |
| Krish's decisions + the coupé polish (7.5 cm, 4 s default, wave from the headlights, aligned turn axes, silhouette shrink) | done | `9df6a7b` |
| **Add-on 2 step 4 for the coupé: hold, dissolve, 5F lock-on, assemble, verdict, hand-off** | **next** | |
| Add-on 2 step 5 for the coupé: fallbacks, clean-up, checks | after step 4 | |
| Add-on 2 step 3: grow, fold, move travel (the sedan and the other cars) | last (the demo car is the coupé) | |
| 5F §3 the other flows, §4 clean-up and memory, §6 final checks and recordings, Launch -> ignition | after the add-on | |

Earlier, for context: 5E landing loader `9334dc7` (+ marker tweaks `86b24cd`, `9837605`, `c1f5128`).

## Krish's decisions (keep them)

**The nano flip (add-on 2)**
- **Demo car = the sports coupé.** coupé -> coupé is the main path, the one we polish and the primary strips; coupé ->
  sedan is the secondary check; the SUV and the pickup are left as they are.
- **Order of work:** step 4 -> step 5 (both for the coupé) -> step 3 (grow / fold / travel) last.
- **Cube size 7.5 cm** (default; chosen on the 5.5 vs 7.5 strips).
- **Default length 4 s**: the calmer version (`BASE_RATE` 0.5: the wave and the orbit x2, a turn 0.34 s), with the adaptive
  stretch on top (a slow load can still stretch it; a turn at most 0.54 s).
- **The wave starts at the two headlights** and spreads by distance **over the surface** (not along x): across the front
  face, then back along the sides and the roof to the tail.
- **Ordered cubes:** tangents from one smooth field over the surface; each cube turns about the tangent **across the
  wave** (rolls with it); keep the random 180° / 2 x 90° choice and the random direction.
- **Silhouette:** cubes near the outline shrink so none sticks out past it.
- **Paint discard at the end of the covering cube's turn** (not waveTime - 0.05): any gap shows paint, not background.
- **Stay within 3 cube widths** (~22 cm at 7.5 cm) and slide onto the paired skin during the same turn; **spare cubes are
  reused** (they travel to the places the paired car needs, nearest first); only leftovers fold or grow; **growth as a
  front**, at most 3 children per cube, new cubes pass it on; **1.15x at rest, 0.85x while turning or travelling**.
- **Reveal = a 3-D grid** (Data3DTexture over the car's box + margin), not screen space; it includes grow cubes at their
  landing poses; an empty voxel falls back to the wave time + 0.3 s; at the dissolve the whole x-ray is forced revealed.
- **Two snapshots** at t = 0 (front-on and the orbit's three-quarter end); each cube's top samples the one facing it better.
- **Orbit:** front-on -> ~40° toward the car's **left** (the front-left tyre, the puncture case, faces the camera).
- **Adaptive timing:** preload during the hold / crank / eyes / roll-in; one clock at rate r, eased (0.4 s), target =
  designed time left / loading left, clamped 0.4-1; **stretch the wave, not the turns** (starts by 1/r, turns by 1/√r);
  **never stall** (the landed glass car holds, circuit pulses under the glass, the camera drifts; "Connecting to the car…"
  after 8 s; Skip always works); ready early = no stretch. Hold pulses: "a little stronger" (done).
- **Hand-off look (for step 4):** during the assemble swing bring in the dashboard's **depth fog**, and ramp the intro's
  **bloom and exposure** to the dashboard's values; check the final frame with a **pixel diff** against the dashboard's own
  render at the same camera; the punctured tyre must look the same (faint fill, not a solid red block).

**Add-on 1 (wheels)**
- One straightening function shared by `buildCar` (dashboard + intro) and the plan script; plans regenerated after it.
- **The punctured tyre stays round and red** as the dashboard draws it (no deflated-tyre visual).

**5F (earlier, still standing)**
- The alarm is announced by the **existing alarm banner** at hand-off (the 5C notification card doesn't exist; out of scope).
- The cockpit's on-car **Fuel chip changes to fuel level %** (fuel trim stays in the sidebar row).
- **Launch switches to ignition as the very last step** (`landing/exit.ts`; keep `?intro=full` for the old intro).
- **Click on empty space skips only after Start** (crank onward); on the hold only the Skip link and Esc.
- **Engine label:** `Engine · knock 99 %` on a fault, `Engine · normal` when healthy.
- Headline `Give it a pulse.` / `Waiting for a pulse…`; knock = amber, red only for "Stop safely"; no overhead light;
  don't change the approved look (car, lamps, smoke, framing, text).

## Key files and functions (all under `v3/frontend/`)

| File | What |
|---|---|
| `src/intro/ignition/nano/planCore.js` | pure rules + file format: `CUBE` (0.075), `REST_SCALE`/`MOVE_SCALE`, `spacingFor`, `STAY_WIDTHS`, `MAX_CHILDREN`, `ROLE`, `FIELDS`, `waveFromDistance`, `axisAcrossWave`, `roleOf`, `rollPath`, `pairGreedy`, `growFront`, `poisson`, `SpatialHash`, `Heap`, `fillGrid`/`gridAt`/`revealAt`, `encodePlan`/`decodePlan` |
| `scripts/nano/plan.mjs` | builds `public/intro/nano/plan-coupe-<paired>.bin` (all five pairs): near-side cubes via software depth buffers along the orbit, the surface-distance wave (Dijkstra from the lamps), the tangent field, `fitScale` (silhouette shrink), roles, reuse, growth rounds, zones, the reveal grid |
| `scripts/nano/loadGlb.mjs` | a GLB as the page sees it, in node (parse, dequantize, front-wheel straightening) |
| `src/intro/ignition/nano/nano.js` | the cubes on the page: instanced unit cube, vertex-shader motion (two clocks, `rAt` table), snapshot tops, circuit sides, glass bottoms, hold pulses; `createNano`, `loadPlan`, `setClock`, `setSnapshots`, `hideAt` |
| `src/intro/ignition/nano/clock.js` | `createClock` (W at base·r, R at √(base·r), `holdAt`, `seek`, `rAt`), `targetRate`, `BASE_RATE`, `RATE_MIN` |
| `src/intro/ignition/nano/readiness.js` | `createReadiness`, `EXPECTED` (ms), items: xray, plan, atlas, cockpit, live |
| `src/intro/ignition/nano/preload.js` | `preloadNano(type, mark)`, `takeAtlas` |
| `src/intro/ignition/nano/circuitAtlas.js` | the 8-variant circuit atlas (metal RGB, traces in alpha) |
| `src/intro/ignition/nano/motion.js` | JS mirror of the shader's turn (`turnProgress`, `scaleAt`) |
| `src/intro/ignition/nano/debugView.js` | `?nanodebug=1/2` view |
| `src/stage/reveal.js` | shared `NANO` uniforms; `patchPaint` (paint hidden at its cube's turn end; uncovered paint stays until the dissolve), `patchXray` (x-ray shown once the nearest cube has landed), `gridTexture`, `resetNano` |
| `src/intro/ignition/scene.js` | the intro scene: cube render pass (own depth, over the car), `takeSnapshots`, `nanoAt`, `nanoHoldAt`, camera drift while holding, `?nanoholes` mask render |
| `src/intro/ignition/frame.js` | the coupé's frame + camera: `heroFrame`, `cameraPose`, `orbitPose` (k 0..1), `orbitSignOf`, `ORBIT_DEG` |
| `src/intro/ignition/hud.js` | beats (`BEATS`, `NANO_BEATS`), `orbitAt`, `fogLevel`, `lampGlow`, `beatMiddle` |
| `src/stage/StageCanvas.jsx` | `tickClock` (the adaptive clock), `hudFrame` (nano or scan fallback, lamp glows), `placeXray`/`unplaceXray`, `ignitionFrame`, `finishIntro`; dev `store.debug` |
| `src/intro/ignition/Ignition.jsx` | registration (readiness, `__ignSeek`, look-dev states), preload, live/cockpit marks, "Connecting to the car…" |
| `src/stage/straighten.js`, `src/stage/straightenScene.js` | the shared front-wheel straightening |
| `src/intro/ignition/footprint.js` | `matchFootprint`, `applyMatch` |

## How to run things

Dev stack: `v3\run.bat 3` (vehicle node :8200, API :8000, Vite :5173), or `npm run dev` in `v3/frontend` if the others run.
Put throw-away scripts under `scripts/` or the scratchpad, never in `v3/frontend/` itself (Vite's watcher crashes on
OneDrive with EBUSY; `docs/`, `scripts/`, `e2e/` are ignored).

- Plans: `node scripts/nano/plan.mjs [sedan coupe ...] [--size 0.075] [--tag X] [--why]` (rerun after any change to the
  coupé, the x-ray models, the straightening or the orbit).
- Look-dev URLs (dev): `/dashboard?intro=ignition&lookdev=1&state=flip|grow|hold` (+ `idle|cranking|scan|lock|assemble|verdict`),
  `&ignRung=none|warning|critical`, `&nanodebug=1|2`, `&nanoOrbit=0..1`, `&nanoPlan=<tag>`, `&nanoRate=0.5` (a steady rate
  under the base), `&nanoSlow=<ms>` (pretend the loading finishes that long after the roll-in stops), `&nanoholes=1`;
  `window.__ignSeek(t)` (t s after the eyes open; the HUD starts at 4.7 s; real seconds: W = 0.5 x (t - 4.7));
  `window.__nanoReady()`; `window.__nanoMask(true)` (holes mode).
- Strips + holes: `node e2e/nano-frames.mjs --car coupe [--holes] [--from 0 --to 4.0 --step 0.2] [--extra '&nanoRate=0.5']
  [--out dir] [--frames dir] [--name n]` (it rewrites the live feed's car type in its own browser only).
- Real-run timing / recordings: `node e2e/nano-timing.mjs [--car coupe] [--slow ms] [--secs n] [--video dir] [--frames dir]`.
- Wheels vs dashboard: `node e2e/wheels-compare.mjs [--car sedan|coupe]`.
- Unit tests: `npm test` (131 pass); `npm run typecheck`; `npm run build`; `node e2e/loader.mjs --checks` (it rewrites
  `docs/loader/*` images: `git checkout -- frontend/docs/loader` afterwards).
- PowerShell 5.1 gotchas: double quotes inside a here-string commit message break `git commit -m` (use `-F` from a file
  written without a BOM, or Bash with a heredoc); `Set-Content -Encoding utf8` writes a BOM; `Get-Content` without
  `-Encoding UTF8` mangles non-ASCII.

## Measured numbers

- **Cube counts (7.5 cm):** near side 2,823 vs 8,785 for the whole car. coupé -> coupé 2,823 (all stay, last landing 1.40 s
  designed); coupé -> sedan 3,888 (stay 2,684, move 139 / fly 8, grow 1,065 / fly 8, fold 0); hatchback 5,284; SUV 5,711
  (100 places unreached); pickup 5,018. 831 coupé cubes shrunk at the outline. Plan files 0.6-1.6 MB (one loaded per session).
- **Holes (coupé -> coupé, 0-4 s every 0.2 s, after the polish):** worst 2.45 % at 0.2 s / 2.28 % at 0.4 s = the coupé's own
  see-through grille before its cubes turn; from 0.6 s on at most 0.19 %. (Step 2 at 2 s pace: 5.5 cm 0.30 % / 7.5 cm 0.28 %
  worst, 0.22 % / 0.21 % from 0.3 s on.) coupé -> sedan holes aren't meaningful until step 3 (the sedan's bigger parts aren't
  built yet).
- **Load timings (ms after the intro starts, dev server, this laptop):** atlas 85-95, plan 106-129, first live data 215-238,
  cockpit measured 223-296, x-ray car 554-2,477 (the slowest and most variable). All in long before the flip (~6 s in), so r = 1.
- **Adaptive timing:** `?nanoSlow=4000`: r 0.40 at once, reaches the designed end as loading ends, eases back to 1 over ~1 s
  (max change 0.13 per 100 ms); `?nanoSlow=14000`: holds 4.05-13.91 s, "Connecting to the car…" at 8 s into the hold.
- **Wheels (add-on 1):** the sedan's x-ray front wheels were modelled steered 26.5°; after the fix the intro's x-ray car matches
  the dashboard's within 1 px in front / three-quarter / side for sedan and coupé.

## Open issues

1. **NEW: the x-ray lamp glows float in the air on non-coupé cars** (a red ball beside the hatchback, above the pickup's
   roof). The glows sit at `geometryOf(...).lamps` (`carModel.js lampPair`: the `LightFront` meshes' centres in front of the
   car's middle, else a front-corner guess) mapped through the footprint match (`StageCanvas hudFrame` -> `scene.setGlows`).
   For cars whose `LightFront` meshes aren't found (or are grouped differently) the fallback guess lands off the body. Fix:
   take the paired model's real lamp positions (check each GLB's LightFront meshes / names; per-type table if needed), and
   **hide the glows when the lamps can't be found** instead of guessing.
2. **Hand-off look (step 4):** the intro draws the x-ray without the dashboard's depth fog and through bloom + ACES, so it is
   brighter (the punctured tyre reads as a solid red block in the intro, faint on the dashboard). Ramp fog / bloom / exposure
   during the assemble swing and pixel-diff the final frame against the dashboard (Krish's requirement).
3. **coupé -> sedan / others (step 3):** move travel, fold and grow motion aren't implemented in the shader yet (grow cubes
   hidden, move/fold turn in place); the holes check must then count the paired car's silhouette part by part as it is due.
4. **SUV / pickup:** much bigger than the coupé: many moves / flights, 100 unreached places on the SUV's tail (left as is).
5. **Hold pulses** are subtle at 15-25 px per cube (strengthened once; tunable in `nano.js` GLASS_FRAG).
6. **fps** not measured yet (step 5); Safari can't run on this Windows laptop (deliver `e2e/safari.mjs`-style script only).
7. The Skip link fades with the overlay during the roll-in and the flip (approved look) but stays clickable; Esc always works.
8. `e2e/intro-check.mjs` (the old v4 intro) still fails at step 2 on this laptop, as before 5F.
9. The vehicle node is currently set to the **coupé, ignition off**, and reports faults (the x-ray zones show violet / red);
   the e2e scripts rewrite the car type in their own browser only, never on the node.

## Next action

**Step 4 for the coupé** (plan file, "Step 4"): `hud.js` beats re-timed on the nano clock (lock-on at max(1.6, last landing
+ 0.1) capped 2.2 designed, i.e. ~3.2-4.4 s real at the 0.5 base); the landed cubes hold through the lock-on; at assemble
they dissolve nose -> tail over 0.3 s (designed) with `NANO.uNanoForce` forcing the x-ray fully revealed and the last paint
gone; the camera swings from the orbit's end to the dashboard's turntable (the old intro's D6 glide recipe in
`StageCanvas.introFrame`, seeded from the ignition camera); bring in the depth fog and ramp bloom / exposure to the
dashboard's during that swing; then 5F's lock-on brackets + live labels (`hudParts.js`, `Hud.jsx`; engine label rules
above), FLIP into the real cockpit chips (Fuel chip -> fuel level), panels in a 60 ms stagger, verdict headline in the rung
colour, the hand-off (`done`, focus `h1.ck-title`, aria-live "Dashboard ready", the alarm banner), and the pixel diff of the
final frame against the dashboard. Then step 5, then step 3.
