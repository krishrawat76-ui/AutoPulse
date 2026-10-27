# Spec 5D add-on 3, round 11: the smoke radiates (Krish, after round 10)

Frames: `round-11.png`, `lamps-11-white.png`, `lamps-11-red.png`, `compare-rollin-11.png`, `rollin-11-mid1/2.png`.

Krish: "make the smoke radiate a bit, to a height of ~15 %". A soft haze now rises off the fog bed: 14 sprites, each in
its own band, fading steadily from the bed's top (0.24 m) to 15 % of the frame's height above it (~0.33 m at the
car, so up to ~0.57 m, just under the lamps), breathing ±4 cm with no net drift. This deliberately overrides add-on
3's "nothing in front of the car above the bumper" limit (0.4 m), at Krish's request; nothing goes above the lamps.

The fog layers gave up ~10 % of their opacity to pay for it: the smoke adds 1.42 (cranking) and 1.07 (idle) to the
frame's mean brightness, against round 8's 9.39 and 8.41 (15 % and 13 %, under the 17.5 % limit). Frozen at 8 / 60 /
180 / 600 s, the top 60 % reads 10.18 / 10.17 / 10.17 / 10.17.

Lamps unchanged from round 10; §1d all ✅ in white and red.
