# Spec 5G handoff: five Signature lab charts

Branch **`spec-5g-charts`**, cut from `spec-5c` at `d66903c`. Frontend only (the backend is untouched). Pushed to
`spec-5g-charts` only; `spec-5c` has never been pushed to for this work. The spec is in this folder:
[`TORQUETWIN_V5G_SIGNATURE_LAB_CHARTS.md`](TORQUETWIN_V5G_SIGNATURE_LAB_CHARTS.md). The data report and the signal list are in
[`../V5G_NOTES.md`](../V5G_NOTES.md). The screenshot scripts are in
[`../../frontend/scripts/lab-shots/`](../../frontend/scripts/lab-shots/README.md) (with a README and a saved browser state).

## 1. Status

| Step | Status | Commit |
|---|---|---|
| 1. Data report, store accumulators, per-car persistence | **Done** | `19c4f14` |
| 2. Chart 1 (normal band on the Spectrum card) and Chart 2 ("Why?" in Detectors), plus the glossary entries for all five charts | **Done** | `30b46e9` |
| 2 (feedback). Band, axes, title answer, "Why?" tidy-up, deviation pill | **Done** | `69ced11` |
| 3. Chart 3, the Speed map tab | **Done** (look pass pending, see section 5) | `3266ad2` |
| 4. Chart 4 (learned-coverage grid replacing the throttle scatter in `pages/lab/OpMap.jsx`) and Chart 5 (stacked model-share lane in `pages/lab/Timeline.jsx`) | **Next**, after the Speed map look pass | not started |
| 5. Jargon/word tests scoped to the new chart files, word-count trim, docs and test log | **Next** | not started |

What step 4 can already rely on: `labStore` collects the coverage counts (`cover`, `charts/coverage.js`) and the per-second model
shares (`series`, `charts/stack.js`, with gap handling), both remembered per car, and `tests/charts.test.js` covers the helpers. What
step 5 can already rely on: glossary entries for every shown signal and chart term exist in `src/copy/glossary.js`, and the Details
sections in `src/copy/details.js` list them. Still to write for step 5: the scan test over the new chart files, the trim, the word-count
table in `V5G_NOTES.md`, and the test-log entry.

Test status at `3266ad2`: 94 Node tests, `npm run typecheck`, `npm run build` and `e2e/layout-check.mjs --qs '&nostage'` all pass; no
console errors in any capture.

## 2. Decisions

**Plain words**
- Titles: "Is this sound normal for this speed?" (the Spectrum card; the word "Spectrum" lives in its hover), "What's furthest from
  normal right now" (the "Why?" panel, replacing "What made it raise the alarm"), the tab "Speed map" (its hover says Campbell diagram), "Where it
  knows this car's normal" (Chart 4) and "What the models think" (Chart 5's lane).
- Chart 2 is **measured in the browser** from the spectrum, the engine orders and the crank speed (22 signals,
  `pages/lab/charts/features.js`) and compared with a normal learned here. It is not the alarm's own score, which the backend does not
  send, and the title and caption say so. Signals that need the raw 24 kHz vibration (kurtosis, crest factor, RMS and others) are left out;
  the full list is in `V5G_NOTES.md`.

**Chart 2 ("Why?")**
- `LIST_MIN_Z = 2`: a signal is listed only when it is at least 2 spreads from normal **on two consecutive seconds**. Reason: with 22 signals
  about a third sit beyond 1 spread by chance (about 7 rows a second on a healthy engine). Measured: 2 spreads alone lists a row in 46% of
  healthy seconds; two in a row, about 4%. The words keep the spec's cut-offs (1 and 2.5 spreads). One constant, in `charts/stats.js`.
- It shows **3 rows plus a "2 more" button** (up to 5, then "Fewer") so "Model votes" stays on screen at 1440×900. Closed by default, remembered
  per viewer in `localStorage`. The caption under the rows was removed (it repeated the title). Its content is unmounted while closed, so a closed
  panel holds no words.
