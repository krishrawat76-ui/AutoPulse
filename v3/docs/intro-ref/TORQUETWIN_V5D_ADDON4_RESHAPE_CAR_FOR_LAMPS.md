# Spec 5D add-on 4: reshape the car's lamp area to fit the new lamps

**Change of approach (Krish):** stop fitting the lamp image into the model's old lamp openings (add-on 3 §1a–1c).
**Change the car instead:** the old lamp area is removed and rebuilt to the new lamp's shape, in the target's
proportions (the reference photo: `ref-5d-05-target-eyes.png`). This replaces add-on 3 §1a–1d. **Add-on 3's smoke
sections (§2, §2a) still apply, and so does the lamp kit v2 (add-on 3 §1e).**

**Don't change anything else about the car.** Krish is happy with its overall shape: the roofline, the silhouette,
the proportions, the nose and the wheelbase stay. Only the **lamp zone** is rebuilt. Frontend only; never push.

## 0. Reference
`docs/5d-reference/ref-5d-05-target-eyes.png`: two slim, angry, widely spaced lamp "eyes" on black. Measured from it
(use these, and check them in the render):

| Property | Value |
|---|---|
| Lamp aspect (width : height of its bounding box) | ≈ 1.65 : 1 (kit v2 images are 1.65 : 1) |
| Brow tilt (top LED edge, sloping **down toward the centre line**) | ≈ 14–18° |
| Each lamp's width | ≈ 23–25 % of the car's width |
| Inner end of each lamp from the centre line | ≈ 9–10 % of the car's width (a clear gap for the grille) |
| Outer end from the car's side edge | ≈ 2–3 % of the car's width |
| Lamp centre height | ≈ 54 % of the front height (roof top = 0 %, bumper bottom = 100 %) |
| Outer end vs inner end | the outer end is **taller** than the inner end, and the lower edge curves up at the inner end |

## 1. Inspect first (report before changing anything)
- The model file (`public/models/paint/coupe.glb`), and the nodes and meshes in the front-lamp zone (`light_front_*`,
  lens, housing, chrome, indicator, and whichever **body** meshes form the fender around them).
- Triangle density around that zone, and whether the body there is one mesh with a continuous surface.
- Is Blender available on this machine (`blender --version`)? That decides the route in §2.

## 2. Two routes. Take A if Blender is available, otherwise B.

### Route A: rebuild the geometry offline with a Blender script (best quality)
`scripts/model/reshape_coupe_lamps.py`, run headless (`blender -b coupe.glb -P …`) to produce
`public/models/paint/coupe-hero.glb`. In the front-orthographic projection:
1. **Lamp outline:** trace each lamp mask (`lamp-left-mask.png`, `lamp-right-mask.png`, simplified to 80–120 points)
   into a closed curve. Scale, rotate and place it so it matches the table in §0 on the car's front.
2. **Remove the old lamp parts** (the lamp meshes and the old opening's rim).
3. **Cut the opening** in the fender: project the outline along the car's forward axis and cut (boolean or a knife
   projection) through the body. Where the outline reaches the bonnet crease or the bumper's upper edge, **let the
   outline overrule the old panel line**: blend the cut edge into the nearby surface over ≈ 4 cm.
4. **Brow:** raise a slight overhang above the lamp. Push the body surface within ≈ 8 cm above the lamp's top edge
   forward by ≈ 1.5 cm with a smooth falloff, so the brow line reads as an "eyebrow" that shades the lamp.
5. **Recess:** extrude the opening's edge inward ≈ 6 cm to form a bowl wall, with a dark smoked-chrome inner surface
   and a flat back plane carrying the lamp image (UVs mapped 0–1 across the outline's bounding box, mirrored
   correctly for left and right).
6. **Rim:** bevel the opening's outer edge ≈ 3 mm, so a thin highlight line catches the environment (a
   shut-line).
7. **Glass:** a separate mesh (`lamp_glass_L`, `lamp_glass_R`) following the opening, slightly curved, set a few mm
   behind the rim.
8. Smooth the normals, keep triangles under ≈ 140 k in total, export with meshopt compression (≤ 4 MB), and note in
   `CREDITS.md` that the CC-BY coupé was **modified** (as its licence requires).

### Route B: reshape at load time, no Blender
All of this runs in the model loader (`src/intro/ignition/lampZone.js`):
1. **Cutout:** give the body material an `onBeforeCompile` patch that `discard`s every fragment whose position, in the
   car's front projection, lies inside the lamp outline (a signed-distance function from the traced outline, or
   sampled from the mask texture). This gives a pixel-exact opening with no geometry surgery. Include the shadow pass
   so the opening doesn't cast a shadow.
2. **Recess:** generate the bowl from the outline polygon: walls by extruding the outline inward ≈ 6 cm (a
   `ExtrudeGeometry`, smoothed normals), dark smoked-chrome material, plus the flat back plane carrying the lamp
   image.
3. **Rim:** a thin bevelled tube along the outline (`TubeGeometry`, ≈ 3 mm radius, body-clearcoat material), so the
   edge has a highlight.
4. **Brow:** displace body vertices within ≈ 8 cm above the lamp's top edge forward by ≈ 1.5 cm (smoothstep
   falloff), recomputing normals.
5. **Glass:** a transparent, slightly curved mesh over the opening with a clearcoat and the environment strips from
   add-on 2 §4. A faint highlight along its top edge.
6. Hide the old lamp meshes.

Report which route was used and why.

## 3. The lamp
Use lamp kit v2 (add-on 3 §1e): `lamp-left-*` and `lamp-right-*`, separate real images, with their own masks. The
lamp image goes on the recess's back plane; the on/off crossfade, the glow, the health tint, the eyelid and the bloom
work as in add-on 1 §2 and Spec 5A, unchanged. Because the opening is now **the lamp's own outline**, there is no
second frame, no empty pocket and nothing overhanging.

## 4. Check (every round, with 3× crops)
1. **Outline match:** render the car front-on (orthographic) and compare the cut opening with the lamp mask:
   **overlap (IoU) ≥ 0.95**, with no sliver of old lamp area visible.
2. Measurements from §0 within ±10 % (read from the render and listed in `round-N.md`).
3. A single outline only, a thin shut-line around the lamp, a glass highlight along its top edge, a visible brow
   shading the lamp.
4. **From the roll-in angles** (the roll-in's first and last frames, and ±12° orbit shots): no see-through gaps,
   no z-fighting on the rim or glass, and the recess shows believable depth and parallax.
5. The car's silhouette and the rest of the body are unchanged (a before/after overlay of the whole car shows only
   the lamp zone differs).
6. White, and every health colour; both lamps.
7. Frame rate ≥ 50 fps; `npm test`, `npm run build`, `e2e/` pass.

## 5. Report
The route used, the §1 inspection, the final front-orthographic overlay (opening vs mask), the 3× crops of both
lamps, the roll-in frames, and anything that still differs from the reference and why.
