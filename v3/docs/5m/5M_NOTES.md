# Spec 5M: performance pass, notes

Spec: [TORQUETWIN_V5M_PERFORMANCE.md](TORQUETWIN_V5M_PERFORMANCE.md). Branch `spec-5m-perf` (from `release-final` at
6cf09f9).

## Step 1: §0 measurements (baseline, nothing changed yet)

### How it was measured
- **Machine:** MacBook Air M4 (Mac16,12), 16 GB, Chrome 157 (ANGLE Metal Renderer: Apple M4), **on battery** (70 → 66 %).
  No thermal or performance warnings were recorded (`pmset -g therm`).
- **Browser setup:** real Chrome in a visible window, driven by Playwright. The viewport is 1440 × 900 at device pixel
  ratio 2. Each run gets a fresh browser with a throwaway profile.
- **Build:** the production build (`vite build`, served by `vite preview`), with `&debug` on every URL so `?nostage` and
  `?noblobs` work in that build. Plus one run on the dev server (:5173, what `run.command 3` serves).
- **Data:** the mock live socket (`e2e/mock-live.mjs`, one healthy sedan frame a second). For "knock", the frames carry a
  confirmed knock: engine label, the alarm, and +14 dB in 5.5–8 kHz. For "notification", a critical alarm toggles every
  2.5 s.
- **Timing:** each run lasts 15 s, after the car has fully faded in plus 3 s, with a 20 s cool-down between runs. The
  intro is measured from load until the hand-off plus 1 s (13.5 s).
- **Tools:** the overlay is `?perf=1` (`src/lib/perfOverlay.js`). The harness is `e2e/perf-measure.mjs`, and the trace
  summary comes from `e2e/perf-trace-summary.mjs`. Raw numbers per run are in `measure/baseline/*.json`.
- **What the columns mean:**
  - **CPU** is Δ CPU time ÷ wall time per Chrome process, the measure Chrome's Task Manager uses: 100 % = one core busy.
    "renderer" is the page; "GPU-proc" is Chrome's GPU process.
  - **GPU util** is macOS's whole-machine "Device Utilization %" (from `ioreg`). The number in brackets is the idle
    baseline sampled in the 8 s before the run.
  - **stage draws/s** is how many frames per second the 3-D stage actually drew.
- **Caveat:** 1440 × 900 at 2× is 2880 × 1800 device pixels, a little more than this panel (2560 × 1664). The numbers
  are slightly pessimistic compared with a full-screen window here.

### The table

| Scenario | Flag | fps | p95 ms | frames > 20 ms | CPU renderer % | CPU GPU-proc % | GPU util % (idle) | stage draws/s | calls / triangles per draw | backdrop-filter on screen / all · SVG filters on screen | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Cockpit idle** | none | **49.4** | **33.4** | 159 | **40.1** | **56.3** | **98.7** (15) | 49.5 | 214 / 913k | 32/32 · 5 | 0 | 32 |
| | glass=solid | 60.0 | 17.6 | 0 | 23.3 | 42.1 | 84.5 (15) | 60 | 214 / 913k | 24/24 · 0 | 0 | 33 |
| | noblur | 52.8 | 33.3 | 108 | 41.9 | 58.1 | 97.9 (9) | 52.8 | 214 / 913k | 26/26 · 5 | 0 | 35 |
| | nostage | 59.8 | 17.1 | 4 | 7.5 | 6.3 | 52.9 (12) | 0 | n/a | 32/32 · 5 | 0 | 15 |
| | noisland | 49.4 | 33.4 | 159 | 40.9 | 58.1 | 98.8 (3) | 49.4 | 214 / 913k | 32/32 · 5 | 0 | 32 |
| | nonotif | 49.6 | 33.4 | 156 | 40.5 | 58.7 | 98.9 (12) | 49.7 | 214 / 913k | 32/32 · 5 | 0 | 31 |
| | noblobs | 49.9 | 33.4 | 151 | 40.8 | 58.8 | 98.8 (12) | 49.9 | 214 / 913k | 32/32 · 5 | 0 | 37 |
| **Signature lab idle** | none | 58.3 | 17.7 | 25 | **48.2** | **70.6** | **98.7** (12) | 58.3 | 214 / 917k | 32/42 · 5 | 0 | 36 |
| | glass=solid | 60.0 | 17.7 | 0 | 22.0 | 44.2 | 84.1 (12) | 60 | 214 / 917k | 25/30 · 0 | 0 | 37 |
| | noblur | 60.1 | 17.2 | 0 | 43.7 | 58.3 | 84.0 (10) | 60.1 | 214 / 917k | 26/36 · 5 | 0 | 43 |
| | nostage | 59.8 | 17.8 | 4 | 15.5 | 17.3 | 60.3 (10) | 0 | n/a | 32/42 · 5 | 0 | 15 |
| | noisland | 59.9 | 17.7 | 2 | 49.9 | 72.9 | 98.7 (8) | 59.9 | 214 / 917k | 32/42 · 5 | 0 | 34 |
| | nonotif | 60.0 | 17.5 | 0 | 45.9 | 65.5 | 92.3 (12) | 60 | 214 / 917k | 32/42 · 5 | 0 | 32 |
| | noblobs | 60.1 | 17.1 | 0 | 49.5 | 72.1 | 98.8 (11) | 60.1 | 214 / 917k | 32/42 · 5 | 0 | 36 |
| Signature lab, knock | none | 53.5 | 33.3 | 84 | 41.1 | 62.5 | 98.7 (12) | 53.6 | 234 / 931k | 34/44 · 6 | **1 (202)** | 40 |
| Notification card animating | none | 48.4 | 33.4 | 146 | 42.1 | 59.0 | 98.6 (12) | 48.4 | 214 / 912k | 32/32 · 5 | **5 (224)** | 40 |
| Ignition intro + nano flip | none | 41.2 | 34.8 | lowest 1 s: **24 fps** | 34.8 | 34.1 | 96.1 (12) | 40.8 | 322 / 802k | 32/32 · 6 | **8 (207)** | 52 |
| Landing page scroll | none | 60.0 | 18.0 | 0 | 2.0 ⚠ | 1.7 ⚠ | 80.3 (12) | 50.4 | 72 / 24k | 0/6 · 0 | 0 | 23 |
| Cockpit idle, **dev server** | none | 49.2 | 33.4 | 162 | 44.4 | 58.1 | 98.7 (24) | 49.2 | 214 / 912k | 32/32 · 5 | 0 | 63 |

⚠ **The landing run's CPU numbers can't be right.** The page drew 50 frames per second and the GPU sat at 80 %. Its fps
and GPU numbers are believable, but the CPU sampling apparently missed its processes. I'll check it when the landing
page is re-measured in step 4.

### The Chrome trace (Cockpit idle, 10 s, with screenshots)

| Bucket | busy ms in 10.2 s | % of one core |
|---|---|---|
| Scripting | 646 | 6 % |
| Rendering (style, layout) | 103 | 1 % |
| Painting | 20 | 0.2 % |
| Compositing (renderer compositor + Viz) | 5122 | 50 % |
| **GPU (GPU process)** | **10054** | **99 %** |

**The GPU process's main thread was busy 98.5 % of the time.** 82 % of the time went to
`IOSurfaceImageBacking::WaitForCommandsToBeScheduled`, which means Chrome waiting on Metal: **the GPU is saturated.**
The page's own main thread was busy only 9 %. So this isn't a JavaScript problem; it's the GPU drawing too much,
every frame.

### What the numbers say
- **The idle dashboard keeps the GPU at ~99 % and uses ~1 core of CPU.** With an idle machine reading 12–15 % GPU,
  that's the heat. Cockpit idle also drops frames: 49 fps, p95 33 ms, and 159 of the ~740 frames took over 20 ms.
- **Removing the 3-D stage (`nostage`) removes most of it:**
  - renderer CPU 40 → 7.5 %;
  - GPU process 56 → 6 %;
  - fps 49 → 60.

  The stage draws about 50 frames a second while nothing on screen changes. Each frame is 214 draw calls and about
  0.9 M triangles at pixel ratio 2.
- **The glass is the second cost (`glass=solid`).**
  - With the stage still on: renderer 40 → 23 %, GPU process 56 → 42 %, and frames over 20 ms 159 → 0.
  - 32 elements on screen use `backdrop-filter`, 5 of them with the refraction SVG filter. Because the canvas behind
    them changes every frame, each one is re-blurred every frame.
  - Even with no stage, the glass alone keeps the GPU at 53–60 % (idle ~12 %).
