# Spec 5D: Make the ignition screen look like the target (look only)

**Screen:** the ignition / transition hold screen (`/dashboard#intro=ignition`, the "Give it a pulse." /
"Waiting for a pulse…" screen from Spec 5A).
**Goal:** match the target image as closely as possible. **This spec changes the look only.** Spec 5A's state
machine, timings, eyelid, roll-in, HUD and copy logic all stay. Frontend only; never push. Read
`TORQUETWIN_V4_00_MASTER.md` first.

Previous attempts didn't get close because they were built without comparing against the target. **This time the
work is a look-dev loop: render, screenshot, compare side by side, list differences, fix, repeat** (§1). Don't
call it done from code alone.

---

## 0. References (`docs/5d-reference/`, names fixed)

| File | What it is |
|---|---|
| `ref-5d-01-current.png` | What the screen looks like today (1440 × 900) |
| `ref-5d-02-target.png` | **The target.** Krish's own concept image, generated from his prompt for this project, based on a screenshot of our app |
| `ref-5d-03-target-page-only.png` | The target with the browser chrome cropped off, scaled to 1440 wide. **Compare against this one** |
| `ref-5d-04-current-vs-target.png` | Current (left) and target (right), side by side |

**If `docs/5d-reference/` doesn't exist** (Krish works over remote desktop and may not be able to add files):
1. First check whether the images Krish attached in the chat were saved anywhere you can read (attachment or temp
   paths). If they were, copy them into `docs/5d-reference/` under the names above.
2. If not, **use the images attached in the chat directly.** Keep the look-dev loop (§1) but skip the composite
   image: screenshot our render, open it, and compare it by eye against the target image in the chat. The lamp crop
   is then a 3× crop of our render only.
3. Never stop because the folder is missing.

**The target is Krish's own design concept, made for this project. Match it as closely as you can**: the car's
shape and proportions, the twin grille, the lamps, the smoke, the framing and the text.

