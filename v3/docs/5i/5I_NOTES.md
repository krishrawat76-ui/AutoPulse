# 5I: a plain background, and the car's floor

Frontend only, on `spec-5h-notifications`.

- **Removed:** the three ambient colour blobs (`.bd-blob`, per-tab positions, the health-tinted `--blob`) and the green `.bd-spill` under the car in the Signature lab
  (also a health-tinted radial gradient). The page is `--bg-0` with the existing grain (the glass noise on the cards). `.stage`'s dead tinted gradient is gone too.
- **Kept, as asked:** the top blur, and the page-anchored garage lamp (strip light, cable, cone, the warm pool, vignette; dark theme). **The lamp is not one of the three
  blobs** (the blobs were `b0` orange-ish, `b1`, `b2`; the lamp is `.bd-garage`), so nothing was asked of you. The lamp's warm pool is neutral and not health-tinted.
- **Floor pool** (`stage/carModel.js` `makeFloor`, in the 3-D scene so it moves with the camera): an elliptical radial pool under the car, tinted by health: neutral (the ink colour)
  when healthy, amber on a warning, red on critical (advisory is neutral). It eases to a new tint over about 600 ms (`MOOD_MS`, 90 % there by about 540 ms). Dark theme: an
  additive light pool (strength 0.12 / 0.5 / 0.5); light theme: a soft shadow pool, normal blending (0.16 / 0.3 / 0.34). All in `FLOOR_MOODS`, one table.
- **Grid:** 1 px lines every 0.1 car length, 5 % alpha at the car, fading to nothing at 1.5 car lengths (`GRID`). It replaces the old dotted floor. Both are sized in car lengths
  (`fitTo(carLength)`), so every car gets the same look.
- **Health colour** is now used as light only in the floor pool; elsewhere it marks status elements.
- **Not touched:** the vehicle-laptop screen (`vehicle.html`) has two accent-tinted car-preview gradients (`.csel-peek`, `.veh-car-3d`); it is a separate app, not the dashboard.
  `.lab-glow` is a page-coloured legibility glow behind the Signature lab headline, not a colour; it stays.

## Checks
`tests/floor.test.js` (grid alpha and reach, pool colours and blending, the 600 ms ease, fade and fit), 203 node tests, typecheck, build, `e2e/notify-check.mjs` (52).
Screenshots (`e2e/5i-bg-shots.mjs`): `5i-overview-{healthy,warning,critical}-{dark,light}.png` and `5i-check-{healthy,critical}-*` with the 3-D car on (software WebGL, so slow);
`5i-<tab>-nostage-{healthy,critical}-*` for all six tabs with `?nostage`.

## Things to know
- On the dark theme the floor pool is subtle at healthy (a neutral glow) and clearly warm on warning and critical. The grid is intentionally near invisible (5 %).
- The software renderer here draws the car slowly; colours were measured from the screenshots, not only eyeballed (red channel up 23 under the car, healthy to critical, after blurring).
