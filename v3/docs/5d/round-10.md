# Spec 5D add-on 3, round 10 (final for this add-on)

Frames: `round-10.png`, `lamps-10-white.png`, `lamps-10-red.png`, `lamp-tints.png`, `compare-rollin-10.png`,
`rollin-10-mid1/2.png`; the opening tool's `lamp-opening-front.png` and `lamp-opening-mask.png`; the long-run strips
`smoke-longrun.png` (idle) and `smoke-longrun-eyes.png` (lamps woken).

**Lamps, route 1a** (the image projected onto the model's lens). All five §1d checks ✅ in white and red, on the frozen
frame and at the real end of the roll-in (which, since the fit moved into the model's own frame, now has the lamps
in their openings too). Round 9's fixes held: the rings are squashed less (the chrome under them cropped), and the
projector no longer blooms into a blob (gain 3.6).

**What 1a can't fix:** the coupé's opening is about 5.4 : 1 and the image's interior about 1.9 : 1, so the image is
still squashed vertically (~1.5×) and the rings read a little oval. A perfect fit needs new images drawn inside that
outline (route 1c): `lamp-opening-front.png` and `lamp-opening-mask.png` (2048 px wide, the car's right-hand lamp,
outboard on the right) are ready for Krish's image generator. New on/off images drawn on that canvas project back with
the same front projection.

**Smoke**

- **The bug:** each sprite's allowed rise (up to ~2.6 m, for the side plumes) was fixed where it spawned, at the
  frame's edges, but every sprite drifted left to right across the whole 13 m band. Over minutes, the tall plumes and
  the big near-camera sprites drifted into the middle and covered the frame. Frozen at 8 / 60 / 180 / 600 s, the top
  60 % of round 8's frame measured 12.8 / 38.6 / 29.6 / 26.5; the new smoke measures 11.6 at all four.
- **Now:** a fog platform (three flat noise layers, top at 0.24 m) plus 26 sprites, each wrapping inside its own band.
  The front-edge lumps reach at most 0.35 m, the side wisps no higher than the bumper, and the haze has an opacity of
  at most 0.03. The car's lower body no longer fades out (that left a black band under the bumper).
- **Amount** (`scripts/smoke-amount.mjs`): it adds 1.40 (cranking) and 1.02 (idle) to the frame's mean brightness,
  against round 8's 9.39 and 8.41, so 15 % and 12 % (the limit is 17.5 %).
- **Long run** (`e2e/smoke-longrun.mjs`, 3 minutes): see `V4_TEST_LOG.md`.