**Ignore in the target:**
- the browser chrome and its garbled bookmark text (an image-generation artefact)
- the four-pointed sparkle beside the Start button (the image generator's mark, not part of the design)
- JPEG noise
- logos and badges: the car carries none

---

## 1. The look-dev loop (do this first, and use it after every change)
1. Add a dev-only route flag **`?lookdev=1`**:
   - freezes the scene at a fixed state (`?lookdev=1&state=cranking` and `&state=idle`)
   - fixes the smoke's random seed and pauses its motion at t = 8 s, so screenshots are repeatable
   - hides the cursor
2. A script `scripts/lookdev-compare.mjs` (Playwright):
   - screenshots the page at **1440 × 900, DPR 1** into `docs/5d/round-N.png`
   - writes `docs/5d/compare-N.png`: our render left, `ref-5d-03-target-page-only.png` right, same height
   - writes `docs/5d/lamps-N.png`: a 3× zoom crop of the left lamp, ours vs target
3. **Open both compare images and look at them.** Write `docs/5d/round-N.md`: go through the checklist in §8 and
   mark each item ✅ / ❌ with one line on what's still different.
4. Fix the worst ❌ items, then run the next round. **At least 3 rounds, at most 6.** Then stop and report.

---

## 2. The car model (the main reason it doesn't look like the target)
The target car is a **sleek sports coupé**: long low bonnet with sharp creases, a wide low grille, slim slanted
headlamps, crisp mirror and A-pillar lines. Today's model is a **rounded, generic sedan** with a bulbous bonnet,
boxy lamp housings and cartoon-like outline strokes. No shader work makes that model look like the target.

1. **Inspect and report the current model:** file, triangle count, mesh names, materials, whether the lamps are
   separate meshes, whether flat shading or outline passes are used.
2. **If Krish has put a better model at `frontend/public/models/hero-coupe.glb`, use it.** It should be a coupé
   with roughly 100k–400k triangles, PBR materials, separate meshes for the lamp housings and the glass, and a
   licence that allows use (CC-BY or similar; credit it in `docs/CREDITS.md`). Remove any badges or logos.
   Compress it with Draco or meshopt and keep it ≤ 15 MB.
3. **If no new model is there:** keep the current one, but make the most of it.
   - Remove the outline / edge-line strokes completely.
   - Use smooth shading everywhere.
   - **Replace its lamp housings with our own procedural lamp units (§3)** placed over the old ones. The lamps sell
     the shot more than anything else.
   - Say in the report that the model is the remaining limit, and show the compare image.

---

## 3. Headlamps (the most important element)
Compare with `docs/5d/lamps-N.png` every round. In the target:
- **Housing:** slim and **slanted**. The top edge slopes **down toward the grille** (an angry "eyebrow" line); the
  outer end is taller than the inner end. It's a dark, smoked-chrome interior, **not** a white or grey filled lens.
  Today's housings are wide boxes with a uniformly lit grey-white lens: remove that fill.
- **LED eyebrow:** a thin, very bright strip that runs along the housing's **top edge**, curving down slightly at
  the outer end. It's the brightest line on the car after the rings.
- **Two rings per lamp:** thick, bright, white rings (ring band ≈ 10 % of the ring's diameter), crisp on the inside
  edge, blooming softly outward. The outer ring is slightly brighter. Inside each ring: dark, with a small projector
  lens that catches a faint highlight. **No blue "pupil" dots** like today's.
- **Bloom:** only the rings and the eyebrow bloom (§4). The glow should spill a little onto the bumper below and the
  bonnet edge above, as in the target.
- **Colour:** the target shows the white (healthy) state. Every other health colour from Spec 5A uses this exact
  construction, with the rings and eyebrow tinted.

---

## 4. Body, lighting, tone mapping
**What the target does:** the car is almost black, and you read its shape only from **fine, sharp highlights** along
the bonnet creases, the roofline, the A-pillars, the mirror tops and the top of the front wings. There are no
spots of light on flat panels.

- **Remove:** the two bright sparkle dots in the middle of the bonnet and the bumper (find the light or sprite causing
  them), the outline strokes, and the bluish pool of light on the floor under the car.
- **Paint:** `MeshPhysicalMaterial`, colour ≈ `#07080a`, metalness 0.2, roughness 0.3, **clearcoat 1**,
  clearcoatRoughness 0.04.
- **Environment (the key to the edge highlights):** build a small custom environment and run it through `PMREMGenerator`:
  - a black room
  - **one large soft rectangle overhead** (intensity ≈ 1.5)
  - **two thin vertical strips** in front-left and front-right (≈ 0.6)

  `envMapIntensity` ≈ 0.8. Tune until highlights appear on the creases and edges and the flat panels stay dark.
- **Glass:** dark tint, a faint reflection of the strips.
- **Tone mapping:** ACES Filmic (or AgX), exposure ≈ 0.9.
- **Bloom:** selective. Luminance threshold ≈ 0.9 so only the lamps bloom; intensity ≈ 1.2, radius ≈ 0.6. Lamp
  emissive intensity high enough (≈ 6–10) to cross the threshold.
- **Floor:** no visible floor. If a floor exists for reflections, it's near-black and almost entirely hidden in
  smoke.

---

## 5. Smoke (replaces Spec 5A's mist values for this screen)
The target has **thick, billowing smoke** at the bottom of the frame, with visible lumps and curls, not an even
haze. The car's lower bumper sinks into it.

- **Where:** densest across the bottom ~35 % of the frame. At the left and right edges it rises higher (up to ~55 %
  of the height, slightly higher on the right). Thinner in the middle, so the car's front stays readable.
- **Colour:** grey, `#2a2a2a` to `#5a5a5a`, softly lit from above, slightly brighter right under the lamps.
  **Not blue.**
- **How:** soft **smoke sprites in the 3-D scene**, so the car sits *in* the smoke:
  - generate 3–4 smoke textures at startup on a canvas (fractal noise with a soft round falloff, 256 × 256); no
    image assets needed
  - 60–120 large sprites in three depth layers: behind the car, around the bumper, and close to the camera (largest,
    faintest)
  - normal blending, `depthWrite: false`, **soft-particle fade** (using the depth texture) so no sprite shows a hard
    line where it meets the car body
  - slow drift left → right with a gentle rotation, 20–40 s cycles, no flicker
  - sprites near a lamp's beam brighten slightly (a simple distance-to-beam term), so the lamps feel like they light
    the smoke
- If the smoke still looks cheap after the look-dev rounds, report it with the compare image rather than shipping it.

---

## 6. Framing (measure on the compare image)
- Straight front-on, camera slightly low: camera height ≈ lamp height + 0.25 m, aimed at the grille; FOV 28–32°.
- At 1440 × 900: **car width ≈ 40 % of the viewport width**, centred; **lamp line at ≈ 57 % of the height**;
  bumper bottom at ≈ 76 %, inside the smoke.
- A radial vignette darkens the corners by about 30 %.

---

## 7. Text and controls (today's text is far too dim)
In `ref-5d-01-current.png` the headline, status row and Start button are nearly invisible. In the target they read
clearly.
- **Headline** (`Give it a pulse.` / `Waiting for a pulse…`): `#F2F2F2`, Geist 600, `clamp(48px, 5.2vw, 80px)`,
  letter-spacing −0.025em. Contrast with the background ≥ 7:1.
- **Status row** (`Sedan · unit 8 · cranking`): Geist Mono 12.5 px, `#8A8A8A`, followed by the health chip (a pill
  with a coloured dot and the state text, e.g. `● Stop safely`).
- **Sub-line:** 15 px, `#9A9A9A`.
- **Start button:** a 72 px circle, 1 px ring `rgba(255,255,255,.18)`, faint inner glow, power icon and the word
  `Start`; caption `Hold to start / or hold Space` underneath in mono 11 px, `#6B6B6B`.
- **Top bar:** `AutoPulse` (`Auto` 600 white, `Pulse` 400 grey), the `0 rpm` pill, `Skip to dashboard` in
  `#CFCFCF`.
- Copy and state logic don't change; only the styling does.

---

## 8. Checklist (score this in every `round-N.md`)
1. Car shape reads as a sleek coupé, not a rounded sedan (or the model limit is reported, §2.3)
2. No outline strokes; smooth shading
3. Lamp housings slim and slanted, top edge sloping toward the grille
4. Dark lamp interior, no grey-white lens fill
5. Bright LED eyebrow along the top edge of each lamp
6. Two thick, crisp rings per lamp with soft bloom; no blue dots
7. Edge highlights on bonnet creases, roofline, A-pillars, mirrors, wings; flat panels dark
8. No sparkle dots on the bonnet or bumper; no blue floor pool
9. Thick, lumpy grey smoke across the bottom, rising at the sides; car's bumper inside it; no hard sprite edges
10. Framing within ±5 % of §6
11. Headline, status row, sub-line and Start clearly readable as in the target
12. Nothing from the ignore list copied (the generator's sparkle, browser chrome, badges)

## 9. Checks and report
- `npm test`, `npm run build`, `e2e/` pass; pytest unchanged.
- Frame rate on the ignition screen ≥ 50 fps at 1440 × 900 in Chrome on Krish's laptop (report the number).
- Spec 5A's states still work: idle → hold → crank → catch → eyelid → roll-in → HUD → dashboard. Record one full run.
- **Report:** the final `compare-N.png` and `lamps-N.png`, the checklist with ✅ / ❌, the model inspection from §2.1,
  and what is still different from the target and why.