- **Direction words:** "a bit higher / a bit lower" from 1 to 2.5 spreads, "much higher / much lower" beyond. Nothing is listed inside normal.
  With nothing unusual: "Every signal is within this car's normal."

**Chart 1 (Spectrum card)**
- The band is the learned normal ± **1.5 spreads** (spread floor 1 dB), at about twice the earlier fill, with a thinner live line drawn on top.
  Four level ticks; "kHz" and "dB" sit clear of the tick numbers.
- **Title answer** beside the question: "Normal", or "Above normal at 6–7 kHz" in the status colour. A stretch counts (for the answer and the
  colouring) only when it is **at least 8 bins wide and, on average, 1.5 dB past the band's edge**. Measured on live frames against a learned
  normal: healthy stretches were at most 6 bins and 0.5 dB, knock 40-64 bins and 4-5 dB. The learning sentence is always shown at any card size;
  the how-to-read caption only when the card is tall enough.
- The lab's Spectrum card is the shared `Doorway.jsx`; every change there is gated on `lab`, so Cockpit looks exactly as before.

**Top bar:** the **deviation pill is hidden on the Signature lab only** (the Detectors card already shows it). Cockpit and the other tabs are unchanged.

**Speed map (Chart 3)**
- Frequency is a **log axis** (20 Hz to 10 kHz, ticks 0.1 / 0.3 / 1 / 3 / 10 kHz) so the engine-speed lines and the 5.5-8 kHz knock band both
  stay readable.
- The **rpm axis auto-ranges**: from about 500 rpm to the highest visited speed + 500, at least 3,000 and at most 7,000, and it is
  remembered per car with the rest of the Speed map data.
- The **"Drive through more speeds to fill this in." note** shows until at least two speeds are seen and **80% of the speeds the car actually
  uses** are filled. "Actually uses" means the rows from its lowest to its highest visited speed (a car cannot idle below about 700 rpm, so
  500-700 is not asked of it); a row counts at 3 s.
- Outlines mark stretches that are above this car's learned normal **and** follow no engine-speed line (orders 0.5 to 4×, ±47 Hz), merged across
  neighbouring speeds. The hover judges a cell against the **same pitch at the car's other speeds**, so knock reads "strong (above normal)".
- Seven tabs fit at 1280 wide in the glass control and in the non-Chromium fallback. `Plot` (and so Overview) is untouched; Ask AutoPulse can open the tab.

**Glass is in the Signature lab only.** `GButton`, `GlassTabs` and glass cards are used only inside the lab tab; anything in a shared
component stays gated on `lab`. The new "Why?" and "N more" buttons are `GButton`s; the Speed map's tab is in `GlassTabs`.

**Persistence (per car).** Everything the browser learns is remembered in `localStorage` (`pages/lab/labPersist.js`): the learned normals
(spectrum, envelope, orders, cycle, and the measured signals), the Speed map rows, the coverage counts and the per-second model shares.
One entry per car, versioned (a different version is dropped, never half-read), the four most recent cars kept, every access in try/catch,
numbers saved to 7 significant digits (fixed decimals once rounded tiny variances to zero; there is a regression test). Cleared on a car
change (that car's own is loaded) and on Mark serviced (the learned parts; the per-second shares are history and stay). The per-second series
restarts when the vehicle's clock goes backwards (a vehicle restart).

**Don't touch.** `carModel.js`, `Overview.jsx` and `StageCanvas.jsx` (20 unpushed commits on the user's laptop edit them). Never push to
`spec-5c`. `Plot`'s export signature in `Signatures.jsx` stays as it is (Overview imports it). `?nostage` was added in `lib/debugFlags.js` and
`stage/stage.jsx` (not the forbidden files).

## 3. Operating rules

