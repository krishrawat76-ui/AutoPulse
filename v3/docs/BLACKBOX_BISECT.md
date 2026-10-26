# Black boxes: bisect (spec 5B, Part A)

**Cause:** Safari (WebKit) mis-composites frosted glass (`backdrop-filter`) laid over the live WebGL canvas. The blur
re-samples the canvas as it redraws, and the car's bright lines just outside a panel bleed into it as grey patches
that move with the car. The extra full-size filtered layers (blurred blobs, the light cone, a DPR-2 canvas) also
strain WebKit's GPU budget. Chrome composites the same page cleanly.

**Fix (Safari only, Chrome unchanged):**
- Solid glass on everything that can sit over the car.
- No CSS `filter` layers in the backdrop.
- A smaller canvas buffer.

## Setup

- **Safari:** 27.0.1 on macOS 27, an M-series MacBook (display 1470 × 956 points).
- **Viewport:** 1440 × 780. The spec's 1440 × 900 doesn't fit this display under Safari's toolbar, and Krish's own
  recording was 1465 × 806 in full screen.
- **Page and state:** Signature lab › Live engine, knock and a front-left puncture active (the vehicle's own state at
  the time), dark theme.
- **Repro (spec A1):**
  - idle;
  - hover each 3-D pin label;
  - scroll top → bottom → top twice (wheel input, so WebKit's own scrolling path);
  - Cockpit ↔ Signature lab twice.
- **Frames:** Safari's composited window via `screencapture -l <window id>` (`e2e/safari.mjs` `capture()`), about
  5 per second, cropped to the page. These are the compositor's real pixels. WebDriver's own screenshot re-renders the
  page and does *not* show the artefacts (checked: every flag scored clean that way).
- **Measured per frame** (`e2e/blackbox-safari.mjs`), each against the page's own rects:
  - grey smudges inside glass cards (bright, detail-free 16 px patches);
  - dark patches;
  - a dark halo around the pin chips;
  - text sharpness while scrolling.
- **Kill switches:** dev-only URL flags (`src/lib/debugFlags.js`, `src/debug.css`).
- **Not possible here:**
  - 60 fps recording: screen video recording isn't permitted in this environment, so the frames are stills.
  - Layer borders and paint flashing are Chrome-only tools (CDP). Their screenshots are in the e2e output of
    `e2e/blackbox-diag.mjs`.

## Results

| Flag | Grey blob (left panel edge) | Dark patches behind pins | Soft page while scrolling |
|---|---|---|---|
| none | **yes**: a soft grey glow inside the left panel's top right, next to the car's wheel | not seen | not seen |
| `?noglass` | **no** | not seen | not seen |
| `?noblobs` | yes | not seen | not seen |
| `?nofilter` | yes | not seen | not seen |
| `?nocanvas` | **no** (nothing to sample) | not seen | not seen |
| `?always` | yes | not seen | not seen |
| `?nopins` | yes | (no pins) | not seen |
| `?nomask` | yes | not seen | not seen |
| `?noanim` | yes | not seen | not seen |

- **The grey blob** goes away only without glass or without the canvas, and forcing continuous rendering doesn't
  help. So it is the backdrop blur sampling the WebGL canvas: Krish's cause 1.
- **The dark patches behind the pin labels and the soft page while scrolling** did not appear in these captures with
  any flag. That may be the ~5 fps capture rate or the smaller viewport. They are the classic signs of Krish's causes
  2–4 (a tight layer budget, blur layers inside the scroller, glass labels over a moving canvas), so the fix removes
  all three anyway. **Krish to confirm by eye** in full-screen Safari.

**`elementsFromPoint` at the grey blob (Safari, before):**
- `h3` → `div` → `aside.lh-side.glass.tl` (backdrop-filter `blur(22px) saturate(1.4)`) → `div.lh` → … → `main.main`.
- Nothing in the stack has `filter`, `mask-image`, `will-change`, opacity below 1 or a transform.
- The canvas is underneath (`pointer-events: none`, so it isn't listed).

**At the Accelerometer pin chip:** `span.car-chip.tl` (backdrop-filter `blur(16px)`) over `div.lh-slot.car-slot`.

**After the fix**, both points have `backdrop-filter: none`.

**Composited layers (Chrome, Signature lab):** 40, of which 33 draw content. `chrome://gpu` returns no text in
headless Chrome, so it isn't quoted.

## The fix

| Krish's cause | Change |
|---|---|
| 1 Frosted glass over the live WebGL canvas | `--glass-mode` (`src/lib/engine.js`): in WebKit, every card and pill in the page, the pin chips and the doorway use **solid glass**: `rgba(22,20,18,.72)` dark / `rgba(255,253,248,.78)` cream, the same border and inner highlight, a 2 % noise. Health check's car panel stays a clear window. The rail, banner and header pills keep their blur, since the car is never behind them. `?glass=solid` / `?glass=frosted` force either mode in any browser. |
| 2 Layer and memory budget | The canvas's pixel ratio is capped at 1.5 in WebKit (2160 × 1170 instead of 2880 × 1560 at this size). In all browsers, the room's blobs are radial gradients (no `filter: blur(52px)`) moved with `transform`, and the light cone is a baked SVG image (no `filter` or `clip-path` layer). |
| 3 Backdrop-filter inside the scrolling `.main` | None left in WebKit: everything in `.main` is solid there. |
| 4 Pin labels with glass | Solid fill in WebKit, no blur and no blend. The chips are static; the pins and leader lines are moved with `transform` / path data. |

## After

| | Grey blob | Worst grey smudge | Dark-patch frames | Frame time |
|---|---|---|---|---|
| Safari, frosted (`?glass=frosted`, the old look) | yes | 66.7 | 31 | 16.9 ms avg, p95 18 |
| Safari, solid (default now) | **no** | 22.2 | 2 | 17.0 ms avg, p95 24 (one 4 s sample) |
| Chrome (frosted, unchanged), dark | n/a | n/a | 0 one-frame dark boxes | 16.9–17.0 ms avg |
| Chrome, light | n/a | n/a | 0 | 16.9 ms avg |

- Light theme in Safari: the grey blob is gone too (side-by-side frames in the e2e output).
- Chrome: `e2e/blackbox.mjs` (both themes) has 0 dark boxes and 0 soft frames while scrolling, and `v4-check` and
  `glass-check` all pass.
- The look in Chrome is unchanged: the gradient blobs and the baked cone match the old blurred ones.

## Running it again

```
safaridriver -p 4445 &                       # once Safari's Develop › Allow Remote Automation is on
node e2e/blackbox-safari.mjs --out <dir> --theme dark --flags none,glass=frosted,noglass
node e2e/blackbox.mjs --theme dark           # Chrome, as in v4-check
```
