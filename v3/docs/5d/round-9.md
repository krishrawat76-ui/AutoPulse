# Spec 5D add-on 3, round 9: the lamps in the car's own openings, the smoke as a fog platform

Frames: `round-9.png`, `lamps-9-white.png`, `lamps-9-red.png`, `compare-rollin-9.png`, `rollin-9-mid1/2.png`.

**Route 1a:** Krish's lamp image is projected onto the model's own lamp meshes (`light_front_{l,r}_1` … `_5`; `_1` is
the lens and covers the whole opening front-on). Planar projection along the car's forward axis, an affine fit from
the opening's front-on mask (`lampFit.js`) to the image's interior, with the image's own housing frame cropped off.
Found on the way: round 8's lamps were placed on `findLamps`'s fallback box in the real flow (the car stood back
for the hold when the model came in, and `findLamps` measures in the world); the fit is now made in the model's
own frame.

**§1d lamp checks**

| # | Check | White | Red | Note |
|---|---|---|---|---|
| 1 | One outline (the car's opening), no image frame inside | ✅ | ✅ | |
| 2 | No empty pocket below or beside the lamp | ✅ | ✅ | |
| 3 | Nothing overhangs onto the bonnet | ✅ | ✅ | Clipped to the lens by construction |
| 4 | Thin dark shut-line, faint glass highlight along the top | ✅ | ✅ | Clearest on the engine-off frame |
| 5 | Every health colour, both lamps mirrored | ✅ | ✅ | The projector (big ring) outboard on both sides |

**Still off:** the model's opening is much slimmer than the image (~5.4 : 1 against ~1.9 : 1), so the fit squashes
the image ~1.7× vertically and the rings read oval; and in the smaller real opening the projector bloomed into a
white blob (gain 5).

**Smoke:** the bug was the band confinement (see `round-10.md`). The new bed adds 1.40 to the frame's mean brightness
(cranking) and 1.02 (idle), against round 8's 9.39 and 8.41: 15 % and 12 %, under the 17.5 % limit.

**Fixes for round 10:** the fit leaves out the chrome under the rings (26 px of the image), so they are squashed less;
the emission gain 5 → 3.6.
