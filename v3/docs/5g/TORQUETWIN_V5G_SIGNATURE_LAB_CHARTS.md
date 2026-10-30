# Spec 5G: Five new Signature lab charts (plain words, no clutter)

Frontend only; never push; commit locally per step; pause after each step with screenshots. Read
`TORQUETWIN_V4_00_MASTER.md` (backend contract, read-only lists) and **Spec 5B** first. 5B's rules apply to every
chart here:
- the glossary and `<Term>` hover cards (Part B)
- one fact in one place, one sentence at most per card (Part C)
- the chart hover: crosshair, tooltip, keyboard (Part D)

**Goal:** five charts that make the detection **explainable** and **credible to engine engineers**, without making
the page busier. **Three of the five replace or extend something already on the page.** The main Live engine view
gets no new cards.

---

## 0. Rules for every chart

**Words**
- **The title is a plain question or statement** a non-engineer understands: "Is this sound normal for this speed?",
  not "Spectral deviation vs baseline".
- **One caption, ≤ 90 characters**, saying how to read it ("Shaded: this car's normal. Line: now."). Anything longer
  goes in a `<Term>` hover or the details drawer.
- **No unexplained jargon on screen.** Never show these words bare: z-score, RMS, kurtosis, FFT, PSD, fBm,
  ensemble, logits, softmax, order (in the engine sense), baseline. Use the plain names in §6, with the technical
  word only inside the hover card.
- Numbers in Geist Mono (`.num`); everything else Geist. Use 5B C2c's four text styles only.

**Look**
- Colours from tokens:
  - warm ink for neutral data
  - the **health colour** (white / amber / red from `colors.js`) only for the active fault and for things above the
    alarm line
  - one muted second tone where a chart needs a comparison
  - **no rainbow colour scales**: heatmaps use a single-hue ramp from the background to warm ink
- Faint grid, axis labels in the secondary style, at most 4–5 ticks per axis, units on the axis title only.
- **Both themes** (the dashboard has light/dark): every colour comes from tokens. Check both.
- Fits at 1280 × 800 and 1440 × 900. Charts resize with their card; nothing overflows.

**Behaviour**
- Live updates at the data rate (1 Hz) with 200 ms eased transitions. Nothing jumps or flickers.
- Hover and keyboard as in 5B Part D: crosshair, solid tooltip with value, unit and time; ← → to step; Esc to close.
- `prefers-reduced-motion`: no transitions, values update in place.
- **Honest empty states.** When data is missing or still being learned, say so in one plain sentence (e.g. "Learning
  this car's normal at this speed: 4 of 10 s."). **Never fill in invented or smoothed-over data.** The
  `Illustrative data` pill rules from the master spec apply.

**Performance**
- Heatmaps (charts 3 and 4) draw on a `<canvas>`. Small charts can be SVG.
- No React re-render of a whole chart per frame: update through refs, as 5B Part D says.
- The page holds 60 fps.

## 1. First: check where the data comes from (report before building)
For each chart, find the data in what the frontend already receives (the WebSocket `/api/ws/live` payload, the
existing REST calls, the clip data), and list the field names:
- the learned normal per rpm band: average and spread per frequency bin, and how many healthy seconds are learned
- the deviation's top features: ids, current values, normal mean and spread, contribution
- the per-second spectrum with its rpm (for the history the Spectrogram and Orders tabs use)
- the per-second class probabilities from each model and fused
- throttle and rpm per second, and the learned-seconds counts per operating range

**If a field isn't sent to the frontend, don't change the backend** (master rule):
- compute it on the frontend from data that is sent, if that's honest; for example, accumulate the spectrum history
  per rpm bin from the live stream
- otherwise build the chart's honest empty state and list what's missing in the report

## 2. Chart 1: "Is this sound normal for this speed?" (replaces the Spectrum card's plot)
- **Where:** in the existing Spectrum card on Live engine. Same card, same size, a better plot. The card title
  becomes this question; the term `Spectrum` lives in its hover.
- **Draws:**
  - a **shaded band:** this car's learned normal at the current rpm band, average ± spread per frequency (ink at
    ≈ 12 % fill, a thin line for the average)
  - a **line:** the spectrum this second
  - **where the line rises above the band,** that stretch is drawn in the health colour with a soft fill between line
    and band, so "what left normal" is visible at a glance
  - the **knock band** keeps its shaded column and label
- **Caption:** "Shaded: this car's normal at this speed. Line: now."
- **Hover:** "7.2 kHz · now 18 dB above normal" (or "within normal").
- **Still learning:** draw the line only, with "Learning this car's normal at this speed: 4 of 10 s." in place of the
  band.
- **Axes:** frequency (kHz) along the bottom, level (dB) up the side, 4 ticks each.

## 3. Chart 2: "What made it raise the alarm" (inside the Detectors card)
- **Where:** a "Why?" disclosure inside the existing **Detectors** card, under the Deviation bar (closed by default,
  remembered per viewer). Also reachable from the Diagnosis card's "why" row. No new card.
- **Draws:** up to **5 rows**, one per feature that pushed the deviation up, sorted by contribution. Each row:
  - the **plain feature name** (§6), with the technical name in its hover card
  - a horizontal track with the **normal range** shaded (mean ± spread)
  - a **dot for now**, in warm ink inside the range, in the health colour outside it
  - a **plain word** at the right: `normal` · `unusual` · `far off` (from the distance to normal: < 1 · 1–2.5 ·
    > 2.5 spreads). No raw scores on screen; the number lives in the tooltip.