- **Main-thread stalls of ~200 ms.**
  - The notification card animating: 5 long tasks in 15 s, the longest 224 ms; lowest 1-second average 36 fps.
  - The knock alarm arriving: one long task of 202 ms.
  - The intro: 8 long tasks, up to 207 ms; its lowest 1-second average is 24 fps against a target of ≥ 50.
  - Likely source: the refraction library re-making its filter (canvas drawing plus `toDataURL`) whenever a refracting
    surface changes size, such as the card morphing or a card appearing. To be confirmed in step 3.
- **What isn't a cost:**
  - The progressive blur under the top bar (`noblur`): within noise on Cockpit, a small gain on the lab.
  - The islands, the notification kill switch when idle, the garage light and grain (`noblobs`).
  - Memory is clean after the intro. Before it: 0 geometries (the canvas starts empty). Roll-in peak: 208 geometries,
    54 textures, 124 programs. 5 s after the hand-off: 112 geometries, 3 textures, 27 programs. Geometries and textures
    are back to the dashboard's own 112/3. The 27 programs are the known 5F leftover (the x-ray materials' intro variants).
- **Dev mode is not the problem.** Dev server against production build, Cockpit idle: same fps (49.2 vs 49.4), same GPU
  process (58 vs 56 %), +4 points of renderer CPU and twice the heap (63 vs 32 MB). The lag Krish saw on
  `run.command 3` was almost all GPU, not dev mode.

### Top 3 costs, in the order they'll be fixed
1. **The 3-D stage renders continuously at full resolution while idle:** ~50 draws a second, 214 calls and ~0.9 M
   triangles each, at DPR 2. `Director.active` is true whenever the car is visible, so the frame loop never drops to
   on-demand. → Step 2: render on demand, the turntable easing to a stop after 30 s, DPR cap 1.5.
2. **Glass over the live canvas:** 32 `backdrop-filter` surfaces on screen, 5 refracting, all re-blurred every frame
   because the canvas behind them changes every frame. → Step 3: refraction on at most 2 surfaces, baked frost over the
   stage, smaller blur radii, no blur on small elements.
3. **~200 ms main-thread stalls when glass surfaces change** (notification card, knock alarm, intro). They drop the
   notification to 36 fps and the intro to 24 fps for a second at a time. → Steps 3 and 4: stop re-making refraction
   filters on every morph, and no animated blur in the steady state.

Checks: `npm test` (231 + 4 new frame-statistics tests), `npm run build` (typecheck + Vite).

## Step 2: render on demand, pixel ratio 1.5, the intro's leftovers (§1c)

### What changed
- **The stage draws only when something asks** (`stage/StageCanvas.jsx`, `stage/director.js`). The canvas's
  `frameloop` is `demand` for good.
  - **Full rate:** a transition, the intro, a drag, a fade, a pending shot.
  - **~30 fps:** the idle motion (turntable, Health check spin, the lab's sway) or the pulse on a faulty part.
  - **Otherwise nothing.** A car standing still draws nothing until `store.wake()` (a shot, a style, the model), an
    input, or a 4 Hz layout watch sees the car's slot or a pin's chip move.
  - Before, `Director.active` was true whenever the car was visible, so the loop never left `always`.
- **The turntable eases to a stop 30 s after the last input** (pointer, key, wheel, scroll, touch), over ~3.7 s, and
  starts again on any input.
  - It also stops at once when the tab is hidden, the window loses focus, or the car is scrolled out of view.
  - The lab's sway slows with it and freezes where it is; it doesn't jump.
  - The spin is a little slower: 0.08 rad/s, down from 0.11.
- **Pixel ratio 1.5** (was 2 outside WebKit). It drops to 1 during the full-screen dive and pull-out sweeps.
  - Line widths are in device pixels, so they're scaled by ratio ÷ 2 (`setLineScale`), and the lines keep their
    weight on screen.
  - Crops (camera pinned to the same pose, before on the left): `5m-step2-overview-dark.jpg` and
    `5m-step2-overview-light.jpg`. Same car, same line weight.
- **The intro's leftover programs are gone.** Two frames after the intro finishes, each dashboard material keeps only
  the program it draws with now (`pruneStalePrograms`). The other variants it compiled under the intro's renderer
  state (tone mapping, clipping, no fog) are released.
  - Programs after the hand-off: **27 → 7**. A dashboard loaded without the intro has 6.
  - The 7th is a single hidden material whose only compile happened under the intro's state.
  - Geometries and textures are 112 / 3 either way.
- **The legacy intro's PMREM leak is fixed** (`intro/introScene.js`): the render target is kept and freed, not only
  its texture. `scene.js` already had this fix.
- **No dashboard extras exist:** no shadows, no reflector floor, no bloom; the intro's composer is disposed at the
  hand-off. **One render loop:** the stage's. The other rAF loops on the dashboard are one-shots (count-up, Doorway's
  first 1.5 s, hover coalescing) or the Stethoscope mic.

### Numbers (battery, same harness)
"Idle" now means measured after the stage has rested (no draw for 1.5 s). "Turning" is the first 30 s after load.
Raw numbers are in `measure/step2/` and `measure/step2b/`.

Runs 11–20 of the first step-2 pass were spoiled: the laptop was in use (the idle GPU baseline jumped to 77 %, and
input restarted the turntable). Those scenarios were re-run in `step2b`. The notification run's CPU sample was bad
again (1.7 %); it was re-checked on its own (`notify-recheck.json`).

| Scenario | Baseline fps / p95 | Step 2 fps / p95 | CPU page + GPU proc, baseline → step 2 | GPU util, baseline → step 2 | stage draws/s | long tasks (max ms), baseline → step 2 |
|---|---|---|---|---|---|---|
| **Cockpit idle** | 49.4 / 33.4 | **59.7 / 17.4** | 40 + 56 → **7.7 + 6.2** | 99 → 53 % | 50 → **0** | 0 → 0 |
| Cockpit, turntable turning | (49.4 / 33.4) | 60.1 / 17.5 | → 24 + 33 | → 85 % | 30 | 0 |
| **Signature lab idle** | 58.3 / 17.7 | **59.7 / 17.0** | 48 + 71 → **16 + 17** | 99 → 65 % | 58 → **0** | 0 → 0 |
| Signature lab, knock | 53.5 / 33.3 | 60.1 / 17.2 | 41 + 63 → 28 + 40 | 99 → 74 % | 54 → 30 (the pulse) | 1 (202) → **0** |
| Notification animating | 48.4 / 33.4 | 54.4 / 18.3 | 42 + 59 → 36 + 46 | 99 → 82 % | 48 → 36 | 5 (224) → **4 (112)** |
| Ignition intro | 41.2 / 34.8, lowest 1 s **24** | 52.1 / 33.4, lowest 1 s **31** | 35 + 34 → 36 + 34 | 96 → 89 % | 41 → 49 | 8 (207) → 6 (172) |
| Landing scroll | 60.0 / 18.0 | 60.0 / 17.5 | (2 + 2: a bad sample) → 29 + 27 | 80 → 83 % | 50 → 60 | 0 → 0 |
| Cockpit idle, dev server | 49.2 / 33.4 | 59.3 / 17.6 | 44 + 58 → 5 + 4 | 99 → 69 % | 49 → 4 | 0 → 0 |

**What it means.** On Cockpit idle, Chrome's CPU fell from ~97 % of a core to ~14 %, and the dropped frames are
gone. The GPU is still at ~53 % with nothing drawing. That's the step-3 problem: the same 53–60 % shows with no stage at
all (`nostage`).

### Step 3's starting point: what keeps the GPU busy with nothing moving
Cockpit with no stage, 15 s each, step-2 build:

| Variant | CPU page + GPU proc | GPU util (idle) |
|---|---|---|
| nostage | 6.6 + 5.5 | 54 % (10) |
| nostage, no overlay | 3.8 + 2.3 | 63 % (3) |
| nostage, `noanim` (every CSS animation and transition off) | 8.1 + 5.9 | 57 % (3) |
| nostage, `refract=off` | 8.3 + 6.3 | 55 % (1) |
| **nostage, `noglass`** (no backdrop-filter anywhere) | 4.6 + 2.1 | **10 %** (3) |
| nostage, `noanim` + `noglass` | 5.1 + 2.2 | 7 % (4) |
| with the stage resting, no overlay | 3.9 + 2.4 | 61 % (1) |

