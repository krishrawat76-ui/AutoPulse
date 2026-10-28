# Spec 5E: the landing loader, "AutoPulse" written as a signature

Spec `docs/intro-ref/TORQUETWIN_V5E_LANDING_LOADER.md`; reference `docs/intro-ref/xx_loader_signature_pen.png`.

**Files here**
- `strip.png`: the writing at 0.3, 0.6, 0.9, 1.2, 1.5 and 1.9 s (1440 × 900 crops of the signature).
- `guide-debug.png`: the `?loaderdebug=1` view. The pen's guide (red) over the real letters; the loader holds.
- `loader.webm`: a recording of the real load at 1440 × 900 (the page waits for the app, so the finished signature
  holds for a while).
- `frame-*.png`: the full-page frames behind the strip. `phone-0_9.png`, `phone-1_9.png`: 390 × 844.
- `end-state-letters-{masked,full}.png`, `end-state-flourish-{masked,full}.png`: the two images the pixel diff compares.
- `reduced-motion.png`.

**How it works**
- `scripts/loader/glyphs.mjs`: lays out `AutoPulse` in Mrs Saint Delafield (opentype.js) → `scripts/loader/glyphs.json`.
- `scripts/loader/guide.mjs`: draws the letters 2000 px wide, thins them (Zhang–Suen) to a centreline, walks it the way a
  hand would (keeps its heading through junctions, lifts at dead ends, restarts at the leftmost loose end, joins strokes
  that end within 60 px of the next, then turns right-to-left strokes round), holds back the A's crossbar and the t's
  cross, fits Béziers, and finds the smallest pen width that covers every letter pixel. It writes
  `src/landing/signature.js`, including the underline flourish.
- `scripts/loader/inline.mjs`: writes the signature as inline SVG into `index.html` (between the `sig:start` and
  `sig:end` markers), so it paints before any bundle loads. The pen itself is the inline script in `index.html`: one clock
  and a pure `render(t)` that only sets `stroke-dashoffset`, `opacity` and `transform`.
- To change the font: edit `FONT_NAME` / `FONT_FILE` in `glyphs.mjs`, then run
  `node scripts/loader/glyphs.mjs && node scripts/loader/guide.mjs --debug && node scripts/loader/inline.mjs`, and look at
  `docs/loader/_guide-debug.png` and the `?loaderdebug=1` view before trusting the order.

**Timeline as built** (`T` in the inline script)
| t (s) | |
|---|---|
| 0.10 | the pen appears at the start of the A |
| 0.10–1.18 | the writing: 11 pen-downs, time ∝ length × 0.8 (straights) or × 1.3 (tight turns); lifts 25–75 ms, scaled so they never take more than 28 % of the writing |
| 1.24–1.31, 1.33–1.40 | the A's crossbar, the t's cross |
| 1.42–1.55 | the underline flourish, left to right, tapering out; the pen fades 120 ms after |
| 1.45–1.91 | `CALIBRATING SIGNATURES`, letter by letter (18 ms stagger, 80 ms each, 2 px rise) |
| 1.95 | `window.__ttSig.done`: the Preloader may leave once the counter is at 100 |

**The marker** (added after the first pass, from Krish's screen recording of the reference): a streak in the landing accent
`#FF5A1F` (the progress bar's colour; first teal, as in the video, then switched to match the site) that rides
the pen: three unmasked strokes along each pen path (glow 76, body 34, pale core 11 view-box units; windows 1400 / 1000 / 480
units behind the tip), on top of the white hot ink. It slides off the end of each stroke and runs along the underline too.
It is only visible while the pen is writing, so the end-state pixel diff is untouched. Colour: `--tt-marker`,
`--tt-marker-core` and `--tt-marker-rgb` (the pen's glow) on `.tt-pre` in `index.html`; widths in the `.tt-mk--*` rules; lengths in `MK_WIN` in the inline script.

**Slim ink** (also from the reference video): the letters are no longer drawn at the font's full weight. The reveal mask is
20 units wide (`INK_W` in the inline script) instead of the 90 that covers the whole letter, so each letter is clipped to a
band round its own centreline: hairlines stay, heavy downstrokes become an even line. The end-state check for the letters is
now "the ink lies inside the letters and keeps a real share of them" (67 %); the flourish check is unchanged.

**Where it differs from the spec text**
- **No runtime font for the signature.** The letters are filled outlines inside `index.html`, so there is nothing to
  preload or to fail. The "font failed to load" fallback is therefore "the signature can't run" (checked: the typeset
  wordmark shows and the loader still leaves). Geist 500 is the only font the loader adds (the caption); it is self-hosted
  and preloaded with `font-display: block`.
- **The loader can't leave before ~1.95 s** (the old floor was 1.1 s), so the signature is never cut off. Everything else
  that decides when it leaves is unchanged. On this laptop the app is the bottleneck anyway (3–5 s on the dev server).
- **Timing:** the writing ends at 1.18 s, not 1.25 s, to leave room for the pen lifts before the crossbars. Nothing else
  moves.
- The lifts between pen-downs are about 25–75 ms (the spec says 60–80 ms for a lift; short hops between joined letters
  are shorter, and 11 of them at 70 ms would be 0.8 s of the 1.15 s).
- The mask is 10 px (at 2000 px wide) wider than the smallest pen that covers every letter pixel. At the very start of a
  pen-down the round cap shows a small blob of the letter under the pen, which is what a pen's first touch looks like.

**Checks:** `node e2e/loader.mjs --frames --checks` (dev server on :5173).
- End state at 1440 × 900, DPR 2: the masked letters equal the unmasked letters. 0 pixels differ by more than 12 %;
  3 pixels differ by up to 30 / 255 where a mask edge meets a letter edge (antialiasing). The flourish: 0 differ.
- Real load: the loader left 3.4 s after the pen started (≥ 1.95 s), the counter reached 100, `is-loading` was lifted,
  no console errors.
- 390 × 844: the signature is 312 px wide (80 %), the caption fits (147–351 px).
- Reduced motion: signature and caption fully shown, no pen, the loader still leaves.
- Fallback (the signature's data removed): the typeset wordmark shows and the loader leaves.
- Slow load (the app's entry arrives 3.5 s late): the finished signature and caption hold, nothing loops.
- `/dashboard?intro=ignition` never contains the loader (it is only in `index.html`).
- `npm test` 99 / 99 (5 new, `tests/landingSignature.test.js`), `npm run typecheck`, `npm run build`.