- **Caption:** "The signals furthest from this car's normal right now."
- **Hover on a row:** "Ringing in the knock band · 3.1× further from normal than usual · rising for 40 s".
- **When nothing is unusual:** "Every signal is within this car's normal." (no empty bars).

## 4. Chart 3: "How the engine's sound changes with speed" (new tab in Engine signature)
The Campbell diagram, in plain words.
- **Where:** a new tab **"Speed map"** in the Engine signature tabs (Waveform, Spectrum, Spectrogram, Orders, Crank,
  **Speed map**). Its hover card says it's known as a Campbell diagram.
- **Draws:** a heatmap with **engine speed (rpm) along the bottom** and **frequency (kHz) up the side**. Each cell's
  brightness is the sound energy at that speed and pitch, a single-hue ramp from the background to warm ink. Over it:
  - **thin dashed diagonal lines** for 1×, 2× and 4× engine speed, labelled `1×`, `2×`, `4×` at their ends, with
    the hover card "Sounds that rise and fall with engine speed, like firing and rotation."
  - the **knock band** as a faint horizontal stripe, labelled
  - the **current rpm** as a thin vertical marker
  - energy **above normal, off the diagonal lines** (e.g. knock) outlined in the health colour, so the fault stands out
    as "not following engine speed"
- **Caption:** "Lines follow engine speed. Bright patches off the lines are something else, like knock."
- **Fills as you drive:** speeds not yet visited stay empty. A plain note shows until enough is covered: "Drive
  through more speeds to fill this in." Bins: 100 rpm × the spectrum's own frequency bins, each the running average
  for this session.
- **Hover:** "2,400 rpm · 7.2 kHz · strong (above normal)".

## 5. Chart 4: "Where it knows this car's normal" (replaces the throttle × rpm scatter)
- **Where:** in place of the existing scatter (same card). The scatter's job, showing the operating point and fault
  seconds, carries over.
- **Draws:** a grid with **engine speed (rpm) along the bottom** (500 rpm bins) and **throttle (%) up the side** (10 %
  bins).
  - Each cell is shaded by **how much healthy driving has been learned there**, from empty (0 s) to full (the
    10 s target). Cells that reached the target are solid with a small tick.
  - **Now:** a ring on the current cell, with a short fading trail of the last 15 s.
  - **Seconds with a confirmed fault:** small dots in the health colour, in their cells.
- **Legend (inline, one line):** `Empty: not seen · Light: still learning · Solid: learned`.
- **Caption:** "Alarms are only advisory where it's still learning."
- **Hover:** "2,000–2,500 rpm · 30–40 % throttle · learned 6 of 10 s · 2 fault seconds".

## 6. Chart 5: "What the models think, second by second" (a new lane in the Timeline)
- **Where:** a third lane in the existing **Timeline**, under Deviation and Classifier. It shares their time axis,
  scrubbing and hover.
- **Draws:** a **stacked area, 0–100 %**, of the fused probabilities per second:
  - **Healthy** in ink at ≈ 15 %
  - each fault class in **one of three muted tones**
  - **the class currently confirmed as a fault** in the health colour
  - the **0.50 alarm line** across the non-healthy share
- **Lane label:** `What the models think` (the hover explains "the share each model gives each possibility, combined").
- **Hover:** "−42 s · Knock 62 % · Healthy 30 % · Misfire 8 %" (the top three only).
- **Missing seconds** stay as gaps. Don't interpolate.

## 7. Plain names (add to `src/copy/glossary.js`, extend the jargon test)
Map every feature id and class name the charts can show to a plain name, plus a one-line hover with the technical
term. Write the full list from the real feature ids you find in §1. Examples of the style:

| Technical | On screen | Hover |
|---|---|---|
| band energy in the knock band | Ringing in the knock band | Sound energy between 5 and 10 kHz, where knock rings (band energy). |
| accelerometer RMS | Overall vibration | Average strength of the engine block's vibration (RMS). |
| kurtosis | Sharp spikes in vibration | How spiky the vibration is; knock makes it spikier (kurtosis). |
| spectral centroid | Pitch of the engine sound | Where the sound's energy sits, low to high (spectral centroid). |
| crank speed variation | Unevenness between firings | How much the crank speeds up and slows down between firings. |
| z-score | how far from normal | Measured in this car's usual spread at this speed (z-score). |
| ensemble probability | what the models think | The combined share the models give each possibility. |
| Campbell diagram | Speed map | Sound energy by engine speed and pitch (a Campbell diagram). |

The 5B jargon-coverage test must fail if any of the five charts shows a feature or class id without a glossary entry.

## 8. Order of work (pause after each)
1. §1 data report.
2. Chart 1 (replaces the Spectrum plot) and chart 2 (Why? in Detectors). These matter most for judges.
3. Chart 3 (Speed map tab).
4. Chart 4 (replaces the scatter) and chart 5 (Timeline lane).
5. Glossary entries and tests.

## 9. Checks
- Screenshots of each chart at 1440 × 900 and 1280 × 800, **both themes**, healthy and with a knock fault active, plus
  each empty or learning state.
- **No more words on Live engine than before.** Run the 5B word-count script: the count must not rise, because the
  new charts replace old ones. Report the number.
- The jargon test passes, and no word from §0's list appears bare on screen.
- **Honesty check:** with the learned normal, the history or the probabilities unavailable, each chart shows its plain
  empty state, not a fake one.
- Unit tests for the pure helpers: rpm and throttle binning, the running averages, the "normal / unusual / far off"
  words, the stacking.
- 60 fps with all charts live; no console errors; `npm test`, `npm run build`, `e2e/` pass.
