// Framing for the ignition intro (spec 5A §3): pure numbers, tested in node.

/** Camera distance that makes something `width` wide span `share` of a `W` x `H` viewport (vertical fov in degrees). */
export function distanceForWidth(width, share, W, H, fov = 30) {
  const hfov = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (W / H));
  return width / (share * 2 * Math.tan(hfov / 2));
}
