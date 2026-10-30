# Spec 5D look-dev, round 1

Frames: `compare-1.png` (`?lookdev=1&state=cranking`, live health rung: red "Stop safely"), `lamps-1.png`,
`compare-rollin-1.png` (the real roll-in's end). First render with: the coupé, our procedural lamp units fitted to the
coupé's own lamp openings, the 5D studio, bloom and tone, 3-D smoke, the 5D text.

| # | Check | Cranking | Roll-in end | Still different |
|---|---|---|---|---|
| 1 | Sleek coupé, not a rounded sedan | ✅ | ✅ | Our coupé; a lower, narrower nose than the target's |
| 2 | No outline strokes; smooth shading | ✅ | ✅ | |
| 3 | Lamps slim and slanted toward the grille | ❌ | ❌ | Slanted, but tiny: the coupé's openings are ~half the target lamp's size |
| 4 | Dark interior, no grey-white fill | ✅ | ✅ | |
| 5 | Bright LED eyebrow on top of each lamp | ❌ | ❌ | Too thin and faint to read |
| 6 | Two thick crisp rings, soft bloom, no blue dots | ❌ | ❌ | Rings small, read as dots; tinted red by the live rung (the target is white) |
| 7 | Edge highlights; flat panels dark | ✅ | ✅ | A broad grey grille-bar highlight still reads |
| 8 | No sparkle dots, no blue floor pool | ✅ | ✅ | |
| 9 | Thick lumpy grey smoke, rising at the sides | ❌ | ❌ | Far too faint and even, a haze |
| 10 | Framing within ±5 % | ✅ | ✅ | Roll-in end: car 40 % wide, lamp line 56 %, bumper bottom 76 % |
| 11 | Text and Start readable | ✅ | ✅ | Start shows its filled orange ring while cranking (state logic, kept) |
| 12 | Nothing from the ignore list | ✅ | ✅ | |

**Fixes for round 2:** lamp units sized from the car (27 % × 12 % of its width, outer end at the flank), not from the
coupé's openings; brighter fill inside the rings and a thicker eyebrow; smoke thicker, larger and lumpier; the compare
frames forced to the white (healthy) state, as in the target.