So **the frosted glass itself** costs ~45–50 points of GPU on a still page. CSS animations, the overlay and refraction
don't cause it.

### The ~200 ms freezes: refraction ruled out

| Scenario | long tasks (max ms) |
|---|---|
| Notification animating, step 2 | 4 (112) |
| … with `refract=off` | **4 (112)**: unchanged |
| … with `nonotif` (the card's animation off) | **0** |
| Knock arriving, step 2 | 0 (was 1, 202 ms, in the baseline) |
| … with `refract=off` | 0 |

Turning refraction off doesn't change the notification's long tasks; turning the card's animation off removes them. The
cause is the card's own animation code, not the refraction filter being rebuilt. The knock freeze is already gone
after step 2.

Checks: `npm test` 237 pass (2 new director tests: the idle stop and hold), `npm run build` clean.

## Step 3: glass and the progressive blur (§1a–1b)

### What step 2 left, and why
With the stage resting, Cockpit idle still held the GPU at ~53 %, and it was the same with no stage at all. A trace
showed Chrome drawing only ~1 frame a second: the 1 Hz live data. Each of those frames re-ran about 5 full-window blur
passes, and that alone kept the GPU over 50 %.

| Cockpit at rest, no car | Chrome frames/s | blur passes/s | GPU | WindowServer CPU |
|---|---|---|---|---|
| with glass | 1.1 | 5.6 | 56–65 % | 1.8 % |
| `noglass` | 1.1 | 0 | 12 % | 2.0 % |

In Chrome, any change inside or under an element with `backdrop-filter` re-runs its blur. Every card shows live
numbers, so every card re-blurred every second. Nothing animated: the cost was the steady glass itself.

### What changed
- **Baked frost** (`glass.css`): the same tint, edge light and shadow, with **no `backdrop-filter`**, on:
  - the cards, the rail and the doorway;
  - the small controls: pills, buttons, tab rows, chips, and the library's `.lg-glass` tab rows and buttons;
  - the floating things: popovers, tooltips, drawers, the island card, the connection notice. Those are 86 % opaque, so
    a blur under them didn't show anyway.

  The page behind the cards is a smooth gradient, where a blur barely shows. The chips over the car get a denser tint
  (`--g-tint-chip`), because the car's lines are no longer blurred behind them.
- **Real blur is left only on the two surfaces that float over the page for a moment:** the notification card and the
  assistant drawer. These are also the only ones that refract: `Refractor` handles exactly these two, at most 2. Before,
  every card of at least 160 × 120 refracted, with no limit.
  - `Refractor` no longer rescans on scroll and no longer measures every card.
  - It also stops for the older intro (`html.intro-running`), not only the ignition intro.
- **`--g-blur` 22 → 16 px.** **TopBlur: 6 layers → 2** (12 px over the top band, 3 px fading out below it).
- **`prefers-reduced-transparency`** gets solid glass: nothing blurs or bends, and that includes the card, the drawer
  and the bar.
- **Crops (before on the left, camera pinned):**
  - `5m-step3-overview-dark.jpg`, `5m-step3-overview-light.jpg`, `5m-step3-signatures-dark.jpg`,
    `5m-step3-signatures-light.jpg`;
  - `5m-step3-bar-notify-signatures-{dark,light}.jpg`: the lab scrolled 260 px under the bar, with an alarm's card open.
  - The cards, chips, tab rows and bar read the same.
  - In both builds the before shot was taken before the card had appeared, so the card itself has no before to compare.

### Numbers (battery)
Raw numbers are in `measure/step3/`; the Cockpit runs after the chip fix are in `measure/step3b/`.

| Scenario | Baseline | Step 2 | **Step 3** |
|---|---|---|---|
| **Cockpit idle**: fps / p95 | 49.4 / 33.4 | 59.7 / 17.4 | **60.0 / 18.2** |
| … CPU page + GPU process | 40 + 56 | 7.7 + 6.2 | **5.5 + 2.3** |
| … GPU util (idle ~6 %) | 99 % | 53 % | **8–19 %** across the Cockpit runs with the stage (run-to-run noise ±5) |
| **Cockpit, no stage**: GPU util (target ≤ 25 %) | 53 % | 54–60 % | **9 %** (`noglass`: 6 %) |
| **Signature lab idle**: CPU page + GPU process | 48 + 71 | 16 + 17 | **8.9 + 6.5** |
| … GPU util | 99 % | 65 % | **24 %** |
| Turntable turning (30 fps): CPU / GPU util | (40 + 56 / 99 %) | 24 + 33 / 85 % | 24 + 25 / 71 % |
| Signature lab, knock (fault pulse at 30 fps) | 41 + 63, GPU 99 % | 28 + 40, 74 % | 26 + 22, 69 % |
| Notification animating: fps, lowest 1 s | 48.4, 36 | 54.4, 48 | **60.0, 60** |
| … CPU / GPU util | 42 + 59 / 99 % | 36 + 46 / 82 % | 25 + 25 / 70 % |
| Elements with backdrop-filter on screen (Cockpit) | 32 (5 refracting) | 32 (5) | **2** (the bar's layers) |

**Long tasks (> 50 ms), as asked:**

| Scenario | Baseline | Step 2 | **Step 3** |
|---|---|---|---|
| Notification animating (15 s) | 5, max 224 ms | 4, max 112 ms | **0** |
| Knock arriving | 1, 202 ms | 0 | **0** |

**The refraction rebuild is ruled out** as the cause (step 2: `refract=off` left the notification's 4 long tasks as
they were). The freezes went away with the baked glass. The exact mechanism isn't isolated; the likeliest is the
main-thread paint and commit work for the 30-odd blurred layers on every frame of the card's animation.

**The intro, against the 50 fps target:** 53.3 fps average, **lowest 1-second average 32 fps**. Baseline 24, step 2 31.
Still 5 long tasks (max 177 ms). It doesn't meet the target yet. Memory 5 s after the hand-off: 112 geometries,
3 textures, 7 programs.

**Also found:** `?glass=solid` (the WebKit fallback) now costs *more* GPU than the baked frost: 36–46 % against
8–19 %. Its sheen and SVG-noise images on every card are re-drawn with each 1 Hz update. This matters for Safari. It
goes on the step-5 list, along with the pins drawing above the notification card (a stacking bug that predates 5M:
`.car-pins` at z 2 sits above the whole `.shell` at z 1).

Checks: `npm test` 238 pass (the refraction test rewritten for the 2-surface cap; a new test for the baked glass),
`npm run build` clean.

## Step 3c: frost composited by the stage (option C)

### What changed
Step 3 baked the cards' glass: no live blur, so the car no longer showed through the cards at all. Krish chose option C,
a pre-blurred backdrop drawn by the stage itself:
- **`stage/frost.js`.** After the stage draws a frame, it copies the frame (one blit, only around the cards: no second
  render of the scene's ~214 draws), downsamples it to ¼ size, and blurs it with a two-pass Gaussian (σ = the glass's
  16 CSS px). It then composites the blurred copy into the canvas **only inside the cards' rounded rects** (a
  rounded-box distance with a 1 px soft edge, up to 16 rects as uniforms). Everywhere else the sharp scene stays.
  - **It runs only when the stage draws anyway:** nothing while idle.
  - **Bright spots are soft-capped** (premultiplied luminance eases from 0.45 to at most 0.6, then × 0.92), so headlights
    and the knock glow don't show through as smudges.
  - **In the light theme the copy is weaker (× 0.6).** The car's lines there are dark, which the brightness cap doesn't
    touch.
- **`stage/frostRects.js`.** It tracks the cards over the stage (`.main .glass/.panel`, the rail, the doorway; not the
  notification card or the drawer, which keep their real blur).
  - **When it measures:** only on a ResizeObserver hit, on a card added or removed (a filtered MutationObserver: live
    text changes don't match), on a scroll or resize, and in the stage's existing 4 Hz rest watch.
  - **When it asks for a frame:** only when a rounded rect really changed. A unit test checks that a card whose text
    changes triggers nothing.
- **Cards over the stage** get `--g-tint-stage`, 34 % of the page colour (light in the light theme), through
  `html.frost-stage`. Pages without the car (and `?nostage`) keep step 3's baked tint.
  - **The fade:** tint and frost fade over 300 ms when they come and go (the intro hand-off, a tab change). A sampled
    tab change shows the tint stepping 0.62 → 0.50 → 0.60 → 0.62 and back, with no jump. It is instant with reduced
    motion.
- **`?glass=solid` and Safari** use the same glass. The old solid card rule (`v4.css`: a sheen and an SVG noise on every
  card) is gone. `?nofrost` is a new kill switch. `prefers-reduced-transparency` keeps its solid tints, with no frost.

### Contrast (`e2e/frost-contrast.mjs`)
Every text box on a frosted card, measured against what is under it.
- **Scenes:** the car's headlights, then the knock glow (fault pulse at its peak) behind at least two cards, on the
  Cockpit and the Signature lab, in both themes.
- **The worst case under each text box:** the 98th or 2nd percentile background pixel, with the text's colour and
  opacity.
- **Results:**
  - **Dark:** all text over the car is ≥ 7.6:1.
  - **Light:** one card failed at 34 %, the Cockpit's Signature lab doorway ("Open", `--text-dim`, 4.3:1; it is 5.3:1
    without the car).
- **The fix:** that card alone gets 50 % in the light theme, which brings it to 4.56:1. The worst light text elsewhere
  over the car is 4.93:1.
- **A measurement artefact, fixed in the check:** a term's dotted underline kept its colour when the text was hidden, so
  it read as "background". With that fixed, "34 s learned" passes.

### Crops
Before = step 3 (baked) on the left, after = 3c, camera pinned close enough that the car sits behind at least two cards.
`perf-crops.mjs --check-cards 2` compares the after shot with the same frame without the canvas, and fails unless the
car changes more than 3 % of at least two cards' pixels.
- `5m-step3c-overview-{dark,light}.jpg`: behind 3 cards.
- `5m-step3c-signatures-{dark,light}.jpg`: behind 2 cards.
- `5m-step3c-solid-overview-{dark,light}.jpg`: `?glass=solid`, the Safari path, now the same look.

### Numbers (battery, 21 %, `measure/step3c/`)
| Scenario | Step 3 | **Step 3c** |
|---|---|---|
| Cockpit idle: fps / CPU page + GPU process / GPU util | 60.0 / 5.5 + 2.3 / 8–19 % | **60.0 / 5.4 + 2.2 / 22.7 %** (stage draws 0/s) |
| Cockpit idle, `glass=solid` (Safari path) | 36–46 % | **17 %** |
| Cockpit, no stage | 9 % | **10.5 %** |
| Signature lab idle | 8.9 + 6.5 / 24 % | **9.3 + 6.5 / 28.7 %** (stage draws 0/s) |
| Turntable turning (30 fps) | 24 + 25 / 71 % | **25.3 + 22.3 / 74.3 %** |
| … the same with `?nofrost` | | 24.7 + 20.9 / 73.3 % |

- **The frost's own cost while the stage draws:** about 1 point of GPU and 2 of CPU (turning, with against without).
- **While idle the stage draws nothing, so the frost does nothing.** The idle readings above step 3's are run-to-run
  noise in a counter that sat at 2–10 % between runs. `glass=solid` renders the same page and read 17 %.
- **The recheck was discarded.** A 3-run recheck started as the battery reached 20 %, where Chrome's Energy Saver caps
  the page at 30 fps (every run read 30.0 fps with 450 frames over 20 ms), so it doesn't compare with anything:
  `measure/step3c-recheck/`, kept for the record only.
- **The remaining measurements need a charged battery** (or the plugged-in set at step 6).

### Checks
- **Unit tests:** `npm test` 244 pass (`tests/frost.test.js`: distance, taps, cap, selection, "only on a real change";
  `tests/glass.test.js`: no sheen or noise for solid, the stage tint in both themes).
- **Build:** `npm run build` clean.
- **E2E:**
  - `glass-check` passes (no dark flashes, the canvas never hidden while the car should show).
  - `notify-check` stops at the same line on the step-3 build too: the refracting Acknowledge isn't `.btn.primary` in
    Chrome. That predates this step and goes on the step-5 list.
  - `smoke` needs the real backend.

## Step 4: React, charts, animations, the intro's stalls (§1d–1e)

### What changed
- **The live data is an external store, not a context value** (`lib/liveStore.js`, read in `live.jsx` with
  `useSyncExternalStore`).
  - **Before:** a frame re-rendered every consumer, and a 1 s `now` ticker re-rendered all of them again in between.
  - **Now:** a snapshot is replaced only when one of its fields really changes. The clock re-derives only
    `live` / `stale` / `down`, and tells nobody unless one of them flips.
  - **`useLive('link', 'stale')`** re-renders on those fields only. **`useLiveSelect(fn, eq, dep)`** re-renders on a
    derived value.
  - **The shell no longer re-renders on a frame:** it reads `hasLatest`, the link state and the vehicle. The bar's trip
    clock is its own small component. The stage root reads one key string for the car, zones and mood.
  - **The assistant follows the data only while its drawer is open.** Questions read the store at the moment they are
    asked.
  - **Tests:** `tests/liveStore.test.js` (4 tests): one publish per frame, none from the clock alone, one when the car
    goes stale, `down` kept while unchanged.
- **Render counts** (`e2e/render-count.mjs`: a stand-in React DevTools hook, the DevTools "did this fiber render" rule,
  the dev server, the Cockpit, 10 s of live data):

  | | Step 3 | **Step 4** |
  |---|---|---|
  | Commits | 41 | **20** |
  | Component renders | 2,190 (219/s) | **630 (63/s)** |
  | Where renders start | `LiveProvider` ×21 (the whole tree, twice a second) | the Cockpit, the bell, the rail's link pill, the doorway: once per frame each |

- **The lab's canvas charts.**
  - **Heatmap (the spectrogram):** each frame brings a whole new window, not one new column, so the cells are all
    redrawn. That is now cheap: no `z.flat()` / `Math.min(...)` spread, the ramp from a 256-entry lookup table read once
    per theme (it was eight `getComputedStyle` reads per draw), and a reused offscreen canvas.
  - **SpeedMap:** a frame adds to one speed row, so each row's column and boxes are cached, and recomputed only when
    that row's seconds (or the normal it is compared with) change. Before, every row was rebuilt every second.
  - **Both** skip drawing while off screen or in a hidden tab (`useOnScreen`), and draw once when they come back.
- **The Doorway.**
  - **Its morph moves with the `translate` property** (composited, and separate from the `transform` the intro's rise
    animates). Its size still eases (a scale would stretch the text), under `contain: layout`.
  - **Its MutationObserver** acts only when a placeholder comes or goes. Before, it re-measured on every live text
    change in the page.
  - **Checked:** Cockpit → lab → Cockpit lands exactly on the slot each time.
- **Animations.**
  - The looping ones were already opacity-only (`flash`, `pulse`).
  - The island label's fade no longer holds a `blur(6px)` filter for as long as the island is open.
  - The notification card's blur runs only inside its entrance (no lingering fill).
- **The landing page** rests 30 s after the last input: no frames, the canvas keeps its last one, and the looping hints
  pause. It never rests during its intro, the exit or a scroll, and wakes on any input. It already stopped in a hidden
  tab.
- **The ignition intro's stalls.** `e2e/intro-longtasks.mjs` samples the V8 profiler and names what runs inside each
  long task. The stalls during the run were all three.js `onFirstUse`: a program's first draw waits on the GPU process
  for its uniforms. Three fixes:
  - **Every program's first use runs once behind the loading veil,** after the precompile and the warm-up draw (that
    covers the variants first drawn at the hand-off and the end: 60–110 ms each, at ~6.6, 11.2 and 11.6 s).
  - **The lamp glows are compiled visible** (`compileGlows`): they start hidden, so the scene's compile skipped them,
    and they compiled on first light.
  - **The frost pass is created and compiled at stage start** (`prepare()`, parallel compile, then first use), not on
    its first frame right after the intro.
  - **Result on the dev server:** no long task after 1.3 s, where before there were stalls at 6.7, 11.2 and 11.6 s.
    What remains is in the first 1.3 s, before the intro's clock starts.

