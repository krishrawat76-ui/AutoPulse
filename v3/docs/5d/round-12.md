# Spec 5D add-on 4, round 12: the coupé's lamp zone rebuilt for lamp kit v2

Frames:
- **Lamps and roll-in:** `round-12.png`, `lamps-12-white.png`, `lamps-12-red.png`, `lamps-12-off.png` (lamps dark,
  brightened 3.5×), `lamp-tints.png`, `compare-rollin-12.png`, `rollin-12-first.png`, `rollin-12-mid1/2.png`,
  `orbit-12-plus12.png`, `orbit-12-minus12.png`.
- **Inspection:** `lamp-zone-front-12.png` (the opening front-on, orthographic: white; the outline's edge green; the
  kit mask's edge magenta), `silhouette-before-after-12.png`, `lamp-size-options.png`, `lamp-zone-panels-12.png`.

## §1 inspection (before changing anything)
- **Model:** `coupe.glb` has 84 meshes and 113,806 triangles. Blender 5.2.3 reads its meshopt compression directly.
- **Old lamp zone:** 5 meshes per side, `light_front_{l,r}_1`–`_5`, about 3,370 triangles each. `_1` is the lens; the
  rest is housing and chrome in `car-body` and two palette materials.
- **The panels around them:** the opening is where four panels meet, not one continuous surface:
  - `body_front-bumper` (4,352 triangles), its upper edge;
  - `body_hood` (4,344), the bonnet's leading edge;
  - `body_side-fender.{l,r}` (2,234 each), the outer end.
  - They're low-poly for their size (vertices a few cm apart).
- **Blender:** 5.2.3 LTS is installed, so route A.

## Decisions (Krish)
- **Placement:** the outer end sits 2–3 % in from the side. The table's inner end, 9–10 % from the centre, can't hold
  together with a 24 % width and a 2–3 % outer gap, so the inner end comes out at 27.5 %. That matches the reference
  photo's spacing.
- **Size:** about 20 % wide, the middle option. At the table's 24 % and 1.65 : 1, the lamp is 0.27 m tall, and about
  two-thirds of it lies above the bonnet's leading edge. Cut along the forward axis, that would notch about 1 m into
  the bonnet (`lamp-size-options.png`). At 20 % only the top 5–9 cm crosses the edge.

## Route A, with the opening cut at load time
`scripts/build-hero.sh` → `public/models/paint/coupe-hero.glb` (1.62 MB, 110,874 triangles) and `coupe-hero.json`.
1. **Outlines** (`scripts/model/lamp_outline.py`): each kit mask is opened with a 26 px disk, which removes the
   mounting tabs, then smoothed and traced into 100 points.
2. **Placement:** the outline is rotated to a 15° brow, scaled to 20 % of the body's width (2.01 m), with its outer
   end 2.5 % in from the side and its centre at 59 % of the front height.
3. **Brow:** 487 body vertices within 8 cm above each lamp's top edge are pushed 1.5 cm forward, with a smooth falloff.
4. **Old parts:** `_2`–`_5` go. Each old lens stays as body panel (`body_lamp-filler.{l,r}`), flush with the panels, to
   fill what the new outline doesn't cover.
5. **The cut is not a boolean.** Blender's exact boolean deleted the whole bonnet (an open surface), even in its
   hole-tolerant mode. Instead every car material discards its fragments inside the outline, in the front
   projection and in front of the recess's back plane (`lampZone.js`, add-on 4 route B §1). The opening is
   pixel-exact, and the scene has no shadow pass to patch.
6. **Recess:** walls from the cut edge back to a plane fitted 6 cm behind it (`lamp_bowl_*`, smoked chrome). The back
   plane itself carries the image (`lamp_face_*`, UVs 0–1 across the outline's box, each side its own image).
7. **Rim and glass:** a 3 mm tube along the cut edge in body paint (`lamp_rim_*`), and a glass layer 4 mm behind it
   (`lamp_glass_*`).

## §4 checks

| # | Check | Result |
|---|---|---|
| 1 | Outline match, IoU ≥ 0.95 | ✅ against the placed outline: left 0.999, right 1.000. Against the kit's own masks on the faces: left 0.997, right 0.998. No old lamp area visible (the old lens is body panel now) |
| 2 | §0 measures within ±10 % | ✅ see the table below |
| 3 | One outline, shut-line, glass highlight along the top, brow shading the lamp | ✅ (`lamps-12-off.png`: the brow's band of light above each lamp, a thin bright line along its top edge) |
| 4 | Roll-in angles, ±12° orbits: no gaps, no z-fighting, believable depth | ✅ The recess foreshortens from the side, and no gaps show |
| 5 | Silhouette unchanged | ✅ The front, side and top silhouettes are pixel-identical before and after (0 px differ). The brow and the recess sit inside it, and only the lamp zone's panels moved |
| 6 | White and every health colour, both lamps | ✅ `lamp-tints.png`, `lamps-12-red.png` |
| 7 | Frame rate, tests, build | ✅ 6.2 ms average (p95 6.2 ms); `npm test` 94 / 94; build OK. e2e: see `V4_TEST_LOG.md` |

**§0 measures** (`zoneMeasures`, read off the placed outlines):

| Measure | Left | Right | Target |
|---|---|---|---|
| Width / body width | 20.0 % | 20.0 % | 20 % (Krish's middle size; the table says 23–25 %) |
| Outer end from the side | 2.5 % | 2.5 % | 2–3 % |
| Inner end from the centre line | 27.5 % | 27.5 % | 9–10 % in the table (overruled, see above) |
| Centre height (roof 0 %, bumper bottom 100 %) | 59.0 % | 59.0 % | 54 % ± 10 % |
| Aspect | 1.66 : 1 | 1.67 : 1 | ≈ 1.65 : 1 |
| Brow tilt | 15.2° | 15.2° | 14–18° |
| Outer end's height / inner end's | 2.37 | 2.31 | > 1 |

## Still different from the reference
- **Smaller and lower than the photo's lamps:** that was the size choice; the coupé's nose is lower than the
  reference car's.
- **No grille between the lamps:** add-on 3 dropped it.
- **The top outer corner** cuts some way back into the wing's top surface, because the outline is projected along the
  forward axis there. From the intro's camera it reads as part of the lamp.
- **Fog:** the platform's top is now 15 % of the screen height above the ground at the car (~0.33 m; Krish, in place
  of 15–25 cm).