- **Every script runs under a hard timeout** (`timeout 120 node ...`) and every Playwright wait is at most 30 s. If anything times out,
  report it; do not retry blindly. (A 37-minute re-shoot once came from 90 s timeouts chaining while the 3-D car starved the page.)
- **This container has no GPU**, so the 3-D car renders in software and starves every page action. Always shoot with **`?nostage`** (no
  stage mounted). `e2e/copy-audit.mjs` and `e2e/layout-check.mjs` take `--qs '&nostage'` for the same reason. With it, pages load in about
  1.3 s and the car's normal is learned in about 20 s.
- **One full screenshot set per step** (both themes, 1440×900 and 1280×800, healthy, knock, and learning or empty). Small fixes get a
  **single-card, one-theme, one-state** re-shoot.
- **Open and check every screenshot yourself before sending it**, and flag anything wrong in the message. Only send ones you have checked.
- The test servers stop between turns. Restart them (vehicle, API, Vite; commands in the README), start the engine
  (`POST :8200/api/control {"ignition":true,"mode":"idle"}`), and wait for the coolant to pass 62 °C so the warm context applies.
- Commit per step; push to `spec-5g-charts` only; pause after each step with screenshots.
- The screenshot scripts and a saved browser state are in `frontend/scripts/lab-shots/` (see its README).

## 4. Open items

- **Word count:** the Live engine page is **279 words healthy against the 274 baseline** (294 with knock and puncture injected before 5G). It must not
  rise. Trim existing copy in step 5, for example the "Nothing stands out: ..." row in `WhyWhere.jsx` to a short form with the full sentence in its hover.
  Steps 4 and 5 add and remove words too (the new legend and caption, the lane label, the old scatter text), so re-measure then:
  `node e2e/copy-audit.mjs --qs '&nostage'`, healthy and with knock plus puncture injected.
- **Merge conflict to expect in `StageCanvas.jsx`.** The lamp commits already pushed to `spec-5c` (before this branch) touched `StageCanvas.jsx` (`writeBackdrop`),
  `components/Backdrop.jsx` and `v4.css`, and the user's laptop edits `StageCanvas.jsx` too. Resolve by keeping both sides: the laptop's changes plus the
  lamp group (`--page-scroll`, the `.bd-lamp` wrapper).
- **60 fps has not been measured**: there is no GPU here. The charts update through refs or a canvas and nothing re-renders a whole chart per frame, but the
  user must confirm 60 fps on the laptop with every chart live.
- At 1280×800 with the knock banner showing, the Spectrum and Model votes cards sit partly below the fold (the page scrolls; this is the lab's existing
  minimum height plus the banner).

## 5. Next actions, in order

1. **The Speed map look pass** (the user's list; **not started**): a neutral glow ramp; smoothing between speeds; a ridge glow along the strong
   pitches; quiet hatched fill for speeds never visited; a frequency axis from about 50 Hz (so the engine-speed lines read better); clearer
   engine-speed lines; a soft rpm marker; and an updated legend. Keep every behaviour above (auto-ranging rpm, the 80% note, the outlines, the hover,
   the keyboard), re-run the Speed map unit tests, and shoot the Speed map set once at the end (`mapfull.mjs`).
2. **Step 4**: Chart 4 (replace the scatter in `OpMap.jsx` with the learned-coverage grid: rpm 500 bins × throttle 10 % bins, ring and 15 s trail for
   now, fault dots, one-line legend, caption "Alarms are only advisory where it's still learning.", hover "2,000–2,500 rpm · 30–40 % throttle · learned 6 of
   10 s · 2 fault seconds") and Chart 5 (a third Timeline lane with the stacked fused shares, the 0.50 alarm line, the confirmed class in the status colour,
   gaps not interpolated, hover with the top three). Pause with screenshots.
3. **Step 5**: the scan test over the new chart files only (no snake_case id, no banned bare word; the existing "Orders" tab name stays), the word-count
   trim back to 274 or under, the word-count table in `V5G_NOTES.md`, and the test-log entry.