### Numbers (battery, 58 %, `measure/step4/`)
| Scenario | Step 3 | Step 3c | **Step 4** |
|---|---|---|---|
| Cockpit idle: CPU page + GPU process / GPU util | 5.5 + 2.3 / 8–19 % | 5.4 + 2.2 / 22.7 % | **4.5 + 2.3 / 20.6 %** |
| Cockpit, no stage: GPU util | 9 % | 10.5 % | **12 %** |
| Signature lab idle | 8.9 + 6.5 / 24 % | 9.3 + 6.5 / 28.7 % | **8.2 + 6.2 / 26.4 %** |
| Turntable turning (30 fps) | 24 + 25 / 71 % | 25.3 + 22.3 / 74 % | **22.3 + 19.5 / 68 %** |
| Signature lab, knock | 26 + 22 / 69 % | | **24.5 + 22.1 / 69 %** |
| Notification animating: fps, long tasks | 60.0, 0 | | **60.0, 0** (a first run had one 207 ms task; a re-run alone, 0) |
| Intro: fps, lowest 1 s, long tasks | 53.3, 32, 5 (177 ms) | | **53.2, 34, 2 (168 ms)** |
| Landing scroll | 31.6 + 29.7 / 80 % | | **30.7 + 29.0 / 82 %** |

