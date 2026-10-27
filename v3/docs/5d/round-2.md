# Spec 5D look-dev, round 2

Frames: `compare-2.png`, `lamps-2.png`, `compare-rollin-2.png`. The compares now force the white (healthy) state, as in
the target. Lamp units sized from the car (27 % × 12 % of its width), brighter ring fill, thicker eyebrow, thicker smoke.

| # | Check | Cranking | Roll-in end | Still different |
|---|---|---|---|---|
| 1 | Sleek coupé | ✅ | ✅ | |
| 2 | No outline strokes; smooth shading | ✅ | ✅ | |
| 3 | Lamps slim and slanted toward the grille | ✅ | ✅ | A touch too large: 31 % of the car's width against the target's ~26 % |
| 4 | Dark interior, no grey-white fill | ❌ | ❌ | The bloom washes the whole unit grey |
| 5 | Bright LED eyebrow | ✅ | ✅ | |
| 6 | Two thick crisp rings, soft bloom, no blue dots | ❌ | ❌ | Rings right, but the bloom is far stronger than the target's; not crisp |
| 7 | Edge highlights; flat panels dark | ❌ | ❌ | The body is almost invisible: no bonnet / wing / mirror highlights like the target's |
| 8 | No sparkle dots, no blue floor pool | ✅ | ✅ | |
| 9 | Thick lumpy grey smoke, rising at the sides | ❌ | ❌ | Rises at the sides now, but still thin across the bottom |
| 10 | Framing within ±5 % | ✅ | ✅ | |
| 11 | Text and Start readable | ✅ | ✅ | |
| 12 | Nothing from the ignore list | ✅ | ✅ | |

**Fixes for round 3:** units 24 % × 10 % of the car's width; ring emissive 7 → 4.5, eyebrow 8 → 5, bloom 1.2 / 0.6 →
0.85 / 0.45; the studio's overhead panel 1.5 → 2.4 and side strips 0.6 → 1.0, so the creases, wing tops and mirrors
catch light; denser smoke across the bottom.
