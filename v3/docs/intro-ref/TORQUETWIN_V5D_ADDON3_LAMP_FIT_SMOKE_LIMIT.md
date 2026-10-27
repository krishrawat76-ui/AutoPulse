# Spec 5D add-on 3: fit the lamps into the car's own lamp openings, and stop the smoke filling the screen

Look only. Frontend only; never push. **The car's shape is final (Krish): don't change the model, the body or the
proportions.** This add-on replaces add-on 2 §1 steps 2–3 (moving the lamps down, adding a grille). Those are dropped.

---

## 1. The lamps don't fit the car (from Krish's screenshot, zoomed)
The lamp image sits on top of the car like a flat sticker, and the car's own lamp opening still shows around it:
- **Two outlines:** the image has its own housing frame (a slanted parallelogram), and the model's lamp opening is a
  different shape (rounder, deeper at the bottom and outer side). You see both.
- **An empty pocket:** a dark crescent of the model's opening shows **below** the lamp image, with the opening's edge
  line and a small vertical stub sticking out under it.
- **It overhangs:** the image's inner pointed tip runs past the opening onto the bonnet, across the panel crease.
- **No depth:** there's no gap, shadow or glass where the lamp meets the body, so it reads as pasted on. The image
  also shows the lamp slightly from the side while the car faces us head-on.

**Principle: the car's real lamp opening is the frame. The image only fills it.**

### 1a. Project the lamp onto the model's own lamp surface
- Find the model's lamp lens / housing meshes (the `light_front_*` nodes and the glass or housing meshes in that
  opening; list them in the report).
- Put the lamp material **on those meshes** (not on a separate plane in front of them), with **planar UVs
  projected along the car's forward axis**. Then the image is clipped exactly to the opening's shape: nothing
  overhangs onto the bonnet and no empty pocket is left.
- **Crop the image's own housing frame off:** use only the inside of the lamp (rings, LED strip, chrome interior),
  scaled and rotated so that:
  - the LED strip runs along the opening's **top edge**
  - the rings sit in the widest part of the opening
  - the interior fills the rest, including the lower outer pocket
- Allow a **non-uniform fit** (stretch a little horizontally or vertically, small shear) to match the opening's shape.
- The mirrored image goes on the other side, as now.

### 1b. Make it sit *in* the body, not on it
- **Inset:** the lamp surface sits a few millimetres inside the opening, so the body edge overlaps it.
- **Gap shadow:** darken the lamp within ≈ 2–4 px of the opening's edge (ambient occlusion along the outline).
  The edge reads as a real shut-line.
- **Glass cover:** a clear lens layer on the same opening shape, in front of the lamp. Transmission or plain
  transparency, clearcoat-like, reflecting the environment strips from add-on 2 §4. A faint highlight along its upper
  edge is what makes a lamp look like it's behind glass.
- The glow and bloom come from under the glass; the bloom may spill a little past the edge, as now.

### 1c. If the image can't be bent into the opening convincingly: make a perfect-fit lamp image
1. Add a dev tool that renders the **model's lamp opening, front-on (orthographic, along the forward axis), at 2048 px
   wide**, lamps off, with a clean outline. Write `docs/5d/lamp-opening-front.png` and
   `docs/5d/lamp-opening-mask.png`.
2. Send them to Krish. He generates new **on** and **off** lamp images inside that exact outline, with his image
   generator.
3. Project them back with the same orthographic front projection, which gives a pixel-exact fit.

Report which route you took.

### 1d. Check (3× crops of both lamps, in every round)
1. Only one outline: the car's opening; no image frame inside it.
2. No empty pocket below or beside the lamp.
3. Nothing overhangs onto the bonnet.
4. A thin dark shut-line around the lamp, with a faint glass highlight along its top edge.
5. Correct in every health colour (the red in Krish's screenshot included) and both lamps mirrored correctly.

---

## 2. The smoke fills the whole screen after a while
Krish's screenshot, taken after the page has been open a while, shows the smoke covering the entire frame. The
look-dev screenshots froze the smoke at t = 8 s, so they never caught it. **This is a bug in the smoke's motion, not
a tuning issue.** Likely causes:
- sprites drifting upward
- respawned sprites not confined to their band
- the count growing
- opacity accumulating

Find it and fix it.

**Hard limits (must hold at every moment):**
- A fixed sprite count, set once at start; sprites are **recycled**, never added.
- Each sprite stays inside its band for its whole life:
  - **ground layer:** world height ≤ ≈ 0.35 m (bumper's lower edge)
  - **side wisps:** only at the far left and right edges, no higher than the lamp line
  - **faint high haze:** opacity ≤ 0.04
- **No net upward drift.** When a sprite leaves its band or the frame, it respawns at the band's far side.
- **Total amount: half of add-on 2's level, so ≤ 17.5 % of the original smoke** (Krish: drop another 50 %).
- Nothing in front of the car above the bumper, at any time.

### 2a. Make the smoke a platform the car drives on (Krish)
The car still doesn't feel like it's on a surface. Turn the ground smoke into **a flat bed of low-lying fog**, like
a stage covered in dry-ice fog, that the car sits and drives on:
- **Shape:** a thin, flat layer with a **clear, mostly level top surface** about 15–25 cm above the floor (around
  the bottom third of the tyres), not a cloud. It runs from just behind the car toward the camera and out to the
  sides, fading out softly at its far edges and into the dark behind the car, so it forms a horizon.
- **How:** replace most sprites with **2–3 stacked horizontal planes** using an animated 3-D noise (fBm) shader:
  - a slow drift, and gentle rolling texture on the top surface
  - soft fade where it meets the tyres and the body (depth fade, as in 5D §5)
  - a few low sprites only along the front edge, for a little volume

  It's cheaper than many sprites, too.
- **Sitting on it:**
  - The tyres sink into the top of the layer.
  - The contact shadow (add-on 2 §3) darkens the fog surface under the car.
  - The faint floor reflection shows through the thin gaps.
- **Lit by the lamps:** two soft streaks of lamp light skim across the fog's top surface ahead of the car (tinted with
  the health colour, low contrast). This is what sells it as a surface.
- **Reacts to the car:** during the roll-in, the fog parts slightly around the front tyres and leaves a soft swirl
  behind them (offset the noise around the wheel positions). Subtle, and it settles within ≈ 2 s of the car
  stopping.
- **Colour:** grey, ≈ `#2a2a2a`–`#4a4a4a` on its top surface, darker toward its edges; never bright.
- **What stays:** the very faint high haze (opacity ≤ 0.03) and thin side wisps no higher than the bumper. Nothing else
  rises.
- The long-run test below applies to the platform too.

**Long-run test (new e2e test, so it can't come back):**
- Run the ignition screen **un-frozen** for 3 minutes.
- Screenshot at t = 0, 30, 60, 120 and 180 s.
- Measure the average brightness of **(a)** the top 60 % of the frame and **(b)** the car's lamp and bonnet area.
- **Pass:**
  - both stay within ± 10 % of t = 0 at every sample
  - the top 60 % stays below a mean of 14 / 255
- Save the five frames as `docs/5d/smoke-longrun.png`.
- Also check the case Krish used: `?intro=ignition&ignEyes=1&ignOff=1`, left open for 3 minutes.

## 3. Report
- Lamp crops (both sides, white and red) and which route (1a or 1c).
- The smoke long-run strip and its numbers, and what the bug was.
- Frame rate ≥ 50 fps; `npm test`, `npm run build`, `e2e/` pass.
