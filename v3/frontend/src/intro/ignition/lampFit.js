// Fitting Krish's lamp image into the car's own lamp opening (spec 5D add-on 3 §1): the opening is the frame, the
// image only fills it.
//   - renderOpening: the model's lamp meshes seen front-on (orthographic, along the car's forward axis), read back as
//     a mask; also the dev tool's picture of the opening (?lookdev=opening, add-on 3 §1c).
//   - Pure, tested in node: the mask's outline (each column's top and bottom, the top edge's line), a distance-to-edge
//     field (the shut-line and the glass's top highlight), and the affine fit that puts the image's interior (its own
//     housing frame cropped off) into the opening: the LED strip along the opening's top edge, the rings in its widest
//     part, stretched and sheared a little to match.
// Lamp coordinates ("outboard"): u across the lamp, from the grille side (0) to the car's flank (1); v down, from the
// top of the opening's box (0) to its bottom (1). The left lamp's are mirrored, so one fit serves both.
import * as THREE from 'three';

/**
 * The kit image's interior inside its own housing frame (image px, 700 x 440, y down; measured on lamp-right-on.png):
 * the grille-side tip, the inner top (where the LED strip starts), the outer top, the outer bottom. The LED strip runs
 * along the top edge, just under it; the rings and the chrome inside, the frame outside.
 */
export const INTERIOR = { tip: [72, 360], innerTop: [136, 158], outerTop: [642, 40], outerBottom: [624, 336] };
/** How much of the interior's bottom (image px, the chrome under the rings) the fit leaves out. */
export const BOTTOM_CROP = 26;

/** Least squares y = k x + b through points [[x, y]]. */
export function fitLine(pts) {
  const n = pts.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const d = n * sxx - sx * sx;
  if (Math.abs(d) < 1e-12) return null;
  const k = (n * sxy - sx * sy) / d;
  return { k, b: (sy - k * sx) / n };
}

/**
 * The opening's outline from its mask (W x H, 1 inside, row 0 at the top, column 0 on the grille side): each column's
 * top and bottom row (null where empty), the box, and the top edge's line fitted over the middle 70 % of the columns.
 */
export function outline(mask, W, H) {
  const top = new Array(W).fill(null), bot = new Array(W).fill(null);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) if (mask[y * W + x]) { top[x] = y; break; }
    for (let y = H - 1; y >= 0; y--) if (mask[y * W + x]) { bot[x] = y; break; }
  }
  const cols = top.map((t, x) => (t == null ? -1 : x)).filter((x) => x >= 0);
  if (cols.length < 4) return null;
  const x0 = cols[0], x1 = cols[cols.length - 1];
  const y0 = Math.min(...cols.map((x) => top[x])), y1 = Math.max(...cols.map((x) => bot[x]));
  const span = x1 - x0;
  const mid = cols.filter((x) => x >= x0 + 0.15 * span && x <= x1 - 0.15 * span);
  const edge = fitLine(mid.map((x) => [x, top[x]]));
  // the widest part: the run of columns with the greatest height, smoothed
  let best = x0, bestH = -1;
  for (const x of mid) {
    let h = 0, n = 0;
    for (let d = -3; d <= 3; d++) { const c = x + d; if (top[c] != null) { h += bot[c] - top[c]; n++; } }
    if (n && h / n > bestH) { bestH = h / n; best = x; }
  }
  return { top, bot, x0, x1, y0, y1, edge, widest: best, widestH: bestH };
}

/** Distance (px) from each inside pixel to the nearest outside one, capped at `cap` (two-pass chamfer 3-4). */
export function distanceField(mask, W, H, cap = 32) {
  const big = cap * 3 + 4;
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = mask[i] ? big : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
  }
  for (let i = 0; i < W * H; i++) d[i] = Math.min(cap, d[i] / 3);
  return d;
}

/** The 2 x 3 affine through three point pairs: src [[x, y] x3] -> dst [[x, y] x3]. Returns [a, b, c, d, e, f]: x' = a x + b y + c, y' = d x + e y + f. */
export function affineFrom(src, dst) {
  const [[x1, y1], [x2, y2], [x3, y3]] = src;
  const det = x1 * (y2 - y3) - y1 * (x2 - x3) + (x2 * y3 - x3 * y2);
  if (Math.abs(det) < 1e-12) return null;
  const solve = (v1, v2, v3) => [
    (v1 * (y2 - y3) - y1 * (v2 - v3) + (v2 * y3 - v3 * y2)) / det,
    (x1 * (v2 - v3) - v1 * (x2 - x3) + (x2 * v3 - x3 * v2)) / det,
    (x1 * (y2 * v3 - y3 * v2) - y1 * (x2 * v3 - x3 * v2) + v1 * (x2 * y3 - x3 * y2)) / det,
  ];
  return [...solve(dst[0][0], dst[1][0], dst[2][0]), ...solve(dst[0][1], dst[1][1], dst[2][1])];
}
export const applyAffine = (m, [x, y]) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];

/**
 * The fit: mask px (outboard: column 0 on the grille side) -> kit image px. The opening's top edge (its fitted line,
 * from the grille-side end to the outer end) takes the image's top edge (inner top -> outer top), so the LED strip
 * runs along it; the opening's lowest point at its widest column takes the image interior's bottom under the rings.
 * Three pairs fix the stretch and the shear.
 */
