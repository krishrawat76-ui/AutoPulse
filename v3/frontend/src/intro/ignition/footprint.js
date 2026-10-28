// Spec 5F §1: the intro's coupé is not the paired car, so the scan has to hide the swap. Place the paired car's x-ray
// model in the coupé's footprint: the same ground position, the same width, the same heading. Pure, tested in node.
//
// coupe: { fwd: [x, z], width, centre: [x, y, z], minY }          (scene.js frame())
// xray:  geometryOf(built) -> { fwd: [x, z], side: [x, z], box: { min: [x, y, z], max: [x, y, z] } }
// -> { scale, yaw, quat: [x, y, z, w], position: [x, y, z] }: set on the x-ray root (scale uniform, rotation about Y).

/** The x-ray model's plan frame: its centre, lowest point and width (across its side axis). */
export function xrayFrame(xray) {
  const { min, max } = xray.box;
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  return {
    centre: [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2],
    minY: min[1],
    width: Math.abs(xray.side[0]) * size[0] + Math.abs(xray.side[1]) * size[2],
  };
}

export function matchFootprint(coupe, xray) {
  const X = xrayFrame(xray);
  const scale = coupe.width / X.width;
  // the rotation about Y that turns the x-ray car's forward axis onto the coupé's: x' = x c + z s, z' = -x s + z c
  const [ax, az] = xray.fwd, [bx, bz] = coupe.fwd;
  const c = ax * bx + az * bz;
  const s = az * bx - ax * bz;
  const yaw = Math.atan2(s, c);
  const rot = (x, z) => [x * c + z * s, -x * s + z * c];
  const [rx, rz] = rot(X.centre[0] * scale, X.centre[1] * scale);
  return {
    scale,
    yaw,
    quat: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
    position: [coupe.centre[0] - rx, coupe.minY - scale * X.minY, coupe.centre[2] - rz],
  };
}

/** Where a point of the x-ray model (its own coordinates) ends up in the world with this match. */
export function applyMatch(m, p) {
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
  const x = p[0] * m.scale, y = p[1] * m.scale, z = p[2] * m.scale;
  return [x * c + z * s + m.position[0], y + m.position[1], -x * s + z * c + m.position[2]];
}
