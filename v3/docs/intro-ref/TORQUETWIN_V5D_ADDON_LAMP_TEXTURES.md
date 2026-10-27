# Spec 5D add-on: image-based headlamps (replaces the procedural lamps)

**Why:** after the look-dev rounds, the procedural lamps are still flat, even white rings floating on black, with a
separate dotted eyebrow. The target's lamps look real because the light sits inside a 3-D chrome housing, the
brightness is uneven and the camera overexposes it. That can't be drawn convincingly from a few shapes, so **the lamp
becomes an image** (Krish generated it himself for this project) and code does only the lighting, tint and animation.
Everything else in Spec 5D stays. Frontend only; never push.

---

## 0. The lamp kit (Krish attaches these in the chat; save them to `frontend/public/intro/lamp/`)

| File | What it is |
|---|---|
| `lamp-right-off.png` | The lamp switched off, 700 × 440, RGBA (alpha = the housing's silhouette) |
| `lamp-right-on.png` | The same lamp lit, same framing, RGBA, same alpha |
| `lamp-right-glow.png` | Light only: `on − off`, RGB on black (what the lamp emits) |
| `lamp-right-mask.png` | The housing silhouette, greyscale, feathered 2 px |
| `preview-pair-off-on.png` | Reference only: both lamps (left one mirrored), off on top, on below |

- The off and on images are **registered to each other** (same position within ~1 px) and share one mask, so they
  can be crossfaded without any shift.
- It's drawn as the **viewer's right-hand lamp**: grille side on the left, tall outer end on the right, top edge
  sloping down toward the grille. **The viewer's left-hand lamp is the same image mirrored** (flip U).
- The image generator's sparkle mark sat outside the lamp and was cropped away; there's nothing to remove.
- The lamp is shown slightly from the side (three-quarter), so the rings are slightly oval. That's fine, and it reads
  as depth.

## 1. Placement
- Each lamp is one plane (or the existing per-lamp plane from `lamps.js`), textured with the kit, placed over the
  coupé's lamp area and following the body's surface angle closely enough that it doesn't float (a small
  offset + `polygonOffset` against the body).
- **Size:** each lamp ≈ **23 % of the car's width**, outer ends near the body's outer edge, as in the target.
  The two lamps' LED strips should line up into one continuous "brow" angle with the bonnet line.
- The model's own lamp meshes keep the body paint (as now), so the old boxy lens never shows.
- Keep the procedural lamps behind a dev flag `?lamps=procedural` for comparison; the default becomes the image lamps.

## 2. Shader (one material per lamp)
Uniforms: `uOff`, `uOn`, `uGlow`, `uMask`, `uLit` (0–1, the lamp level from the wake / eyelid logic), `uLid` (the
eyelid mask, Spec 5A), `uTint` (health colour), `uGlowGain`.

1. **Base (normal blending, alpha = mask):** `mix(off, on, uLit * lidMask)`. In the engine-off state the
   off image shows at the scene's light level (multiply by a small ambient term ≈ 0.25–0.35, so the dim housings
   read as in the target's idle frame, not as a bright product shot).
2. **Emission (additive, HDR):** `glow * uLit * lidMask * uGlowGain`, with `uGlowGain` ≈ 4–6, so the rings and the
   LED strip cross the bloom threshold and bloom. Nothing else on the lamp blooms.
3. **Health tint (keep the hot core white):** for luminance `y` of the glow,
   `tinted = mix(uTint * y, vec3(y), smoothstep(0.75, 1.0, y))`.
   The brightest centres stay near-white and the rings and edges take the colour, which is how coloured LEDs
   photograph. Healthy = untinted white (as in the target).
4. **Eyelid (Spec 5A):** `lidMask` comes from the existing `lid` uniform, with the lid edge **parallel to the LED
   strip in the image** (measure its angle in `lamp-right-on.png`, mirror it for the left lamp). Timings unchanged.

## 3. Light around the lamps
- Keep a small additive spill per lamp onto the body just below and above it, and onto the nearby smoke (Spec 5D §5),
  so the lamp lights its surroundings as in the target.
- Bloom as in 5D: threshold ≈ 0.9, intensity ≈ 1.2, radius ≈ 0.6. Raise the radius slightly if the rings look
  too tidy next to the target.

## 4. Also fix (seen in the last look-dev frame)
- **The car is too small at the end of the roll-in:** about 30 % of the viewport width against the target's 40 %.
  Match §6 of 5D.
- **The lamps were far too big for the car.** With the image lamps at ≈ 23 % of the car's width each, check the
  proportion in the compare image.
- **The body still barely reads.** Strengthen the overhead soft light and the two strips in the environment until the
  bonnet creases, roofline, A-pillars and mirror tops show thin highlights, as in the target. Flat panels stay dark.
- **The smoke makes the car look like it's floating** (Krish's call, and right). It sits all around the car at
  every height, with nothing under the car, so there's no ground. The smoke's *look* (lumpy grey sprites) stays;
  its *placement* changes:
  - **Make it a ground bed.** Density falls off with height: dense from the ground up to the bumper line, fading out
    by the bottom of the lamps. **Almost no smoke above the bonnet line in the middle of the frame.** The side
    plumes may still rise at the left and right edges, as in the target. Overall, about 40 % fewer sprites above
    bumper height.
  - **Put the car in it, not behind it.** The front layer crosses the lower bumper and the wheels, so the bottom
    of the car disappears *into* the smoke instead of fading out above it.
  - **Ground the car with a contact shadow:** a soft dark ellipse on the ground under the car (and darker between the
    wheels), which also darkens the smoke right beneath the body. This is what stops it floating.
  - **A faint ground hint in front:** two very soft, low-contrast pools of lamp light on the ground just ahead of the
    lamps, lighting the smoke bed from inside. Subtle: it should read as a floor, not a spotlight.
  - Check in the compare image: the car should feel parked on a smoky floor, with the horizon of the smoke at bumper
    height.

## 5. Checks
- Look-dev loop as in 5D: `lamps-N.png` (3× crop, ours vs the target) and `compare-N.png`, at least 2 more rounds.
- Lamp checklist:
  1. dark chrome housing visible around the rings, not rings floating on black
  2. uneven, photographic brightness with a blown-out white projector centre
  3. the LED strip glows along the housing's top edge
  4. no seam or halo at the plane's edge (mask feathered, no black box around the lamp)
  5. left lamp correctly mirrored (tall end outboard on both sides)
  6. the eyelid reveal runs along the LED-strip angle on both lamps
  7. health tints (warning, moderate, critical) keep a near-white core
- Screenshots of the lit lamp in every health colour into `docs/5d/lamp-tints.png`.
- `npm test`, `npm run build`, `e2e/` pass. Frame rate unchanged (≥ 50 fps).
- Report with the final compare and lamp images.