export function fitImage(o) {
  if (!o?.edge) return null;
  const { edge, x0, x1, widest, bot } = o;
  const yAt = (x) => edge.k * x + edge.b;
  const a = [x0, yAt(x0)], b = [x1, yAt(x1)];
  const c = [widest, bot[widest]];
  const I = INTERIOR;
  // the image's bottom below its widest point: on the line tip -> outer bottom, at the same share along as `c`, raised
  // to just under the rings (BOTTOM_CROP): the model's opening is far slimmer than the image (~5.4 : 1 against ~1.9 :
  // 1), and the chrome under the rings is the part to lose, so the rings are squashed less
  const s = (widest - x0) / Math.max(1, x1 - x0);
  const ix = I.innerTop[0] + s * (I.outerTop[0] - I.innerTop[0]);
  const t = (ix - I.tip[0]) / (I.outerBottom[0] - I.tip[0]);
  const iy = I.tip[1] + t * (I.outerBottom[1] - I.tip[1]) - BOTTOM_CROP;
  return affineFrom([a, b, c], [I.innerTop, I.outerTop, [ix, iy]]);
}

/**
 * Render `meshes` front-on, orthographic along `fwd`, into a W-px-wide mask (outboard: the grille side at column 0;
 * `side` -1 for the car's left lamp, +1 its right). The view box is the meshes' extent with a margin.
 * -> { W, H, mask: Uint8Array, view: { u0, u1, y0, y1 } (m: along `right` x side, and up), centre: Vector3 }.
 * With `picture`, also a front-on picture of the opening in its surroundings (`paint` drawn dark, the lamp meshes
 * light, a clean outline) as a data URL, and the mask as one: the dev tool's two images (add-on 3 §1c).
 */
export function renderOpening(gl, { meshes, side, right, fwd, W = 512, margin = 0.06, paint = null, picture = false }) {
  const up = new THREE.Vector3(0, 1, 0);
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const centre = box.getCenter(new THREE.Vector3());
  const pts = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const us = pts.map((p) => p.clone().sub(centre).dot(right) * side), ys = pts.map((p) => p.y - centre.y);
  const view = { u0: Math.min(...us) - margin, u1: Math.max(...us) + margin, y0: Math.min(...ys) - margin, y1: Math.max(...ys) + margin };
  const H = Math.max(2, Math.round((W * (view.y1 - view.y0)) / (view.u1 - view.u0)));
  // the camera in front of the lamp, looking back along -fwd; for the left lamp the image is flipped so the grille
  // side is on the left in both
  const cam = new THREE.OrthographicCamera(side > 0 ? view.u0 : -view.u1, side > 0 ? view.u1 : -view.u0, view.y1, view.y0, 0.01, 20);
  cam.position.copy(centre).addScaledVector(fwd, 5);
  cam.up.copy(up);
  cam.lookAt(centre);
  cam.updateMatrixWorld();
  const flipX = side > 0 ? 1 : -1;
  cam.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(flipX, 1, 1));
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

  const scene = new THREE.Scene();
  const proxy = (o, mat) => {
    const m = new THREE.Mesh(o.geometry, mat);
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    m.matrixWorldAutoUpdate = false;
    m.matrixWorld.copy(o.matrixWorld);
    scene.add(m);
    return m;
  };
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  meshes.forEach((m) => proxy(m, white));
  const rt = new THREE.WebGLRenderTarget(W, H);
  rt.texture.colorSpace = THREE.SRGBColorSpace;      // the picture as seen, not linear (the body read near-black)
  const prevRT = gl.getRenderTarget();
  const prevClear = gl.getClearColor(new THREE.Color()), prevAlpha = gl.getClearAlpha();
  const draw = () => {
    gl.setRenderTarget(rt);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, true);
    gl.render(scene, cam);
    const px = new Uint8Array(W * H * 4);
    gl.readRenderTargetPixels(rt, 0, 0, W, H, px);
    return px;
  };
  const px = draw();
  // read back bottom-up: flip to rows from the top
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = px[((H - 1 - y) * W + x) * 4] > 127 ? 1 : 0;

  let pictures = null;
  if (picture && paint) {
    const toUrl = (rgba) => {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(W, H);
      for (let y = 0; y < H; y++) img.data.set(rgba.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    };
    const maskUrl = toUrl(px);
    // the opening in its surroundings: the body dark grey, the lamp meshes light grey, each lamp part a shade apart
    scene.clear();
    const body = new THREE.MeshBasicMaterial({ color: 0x303236 });
    paint.traverse((o) => { if (o.isMesh && !meshes.includes(o)) proxy(o, body); });
    meshes.forEach((m, k) => proxy(m, new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(0.08 + 0.17 * k, 0.35, 0.72), side: THREE.DoubleSide })));
    const front = draw();
    // a clean outline: the mask's edge drawn white over the picture
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (mask[i] && (!mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W])) {
        const j = ((H - 1 - y) * W + x) * 4;
        front[j] = front[j + 1] = front[j + 2] = 255;
      }
    }
    pictures = { front: toUrl(front), mask: maskUrl, parts: meshes.map((m) => m.name) };
    scene.traverse((o) => { if (o.material && o.material !== white && o.material !== body) o.material.dispose(); });
    body.dispose();
  }
  gl.setRenderTarget(prevRT);
  gl.setClearColor(prevClear, prevAlpha);
  rt.dispose();
  white.dispose();
  return { W, H, mask, view, centre, pictures };
}
