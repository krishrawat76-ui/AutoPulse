# Spec 5F add-on 1, Part 1: the wheel fix

(From `TORQUETWIN_V5F_ADDON_WHEELS_AND_NANO_ASSEMBLY.md`, pasted by Krish in chat on 29 Oct 2026. Only Part 1 applies;
Part 2, "nano assembly", is replaced by add-on 2, the nano flip.)

**Bug:** the x-ray car's wheels are twisted (front view at the end of the swap).
- Viewer's right (front-left tyre, red because it's punctured): we see the face of the rim and its spokes, as if the
  wheel had been turned about 90° around the vertical axis. Its outline also hangs below and outside the body.
- Viewer's left: a large tyre outline sweeps outside the bumper and below the body, as if the wheel were steered about
  30–45°.
- In a front view, a straight wheel shows as a narrow vertical slab (the tread, edge-on) inside its arch. Neither side
  does.

**Likely causes (check each and report which):**
1. The roll-in's wheel spinner (`wheels.js`) is rotating the x-ray model's wheels with the coupé's axle axis. After the
   footprint transform (`footprint.js`: scale, yaw), the x-ray wheels' local axes differ, so "spin" turns into steering
   or tumbling.
2. `straightenFrontWheels` runs only for the coupé; the paired model's front wheels keep a steer angle baked into the
   file.
3. The footprint's yaw or scale is applied to the wheel nodes themselves (around their own centres) instead of only to
   the model's root.
4. The puncture visual (the deflated tyre) is scaled in the transformed space, so it grows outward instead of flattening
   at the bottom.

**Fix rules:**
- The x-ray model is moved only by its root. Wheel nodes keep their own transforms as `buildCar` makes them for the
  dashboard.
- The x-ray car's wheels don't spin during the intro. Only the coupé's wheels spin during the roll-in.
- At the hand-off, the x-ray car must look exactly like the dashboard's own x-ray car from the same angle: wheels
  straight, inside their arches, the punctured one flattened at the contact patch only.
  (Krish, 29 Oct: no deflated-tyre visual exists; the punctured tyre stays round and red as the dashboard draws it.)

**Check:**
- Front, three-quarter and side screenshots of the x-ray car at the end of the swap, next to the dashboard's own x-ray car
  at the same angles.
- Wheel silhouettes match within a few pixels.
- Run it for both the sedan and the coupé as the paired car.

**Krish's additions on approval:** one pure straightening function used by both `buildCar` and
`scripts/nano/plan.mjs` (or baked into the x-ray GLBs), the plans regenerated after this step, and a test that the plan's
wheel-zone samples for the sedan are within a few mm of the straightened runtime wheel.
