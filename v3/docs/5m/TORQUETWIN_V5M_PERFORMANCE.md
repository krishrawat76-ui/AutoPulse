# Spec 5M: Heavy performance pass (smooth and cool on a MacBook in Chrome)

**Problem (Krish):** on his MacBook in Chrome, the new UI is laggy and buggy and the laptop heats up a lot.
**Goal:** smooth 60 fps in normal use, a quiet and cool laptop when idle, and the same look wherever possible. Measure
before and after; don't guess.

**Run this on the MacBook, in a local session, not in the cloud.** The cloud container has no GPU, so it can't see or
measure this problem. Work on a new branch `spec-5m-perf` cut from `release-final`; commit per step; never push to
`main`.

---

## 0. Measure first (report before changing anything)
1. **Add a dev performance overlay** (`?perf=1`) showing:
   - fps and frame time (average, 95th percentile)
   - long tasks over 50 ms per 10 s
   - the WebGL draw calls and triangles per frame (`renderer.info`)
   - how many elements currently use `backdrop-filter` or an SVG `filter`
   - JS heap size
2. **Measure in Chrome on the MacBook**, at 1440 × 900, for 30 s each, on battery and plugged in:
   - Cockpit idle (no alarm)
   - Signature lab idle
   - Signature lab with knock injected
   - the notification card animating
   - the ignition intro (the nano flip)
   - scrolling the landing page
3. **Isolate the cost** by toggling the existing kill switches one at a time: `?glass=solid`, `?noblur`, `?nostage`,
   `?noisland`, `?nonotif`, `?noblobs`. For each, record fps and Chrome Task Manager's CPU and GPU-process numbers.
4. **Record a Chrome Performance trace** for Cockpit idle (10 s, with screenshots) and summarise where the time goes:
   scripting, rendering, painting, compositing, GPU.

Report a table: scenario × flag → fps, p95 frame time, CPU %, GPU %. Name the top 3 costs, then fix them in order.

## 1. Likely causes and fixes (apply what the measurements confirm, biggest first)

### 1a. Glass over a live 3-D canvas (the most likely cause)
`backdrop-filter` and the refraction filter re-blur what's behind them **every frame**, and the 3-D car behind them
changes every frame. Many glass cards over the stage multiply the cost.
- **Refraction (the SVG displacement filter):** at most **2 surfaces at once** (e.g. the top bar and the open
  notification card). Everything else uses frosted glass without refraction.
- **Cards over the 3-D stage:** don't blur the live canvas. Use a "baked" frosted look:
  - a semi-opaque tint plus the edge highlight and grain, no `backdrop-filter`
  - **or** a blurred copy of the stage rendered once by WebGL at low resolution (e.g. ¼ size, updated at ≤ 10 fps)
    and placed behind the cards

  It must look nearly the same. Show before/after crops.
- **Blur radius:** the cost grows with the radius, so cap `--g-blur` at 16 px (12 px for small elements).
- **Pills, buttons, tooltips, chips:** no `backdrop-filter` at all; a solid tint is enough at that size.
- **Reduced transparency:** honour `prefers-reduced-transparency` by using the solid glass.

### 1b. The progressive blur under the top bar
Six stacked `backdrop-filter` layers is expensive. Replace them with **two** layers (e.g. 12 px and 3 px) plus the tint
gradient, or with the tint gradient alone if the difference isn't visible. Compare crops.

### 1c. The 3-D stage
- **Render only when needed:** r3f `frameloop="demand"`, invalidating only when:
  - the camera or turntable moves
  - live data changes (1 Hz)
  - an animation is running (intro, nano flip, island morph, highlight)

  The idle dashboard should render at ≤ 1–10 fps, not 60. **This alone should stop most of the heat.**
- **Turntable:** slow it and render it at 30 fps while idle; stop it when the user isn't looking (tab hidden, page
  scrolled away, `document.hidden`, window not focused).
- **Pixel ratio:** cap DPR at **1.5** on Retina (2.0 renders 78 % more pixels); drop to 1.0 while the camera moves
  fast.
- **Post-processing:** run bloom at half resolution, or turn it off outside the intro. Use one EffectComposer, not
  several.
