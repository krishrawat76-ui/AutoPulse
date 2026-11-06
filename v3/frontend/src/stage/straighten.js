// The source models' front wheels are modelled steered (the sedan's x-ray by 26.5 deg, baked into the meshes, no node
// rotation), which reads as twisted tyres in a head-on shot and in the dashboard (spec 5F add-on 1, Part 1). One
// straightening for every place that needs straight wheels: the dashboard's x-ray car (buildCar), the intro's painted
// coupé (wheels.js) and the nano-flip plan script (scripts/nano/plan.mjs), so all three see the same wheels.
// Pure (plain arrays, no three.js), tested in node; straightenScene.js applies it to a three.js scene.

/** A front wheel's hub group (the converter's tyre_fl / tyre_fr, or a source model's wheel_fl). */
export const FRONT_HUB = /^(tyre|tire|wheel)s?[_-]?f[_-]?(l|r)$/i;
/** Any wheel's hub group. */
export const ANY_HUB = /^(tyre|tire|wheel)s?[_-]?[fr][_-]?(l|r)$/i;
/** The tyre's own material (the angle is fitted on the tyre, not on the rim or the arch liner). */
export const TYRE_MAT = /tire|tyre/i;
/** Points per wheel the fit looks at (every n-th vertex of each tyre part). */
export const FIT_POINTS = 3000;

/** Every how many vertices one is taken from a tyre part of `count` vertices. */
export const fitStride = (count, maxPoints = FIT_POINTS) => Math.max(1, Math.floor(count / maxPoints));

/**
 * The turn about +Y (radians, three.js rotation.y convention) that makes a wheel thinnest along `side`
 * ({x, z}, unit). `points` is a flat [x, y, z, ...] array in the wheel's own frame.
 */
export function straightenAngle(points, side, range = Math.PI / 4, step = Math.PI / 720) {
  let best = 0, bestW = Infinity;
  for (let a = -range; a <= range + 1e-9; a += step) {
    const c = Math.cos(a), s = Math.sin(a);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], z = points[i + 2];
      const d = (c * x + s * z) * side.x + (-s * x + c * z) * side.z;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    if (hi - lo < bestW - 1e-9) { bestW = hi - lo; best = a; }
  }
  return best;
}

/** A point turned by `a` about the vertical axis through the origin (three.js applyAxisAngle(Y, a)). */
export function turnY(x, y, z, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, y, -x * s + z * c];
}

/**
 * The tyre's centre (the middle of its box) from its points: the turn's pivot. The x-ray models' hub groups sit at the
 * car's origin, not at the axle, so the turn can't be about the hub's own origin.
 */
export function centreOf(points) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], points[i + k]); hi[k] = Math.max(hi[k], points[i + k]); }
  return lo.map((v, k) => (v + hi[k]) / 2);
}

/** `points` relative to `centre` (a new flat array). */
export const centred = (points, centre) => points.map((v, i) => v - centre[i % 3]);

/** The car's side axis {x, z} from its box: the long side is forward (as geometryOf in carModel.js). */
export function sideOfBox(min, max) {
  return max[0] - min[0] >= max[2] - min[2] ? { x: 0, z: 1 } : { x: 1, z: 0 };
}

/**
 * Is a part on the hub (tyre, rim, brakes), not the arch liner or a stray part filed under the wheel group? `centre`
 * (relative to the tyre's centre) and `radius`: the part's bounding sphere; `r`: the tyre's radius.
 */
export const onHub = (centre, radius, r) => Math.hypot(centre[0], centre[1], centre[2]) <= 0.5 * r && radius <= 1.05 * r;