- **Idle was already near the floor after step 3**, so React's share shows as about 1 point of page CPU at idle and
  2–3 points while the stage draws.
- **The intro's lowest second is still under the 50 fps target.**
  - **The cold start:** the harness starts each run with a fresh browser profile, so the first seconds pay for compiling
    every shader with no cache (a 3.2 s task in one profile, behind the veil, before the intro's clock starts). Those
    seconds count in "lowest 1 s".
  - **The assemble and hand-off are GPU-bound,** with no long tasks. For about a second the stage draws the intro's
    bloom composer and the dashboard frame, while `Hud.jsx` animates a blur filter on each panel.
  - **Where it goes:** step 5's quality tiers (Balanced / Low can drop the panel blur and the bloom's cost).
  - **For step 6:** measure the intro with a warm profile too, which is what a returning visitor gets.

### Checks
- **Unit tests:** `npm test` 248 pass. **Build:** `npm run build` and `tsc` clean.
- **E2E:**
  - `glass-check` passes.
  - Every tab renders the same on step 3 and step 4 (same content, live numbers updating).
- **New tools:** `e2e/render-count.mjs` and `e2e/intro-longtasks.mjs` (also takes `--path` and `--notify` for other
  pages).

## Step 5: quality levels, the bug list, `./run.command demo` (§1f, §2)

### Quality levels (`lib/quality.js`, `lib/qualityApp.js`)
| Tier | Glass | 3-D stage | Motion |
|---|---|---|---|
| **High** | refraction on the notification card and the drawer; the stage's frost | pixel ratio 1.5 | the turntable's idle spin |
| **Balanced** | no refraction; the stage's frost | pixel ratio 1.25 | spin off |
| **Low** | solid glass: no frost, no live blur, the bar's blur off | pixel ratio 1.0; nothing drawn at 30 fps (no spin, no fault pulse) | minimal |

- **Start:** Balanced on battery, High plugged in (Battery API; High where there is none). It follows the charger.
- **Step down** when the p95 frame time stays over 20 ms for 3 s. **Step up** after 30 s of good frames, but never above
  the power level's ceiling. *An addition to the spec:* without that cap, 30 s of good frames on battery would put the
  laptop back on High, which is the heat case.
- **Frame times** come from the stage's own frames (a resting stage costs nothing to watch). A frame late on purpose,
  the 30 fps slot, counts by how far it overran its slot.
- **Never changes** during an intro or while the notification card animates. A change waits for the first frame after.
- **Override:** `?quality=high|balanced|low`, remembered in this browser; `?quality=auto` forgets it. The tier, the
  reason and the ceiling are in `window.__quality` and on the `?perf=1` overlay.
- **Checked:** the canvas is 2160 / 1800 / 1440 px wide on High / Balanced / Low. A screenshot of Low shows solid cards,
  a solid bar and "tier low" on the overlay.