- **Dashboard extras:** no shadows, no reflector floor and no depth pre-pass on the dashboard; those are intro-only.
  Check they're really disposed after the hand-off (5F §4).
- **The intro's leftovers:** after the hand-off, confirm the coupé, lamp textures, fog, nano cubes, snapshots and
  render targets are disposed and their loops are stopped. Report `renderer.info.memory` before the intro, at the
  roll-in and 5 s after the hand-off.
- **One render loop only:** find and remove any second `requestAnimationFrame` loop (charts, grain, glass and fog each
  having their own).

### 1d. Charts and React
- **Charts redraw on data change (1 Hz) or hover only, never in a per-frame loop.** Charts that are off-screen or in
  hidden tabs don't draw at all (IntersectionObserver / `document.hidden`).
- **Speed map and spectrogram:** draw them incrementally (add the new column, don't redraw everything), on canvas.
- **React:** one WebSocket message must not re-render the whole app. Split the live store so each card subscribes to
  only its fields (selectors / `useSyncExternalStore`), and memoise the heavy components. Use the React Profiler to
  confirm.
- **Persistence:** `localStorage` writes are debounced to ≥ 5 s and never run inside the render path.

### 1e. Animations and effects
- Animate only `transform` and `opacity`. **No animated `filter: blur()`, `backdrop-filter` or box-shadow** in
  steady-state animations. A short blur during an entrance (notification, island) is fine if it's ≤ 300 ms.
- **Grain:** a static tiled image, not an animated canvas or SVG noise filter.
- **Ambient motion** (lamp, gradients, the fog on the landing page): pause it when the tab is hidden or after 30 s of
  no interaction, and resume it on input.
- `will-change` only on elements while they animate, then remove it.

### 1f. Automatic quality levels (so it never cooks the laptop again)
Add `lib/quality.js` with three tiers:

| Tier | Glass | 3-D stage | Effects |
|---|---|---|---|
| **High** | Refraction on ≤ 2 surfaces, baked frost elsewhere | DPR 1.5, bloom at half resolution | All |
| **Balanced** | Baked frost only, no refraction | DPR 1.25, no bloom outside the intro | Ambient motion off |
| **Low** | Solid glass | DPR 1.0, render on demand only | Minimal motion |

- **Start** on Balanced on battery (Battery API where available) and High when plugged in.
- **Step down** when the p95 frame time stays over 20 ms for 3 s, and **step up** after 30 s of good frames.
- **Never** change level during the intro or a notification animation.
- Show the current tier in `?perf=1`. Add a manual override `?quality=high|balanced|low`, remembered per browser.

## 2. Bugs
List every visual or functional bug seen while testing, with screenshots, and fix it: things like flicker, wrong
stacking (glass over or under the wrong layer), jumps, stuck animations, or doubled elements after the merge. Report
which ones the merge caused.

## 3. Targets (on the MacBook, Chrome, 1440 × 900)
| Scenario | Target |
|---|---|
| Cockpit / Signature lab idle | ≤ 15 % CPU, GPU near idle, and **no fan or heat after 5 min** (Krish confirms) |
| Interacting (hover, tabs, charts) | 60 fps, p95 frame time ≤ 16 ms |
| Ignition intro and nano flip | ≥ 50 fps; lowest 1-second average reported |
| Notification card animation | 60 fps, no dropped frames visible |
| Long tasks | none over 50 ms in steady use |
| Memory | no growth over 10 min idle, or after 10 intro replays |

## 4. Order (commit after each, report the numbers each time)
1. Measurement report (§0): the top 3 costs.
2. Render on demand and DPR cap (§1c), which usually gives the biggest win. Re-measure.
3. Glass and progressive blur (§1a–1b), with before/after crops so the look stays. Re-measure.
4. Charts, React, animations and persistence (§1d–1e). Re-measure.
5. Quality levels (§1f) and the bug list (§2).
6. A final table against §3, plus a 30 s screen recording of the idle dashboard with `?perf=1` showing.

Keep the look: wherever a change is visible, show before/after crops, and prefer a cheaper technique that looks the same
over removing the effect.