- **Bloom** already runs at half resolution (`mipmapBlur` from half-size mips, the library's default 0.5).
- **Tests:** `tests/quality.test.js` (6 tests, fake clock): the start and the charger, step down at 3 s, a slow-slot frame
  isn't slow, step up to the ceiling only, held during an intro, the override remembered.
- **One leftover:** the library's tab rows keep their own lens (`data-lg-refract`), which refracts only while dragged.

### Bugs
| Bug | Cause | Fix | Caused by the merge? |
|---|---|---|---|
| The 3-D pins and their leader lines drew over the notification card, and over any card the car sits behind | `.car-pins` (portalled to `<body>`) at z 2 above the whole `.shell` at z 1 | z 0: over the canvas (earlier in the DOM), under the shell. Crops: `5m-step5-pins-overview-dark.jpg` | No: v4 step 2 (Oct 17); visible since the 5H notification card |
| `window.__island` and `__notify` exposed in every production build | `DEBUG` is an object of flags, so `if (DEBUG)` was always true | `DEBUG_ON` (dev, or `?debug`) | No: 5C, 5H |
| `?glass=solid` / Safari cost more GPU than the glass (36–46 %) | a sheen and an SVG noise on every card, re-drawn on each update | step 3c: the same glass for all; `glass=solid` Cockpit idle 17 % | It got relatively worse after the merge |
| Refraction filters piling up | every card refracted, a filter per size, never freed | step 3's 2-surface cap. Measured now: 8 at start, 15 after the card's sizes, no growth over 40 s of the alarm looping or a window resize | Yes (Liquid Glass) |
| The card glass, rail and pills declared twice | `v4.css` kept its blur, tint, border and shadow; `glass.css` overrode every property | removed from `v4.css`; computed styles compared before and after on 3 tabs × 2 themes: identical | Yes (Liquid Glass) |
| `notify-check` failing | `.nt-card .btn.primary` (the refracting Acknowledge isn't), `.btn.ghost` (Guidance became `variant="glass"`), a fixed 24 px blur (now the `--g-blur` token), the hooks needing `?debug` | selectors by role and name, the token, `&debug` in four hook-based scripts | Yes (Liquid Glass: Guidance's variant) |

**The notification run's 207 ms task in step 4** didn't come back: a re-run alone had 0. Neither did 40 s of profiling
with the alarm looping.

### `./run.command demo`
- **What it does:** the production build served by the dashboard API on **one port**, with the vehicle node beside it,
  already paired.
- **Building:** it builds only when a source file is newer than `frontend/dist/.demo-build`, with `VITE_ALLOW_DEMO=1`,
  so `?demo=1` works in that build only.
- **The proxy:** `backend/app.py` proxies `/vapi/*` to the node (standard library, no new dependency). The vehicle panel,
  the demo bar and the ignition intro's Start (which posted to `/vapi/control` and failed on :8000) now work on one port.
- **Documented:** `README.md` and `docs/SETUP.md`. `run.bat` doesn't have it (Windows: role 3 for now).
- **Checked on the real stack:**
  - it built, and every URL on :8000 answers 200 (`/dashboard`, `/vehicle.html`, `/`, `/vapi/state`, `/api/health`);
  - ignition and a knock injected through `/vapi` were recognised on the Cockpit ("Knock"), with the demo bar, and no
    page errors;
  - repaired afterwards.

### Numbers (battery, 55 %; `measure/step5/`, `step5b/`, `step5-lab/`, `step5-lab2/`)
| Scenario | Step 4 | **Step 5 (the default on battery: Balanced)** |
|---|---|---|
| Cockpit idle: CPU page + GPU process / GPU util | 4.5 + 2.3 / 20.6 % | **3.9 + 2.2 / 14.8 %** |
| Cockpit idle, Low | | **3.7 + 2.0 / 8 %** |
| First seconds after load (High: the turntable turns) | 22.3 + 19.5 / 68 % | **5.5 + 3.7 / 24 %** on Balanced (no spin); High: 24.5 + 22.1 / 75 % |
| Notification animating: fps / CPU / GPU / long tasks | 59.3 / 26.5 + 22.7 / 73 % / 1 | **59.9 / 13.2 + 14.6 / 59 % / 0** |
| Signature lab idle | 8.2 + 6.2 / 26.4 % | **8.1 + 6.1 / 35 %** (see below) |

- **The lab's idle GPU is noise, not the tier.** Eight lab-idle runs: High 31 / 23.5 / 26 %, Balanced 32.8 / 31 / 33 %,
  Low 34.9 %, `nopins` 36.7 %. Page CPU stayed at 7.7–8.5 % in all of them.
- **What the lab's GPU is:** its live charts repainting each second at 2× device pixels. At step 3 no flag moved it
  either (`nostage` 25 %).

### Checks
- **Unit tests:** `npm test` 255 pass (quality, the Low rules, the pins). **Build:** `npm run build` clean.
- **E2E:** `notify-check` all passed (production build); `glass-check` passed in step 4 with the same glass.

## Step 6: the final check against §3

### One more fix found on the real stack
**The symptom.** The real-stack confirmation (`./run.command demo`) read far more than the mock on the idle Cockpit:
8.7 + 10.4 % CPU and 52 % GPU, against 3.9 + 2.1 % and 11 %, with the stage drawing nothing.

**What the traces showed.** About 30 repaints a second of the whole page, against 3 for the mock, and ten times the GPU
raster.

**The cause.** CSS transitions on layout properties. Real values move every second; the mock's barely do:
- the sensor markers (`left .5s`);
- the classifier's bars (`width .5s`);
- the Health check gauges' pointer (`left .5s`).

Each transition laid out and repainted the page on every frame for half of each second.

**The fix.**
- **Markers and pointers** ride a full-width runner moved by `translateX`. **Bars** use `scaleX` from the left. Both are
  compositor transitions.
- **The waveform's firing guides** are keyed by index, not by their position: all ~13 were replaced every frame.
- **The look is unchanged:** `5m-step6-markers-overview-{dark,light}.jpg` (the camera pinned, markers and bars in the
  same places).
- **Real stack after:** Cockpit idle **7.9 + 7.7 % CPU, 31 % GPU**, and 196 paints in 10 s instead of 682. The backend
  on the same laptop already holds the idle GPU at ~14 % (its models run every second), so the dashboard's own share is
  ~17 %. The rest of the gap to the mock is the real frame: 265 KB parsed a second, and more values changing in it.

### The §3 table (Chrome 157, MacBook Air M4, 1440 × 900 @2x; `measure/final-battery/`, `final-plugged/`, `final-real2*/`)
| Scenario | Target | Baseline (step 1, battery) | **Battery** (Balanced, automatic) | **Plugged in** (High, automatic) | Met? |
|---|---|---|---|---|---|
| Cockpit idle | ≤ 15 % CPU, GPU near idle | 40 + 56 % CPU, GPU 99 % | **3.9 + 2.1 % CPU, GPU 11 %** | 4.7 + 2.5 %, GPU 23 % | **Yes** |
| Signature lab idle | ≤ 15 % CPU, GPU near idle | 48 + 71 %, GPU 99 % | **7.7 + 6.3 %**, GPU 32 % | 8.5 + 6.9 %, GPU 24 % | CPU **yes**; GPU **no**: 23–37 % across 10 runs, any tier, from its live charts repainting |
| No fan or heat after 5 min | Krish confirms | (hot, fan) | **to confirm** (below) | | |
| Interacting (tabs, hover) | 60 fps, p95 ≤ 16 ms | | 59.4 fps, 6 frames > 20 ms in 15 s, 1 long task (64 ms, a tab switch) | 59.7 fps, 2 frames > 20 ms, 1 long task (67 ms) | **Nearly** |
| Ignition intro + nano flip | ≥ 50 fps, lowest 1 s reported | 41.2 fps, lowest 1 s 24 | 54.5 fps, **lowest 1 s 39** | 53.6 fps, lowest 1 s 31 | Average **yes**; lowest second **no** |
| Notification card | 60 fps, no visible drops | 48.4 fps, 146 frames > 20 ms | **60.0**, 0 frames > 20 ms | **60.0**, 0 | **Yes** |
| Long tasks, steady use | none > 50 ms | 5 in 15 s (notification) | 0 in every steady scenario; the intro's 3 are all while loading | 0; the intro's 4 while loading | **Yes**, except the tab switch above |
| Memory | no growth: 10 min idle, 10 intro replays | | | see below | **Yes** |
| First seconds, turntable turning (High) | (not a target) | | 24.5 + 21.3 %, GPU 72 % | 23.7 + 20.6 %, GPU 68 % | |
| Signature lab, knock pulsing | (not a target) | 41 + 63 %, GPU 99 % | 21.6 + 23.7 %, GPU 67 % | 24.9 + 22.7 %, GPU 70 % | |
| Landing scroll | (not a target) | | 60.0 fps, 31.6 + 31.3 % | 60.0 fps, 32.2 + 32.0 % | |
| **Real stack** (`./run.command demo`), Cockpit idle | | | | **7.9 + 7.7 %, GPU 31 %** (14 % of it the backend) | CPU yes |
| Real stack, knock injected, lab | | | | 22.3 + 21.2 %, GPU 74 %, 60 fps, recognised as knock | |

**The p95 column.** "p95 ≤ 16 ms" can't be read literally from this harness. It measures the interval between animation
frames, and at 60 Hz that interval *is* 16.7 ms, with jitter putting the p95 at 17–18.6 ms in every scenario, idle
included. Frames over 20 ms (real drops) are the number that means something: 0 everywhere except the two noted.

**Memory** (`measure/final-plugged/memory.json`, `e2e/memory-check.mjs`):
- **10 min idle:** GL memory flat (113 geometries, 6 textures, 9 programs). The JS heap settles at ~25 MB after 3 min
  (22.4 → 25.7). The renderer and GPU processes are flat (441 / 139 MB).
- **10 intro replays in one tab:** heap and GL flat (113 / 6 / 10). The renderer process grows ~40 MB over the first 4–5
  loads, then holds (505–512 MB): a plateau, not a leak.

**Not met, and what would move it:**
- **The intro's lowest second** (31–39 fps). Every run starts with a fresh browser profile, so the first seconds compile
  every shader with no cache (behind the veil, before the intro's clock starts), and those seconds count. The assemble
  and hand-off are GPU-bound: the bloom composer and the dashboard drawn together for ~1 s, while `Hud.jsx` animates a
  blur filter on each panel. Next: drop the panel blur and draw one of the two on the Balanced and Low tiers, and measure
  a returning visit (a warm profile).
- **The lab's idle GPU** (23–37 %). Its charts redraw every second at 2× device pixels. Next: draw only what changed
  in the slowest charts, or draw them at 1×.
- **The tab switch's one long task** (64–67 ms): the new page's first render.

**Recording:** `5m-idle-perf.webm`, 30 s of the idle Cockpit with `?perf=1` (plugged in: tier high, 60 fps, 0 long
tasks).

### Checks
- **Unit tests:** `npm test` 255 pass. **Build:** `npm run build` clean.
- **New tools:**
  - `e2e/memory-check.mjs`, `e2e/record-idle.mjs`;
  - `perf-measure.mjs`: `--real`, the `interact` run, the `lab` token, custom runs whose query has its own `=`.

## release-final, after the 5M merge: brighter card edges, and the rail's glass switch

### Edges (`glass.css`, one token set)
The 9 % edge disappeared over the lower wine/almond part of the gradient. Now every glass thing (cards, the rail, chart
cards, chips, pills, tab rows, popovers, the library's controls) uses one edge:

| | dark | light |
|---|---|---|
| `--g-edge`, 1 px (also `--g-edge-frost`, `--lg-edge`) | warm ink 18 % (was 9 %) | warm dark ink 20 % (was white 78 %) |
| `--g-hi`, an inset 1 px line along the top | 24 % (was 8 %) | white 90 % |
| `--g-out`, a 1 px line just outside | black 35 % (new) | warm shade 10 % (new) |

`--g-rim` (the top line plus the outer line) starts every glass shadow; the frost controls now get it too.

**How visible the edge is at the foot of the page** (`e2e/edge-crops.mjs`, scrolled to the bottom). The figure is the
contrast of the edge line against what's on either side of it: the weaker of edge vs the card 5 px inside and edge vs
the page 5 px outside, median of 9 points along the bottom edge. Before → after:

| page | dark | light |
|---|---|---|
| Cockpit: rail · lowest cards | 1.03 → 1.26 · 1.27–1.30 → 1.61–1.69 | 1.14 → 1.35 · 1.14 → 1.24–1.25 |
| Signature lab: rail · Signals, Timeline | 1.04 → 1.26 · 1.27–1.28 → 1.63–1.70 | 1.14 → 1.35 · 1.14 → 1.24 |
| Insights: rail · sections | 1.24 → 1.67 · 1.23–1.24 → 1.65–1.68 | 1.07 → 1.24 · 1.05 → 1.24–1.25 |

Crops (the rail's foot and the page's foot at 1:1, before over after): `5m-edges-{overview,signatures,insights}-{dark,light}.jpg`.

### The rail's glass switch (`components/glass/RailLens.jsx`)
- **What replaced the static square:** the `GlassSegmented` lens, vertical, on the library's own springs:
  - `SPRINGS.snap` for the slide;
  - `SPRINGS.jelly` for the stretch along the travel (up to 13 %, from the speed);
  - `lift`/`settle` for a small swell, with the pressed glow.
- **The icons:** each one is as bright as the share of the lens over it, so the new icon lights up as the lens arrives.
- **Keyboard:** Up/Down (wrapping), Home and End move along the rail; 1–6 still jump. `aria-current` is unchanged.
- **Reduced motion:** a 160 ms fade-in at the new icon instead of the slide.
- **Refraction (`railLens()` in `lib/refraction.js`):**
  - on High only, never during an intro;
  - **only while the lens moves;**
  - never as a third surface beside the notification card and the drawer. The Refractor publishes how many surfaces it
    bends.
  - Checked in the browser: with the notification card open, at most 2 surfaces bend while the lens moves. Opening the
    drawer hides the card, so it's the drawer plus the lens, still 2.
- **Why not also at rest, when neither the card nor the drawer is open:** I tried it first. At `quality=high` the stage's idle spin
  redraws behind the rail at 30 fps, and the lens's bend re-ran with every frame:
  - Cockpit idle: GPU-process CPU 24.2 % against 19.8 % on release-final;
  - turning: 23.1 % against 20.1 %.

  A bend over a flat rail tint barely shows, so the lens is frosted at rest. Re-measured: 20.3 %, the same as before.
- **Clip:** `rail-lens-tabs.webm`, all six tabs at `quality=high`: down the rail by click, a jump back to the top, then
  the arrow keys, End, Home and the 6 key.

### Numbers (battery, 83 → 79 %, `measure/edges-lens-{before,after,after2,before2}/`)
**The GPU utilisation column is not usable in these runs.** A `./run.command` stack (the dev server) with a dashboard
open in another Chrome was running all through, and the machine-wide counter read 67–71 % even in the idle gaps between
runs. Both builds were measured under the same load, and the CPU columns count only the test browser's own processes, so
they compare:

| Scenario | release-final: CPU renderer + GPU process | this change |
|---|---|---|
| Cockpit idle | 5.3 + 3.6 | 5.3 + 3.5 |
| Cockpit, turntable turning | 5.5 + 3.7 | 5.4 + 3.6 |
| Cockpit, no stage | 4.5 + 2.7 | 4.3 + 2.7 |
| Signature lab idle | 9.4 + 8.2 | 8.9 + 7.9 |
| Cockpit idle, `quality=high` (stage spins at 30 fps) | 23.3 + 19.8 | 22.3 + 20.3 (frosted at rest) |
| Cockpit turning, `quality=high` | 22.1 + 20.1 | 23.0 + 20.1 |
| Interacting (tab switches every ~3 s, hover) | 34.8 + 25.9, 59.5 fps | 34.9 + 25.6, 59.5 fps |

All runs held 60 fps, and the backdrop-filter count stays at 2/2 at rest. The edges are box-shadows and borders on
elements that are already painted, so they cost nothing at rest.

### Checks
- `npm test`: 257 pass, with new tests for the edge tokens, the rail lens and the refraction rule.
- `notify-check`: passes.
- Two e2e failures, both present on release-final too:
  - **smoke**, "Ask AutoPulse answers": needs the backend, which the preview server doesn't have.
  - **glass-check**, light theme tab pass: 1–2 dark flashes mid-page (2 on release-final, 1 here), nowhere near the rail.

## release-final: the Detectors card holds still; the two old e2e failures fixed

### The Detectors card (Signature lab)
**What was wrong.** The card's height came from its content. The first-screen grid row was
`minmax(min-content, 1fr)` (B16). So opening Why?, rows coming and going (0–5), long names wrapping and the
"2 more / Fewer" button all resized the card, and Model votes and the Doorway below it moved.

**What it does now:**
- **A fixed height from the grid.** The row is `minmax(500px, 1fr)` and the card's cell has `contain: size`, so content
  can't size it. The card is 624 px at 1440×900 and 544 px at 1280×800, the same in every state.
- **Three zones:**
  - **Top**, static: the header, the two meters and Why?.
  - **Middle**, scrolling: the Why? list, or with Why? closed the hint "Open Why? to see which signals are furthest from
    normal."
    - The list is `overflow-y: auto` with `overscroll-behavior: contain`, so page scrolling isn't trapped.
    - `overflow-anchor: none` keeps the scroll position when rows re-order.
    - It has a thin scrollbar, and a 16 px mask fade at an edge only while there is more to scroll that way.
    - It is reachable by keyboard (`tabindex="0"`, an aria-label).
  - **Bottom**, pinned: the sentence (room for 3 lines) and Mark serviced.
- **The rows:**
  - All rows show (up to 5). The "N more / Fewer" button is gone.
  - Each row is 36 px: the name on one line with an ellipsis (the full name in the hover and in `title`), then the
    track.
- **Calm ordering.** `stableRows` in `charts/stats.js` handles it:
  - a row passes the one above only when it is clearly further (more than ×1.2 and more than 0.5 apart);
  - a newcomer has to beat the last shown row by the same margin to get in.
  - Moves are a FLIP slide (transform only, 260 ms), and new rows fade in. Under reduced motion nothing animates.
- **The sentence.** When a fault is confirmed, the overall deviation is under its line and a shown row reads "much
  higher", the sentence is: "Knock confirmed. Overall the sound is still inside this car's normal range, but a few
  signals are well above it."
  - It says "well below it" if every far row reads "much lower".
  - The rows behind it are worked out whether or not Why? is open, so opening Why? never changes the sentence.
  - It holds for 3 s after the last far row, so a signal at the cut-off doesn't flip it every second.

**Check: `e2e/detectors-check.mjs`.**
- **Setup:** the live mock learns the car's normal, then a knock is injected with an overall deviation of 1.7 (under
  the 3.5 line, as on the real stack). Why? is open, and the run lasts 30 s.
- **Measured:** a rAF loop records the card, Model votes, the Doorway, the bottom row and the first card below, every
  frame.

| | frames | largest move of anything | card height in every state |
|---|---|---|---|
| 1440×900 dark | 1815 | 0.00 px | 624 |
| 1440×900 light | 1587 | 0.00 px | 624 |
| 1280×800 dark | 1829 | 0.00 px | 544 |
| 1280×800 light | 1573 | 0.00 px | 544 |

- **Card states compared:** learning, healthy, Why? closed, the knock with 0 rows and with 5 rows.
- **1280×800:** the list has 123 px for 219 px of rows, so it scrolls. Scrolled to the bottom, it stayed at 96.5 px
  across the updates.
- **Fit, at both sizes:** Mark serviced and the top zone stay inside the card. Model votes and the Doorway end inside
  the window and clip nothing.
- **Re-orders:** the mock's knock rows don't compete, so the run saw no same-length re-orders. The ordering rule is
  covered by unit tests: a small lead, a clear overtake, a row dropping out, a newcomer at the edge, and that the
  passes always end.
- **Files:**
  - card crops `5m-detectors-{1440x900,1280x800}-{dark,light}-{open,closed}.png`;
  - full window `…-page.jpg`;
  - the 30 s clip of the card, `detectors-knock-30s.webm` (1440×900 dark).

### smoke, "Ask AutoPulse answers": two causes
1. **The test was stale.** It still looked for the pre-5I assistant: a placeholder matching "why is the score low" and
   an `.ask-a` answer. The 5I drawer has a textarea named "Your question" and answers in `.agent-a .agent-text`. The
   assistant answered all along; the test couldn't find it. The step now drives the current drawer, waits for the
   streamed answer to finish (a cold model takes about 10 s) and reports whether the model or the offline answers
   replied. Use `--only <regex>` to run a single step.
2. **With Ollama running, it still answered offline.** The backend asked Ollama only for `qwen2.5:7b-instruct`. This
   laptop has only `qwen3:4b-instruct` pulled, so `/api/agent/status` said `available: false` with Ollama up.
   - **Fix:** without `AUTOPULSE_AGENT_MODEL`, the backend uses the first pulled of `MODEL_CHOICES` (qwen2.5 7b,
     qwen2.5 3b, qwen3 4b, llama3.1 8b). The start-up warm-up loads that same model. Setting the variable still pins one
     model. There is a test in `tests/test_agent_loop.py`, and `docs/5i/AGENT.md` explains it.
- **Results:**
  - **Offline** (the running backend on :8000 has the old code): pass, "Fuel detonating instead of burning smoothly…",
    1.7–3.8 s.
  - **Model** (the agent dev server with the fallback, no variable set): it picked `qwen3:4b-instruct` and passed with
    "Knock means the engine fuel is exploding too early…". It used two tool calls and took 9.6–10.4 s from cold.
  - **The full smoke** on the running stack: 16/16.
- **To get model answers in `./run.command`, restart it.** The backend process that is running started before this
  change.

### glass-check, the light-theme "dark flash": the Doorway's chart, one frame at 200 px
- **What flashed:** the Doorway, switching from Signature lab to the Cockpit, about 0.1 s into its morph.
- **Why:** the Cockpit's `LineChart` mounts in place of the lab's chart. `useWidth` measured only through a
  ResizeObserver in a plain effect, so the first frame painted at the chart's 200 px fallback inside a 602 px card. On
  the light card that squeezed trace and knock band were the "dark" box (48×88 px at 1304,712). A per-frame probe showed
  the svg width going 602 → **200** → 602.
- **Fix:** `useWidth` and `useSize` measure the content box once in a layout effect, before the first paint, then follow
  the observer. This fixes every chart's first frame, not only the Doorway's. The probe now reads 602 → 602.
- **Result:** glass-check passes in both themes, with 0 flashes in scroll, tabs and idle. With `--out`, it now saves
  the frames before and after each flash, and `--themes` limits the run to one theme.

### Also seen, present on the build before this change too (not fixed here)
- **layout-check:** the Diagnosis "evidence" line over the car is under 4.5:1 at 1280×800 (both themes) and 1440×900
  light, on both builds. This change measured 4.46 / 3.19 / 3.77; the build before it measured 3.50 / 3.09 / 3.57.
- **notify-check, "hover expands it":** fails on both builds. It passed in the previous session.

## release-final: the Detectors card, take two (Why? as a pop-out); notify-check and layout-check fixed
This replaces the scrolling list of the section above. At 1280×800 it showed about one row, and names truncated.

### The card
- **Fixed and compact:** the header, the two meters, one summary line, Why?, then the sentence and Mark serviced
  pinned at the bottom.
- **The summary line** (room for 2 lines, so the learning note never moves Why?):
  - "Furthest from normal: **Overall vibration** · much higher" from the first row of the calm order (the name and its
    word never split across lines);
  - "All signals normal" when no signal is off;
  - the learning note while learning.
- **Removed:** the scroll area, the in-card list, the edge fades, the closed-state hint, and the remembered
  `ap-lab-why-open` flag. The pop-out opens only when asked for. The "Why · where · what next" card's Why row now
  opens it through `openWhy()`.
- **The sentence** is "Knock confirmed. A few signals are well above normal." ("well below" when only "much lower"
  rows exist).
  - Its hover (`detectorDetail`) carries the rest: "Overall the sound is still inside this car's normal range
    (deviation 1.7, under its 3.5 line). Why? shows the signals that are furthest from normal."
  - It is focusable only when it has that hover, and it stays the same element, so the live region is never replaced.
  - The 3 s hold is unchanged.

### The pop-out (`pages/lab/charts/WhyPop.jsx`)
- **Placement:** portaled to `<body>`, fixed, 380 px wide. Its right edge sits 12 px left of the card and its top is
  level with Why?, so it clears the Diagnosis headline at 1280×800. It follows the card on scroll and resize.
- **Content:** the title "Furthest from normal" and every row at full width (name, word, track). There is no
  truncation and no scrolling: 5 rows are 254 px.
- **Motion:** it reuses `useWhyRows` (the stableRows order) and `useRowMoves` (the FLIP slide). Entry and exit are the
  notification card's own `enterFrames` / `exitFrames` / `bodyIn`, from the Why? button and back into it (450 ms, no
  bounce). Under reduced motion it is a 120 ms fade.
- **Behaviour:** `role="dialog"`, `aria-expanded` and `aria-controls` on Why?. Focus moves into the sheet and back to
  Why?. It closes on Esc, a click outside, focus leaving, or Why? again.
- **Surface:**
  - Frosted, no refraction, no backdrop-filter: the floating-surfaces rule, with `--g-tint-sheet` at 97 % in dark and
    98 % in light.
  - The cap of two refracting surfaces is untouched, and the sheet is not in the stage's frost rects.
  - At 86–94 % the wireframe, the chips and the headline read through the rows, so the sheet is denser.
- **Short names.** All 22 signals now have names of 18 characters or fewer, e.g. Knock-band ringing, Engine pitch,
  Hiss, High hiss, Uneven firing. A test checks the limit, and the full descriptions stay in the hover.
  `backend/agent/data/glossary.json` was re-exported for the assistant.

### `detectors-check`: 30 s with the knock and the pop-out open, at both sizes and both themes
- **Setup:** about 2,080 frames per run, covering the opening, 30 s open and closing three ways.
- **Movement:** the card, Model votes, the Doorway, the bottom row and the first card below moved **0.00 px**.
- **Height:** the card was 624 px (1440×900) or 544 px (1280×800) in every state: learning, healthy, the knock, the
  pop-out open and the pop-out closed.
- **The pop-out:** 380×254, no truncated text, no scroll, inside the window, clear of the card. Focus went in and
  came back on Esc, and a click outside and Why? again both closed it.
- **Not exercised live:** the mock's rows never compete (0 order changes while open), so the calm order is covered by
  the unit tests.
- **Files:** `5m-detectors-{1440x900,1280x800}-{dark,light}-{healthy,knock,pop}.png`, `…-page.jpg`, and the clip
  `detectors-knock-30s.webm`.

### notify-check, "hover expands it": the test counted only `.btn`
- **What failed:** the card expands on hover as it should. But at quality High, which is the level on mains power,
  Acknowledge is the refracting library button (`lg-button … g-btn`), with no `.btn` class. The step counted
  `.nt-card .btn`, so it saw 1 button instead of 2.
- **Why it passed before:** the laptop was on battery (quality Balanced), where Acknowledge is a plain `.btn`.
  `?quality=balanced` shows both kinds of button.
- **Fix:** the test counts `:is(.btn, .g-btn)`.
- **One unexplained timeout:** in the final run, the light-theme step "shows its Acknowledge / Guidance again once the
  card has folded" timed out once while waiting for the card to fold.
  - It did not reproduce. Two full re-runs passed, and the fold step alone folded at 5.0–5.2 s in 16 out of 16 runs
    (both themes), well inside its 12 s wait.

### layout-check: the Diagnosis sub-line over the car
- **What failed:** "2 of 2 models · confirmed 8 s ago" was 3.1–4.5:1 at 1280×800 (both themes) and 1440×900 light,
  on the old build too.
- **Light:** the line used `--text-dim` over the peach garage light. It now uses `--text-2`.
- **Dark:** the bright yellow engine-bay lines and the white wheel wireframe sit behind the line's left half, near the
  edge of the headline glow, where the glow had faded to about 40 %. The fix:
  - the dark glow is .86 / .64 (was .72 / .45);
  - its plateau reaches further (stops 55 % / 88 %, was 45 % / 75 %).
  - It is still a plain gradient: no blur and no filter (5B C2c).
- **Now:** the sub-line is 6.5–8.4:1 and the headline 5.1–9.5:1, in two runs.

### Also
- **The run options:**
  - smoke, glass-check and notify-check take `--size 1280x800`;
  - smoke and notify-check also take `--theme`.
  - **layout-check's first argument is its output folder.** Passing `--base` first made a folder called `--base`,
    which f1d8a02 committed by mistake. It is removed here.

### The final run (AC power, quality High)
| Check | 1440×900 dark | 1440×900 light | 1280×800 dark | 1280×800 light |
|---|---|---|---|---|
| `npm test` (260) · build · agent pytest (70) | pass | | | |
| smoke (16 steps) | pass | pass | pass | pass |
| notify-check | pass | pass (failed once in the suite: the timeout above; passed alone 3 of 3) | pass | pass |
| glass-check | pass | pass | pass | pass |
| layout-check | pass | pass | pass | pass |
| detectors-check | pass | pass | pass | pass |

In the suite, glass-check at 1440×900 failed once. That pass is not valid: my notify-check re-runs overlapped it, and
its light tab pass took 714 s instead of 21 s. Run again alone, it passed with 0 flashes in every pass.
