// The hero coupe's lamp zone at load time (spec 5D add-on 4). The geometry is rebuilt offline in Blender
// (scripts/build-hero.sh: the brow, the recess walls lamp_bowl_*, the lamp image's back plane lamp_face_*, the rim
// lamp_rim_*, the glass lamp_glass_*; the old lamp parts gone). The opening itself is cut here: every car material
// discards its fragments inside the lamp outline (in the car's front projection) and in front of the recess's back
// plane. A boolean on the model's open body panels deleted the whole bonnet (round 12); this is pixel-exact and
// needs no surgery. The outlines come from public/models/paint/coupe-hero.json (Blender's axes: x forward, y the
// viewer's right, z up), written by the Blender script.
//
// In the car's own frame (glTF, as loaded): x forward, y up, z the viewer's left; "r" below is the viewer's right
// (-z), so the outline's (y, z) in Blender reads (r, up) here.
//   loadZone() -> Promise<zone>;  zoneOutlines(zone) -> [{ side, poly: [[r, up]], back }]
//   cutOpening(material, cut) patches a material; createCut(zone) -> { uniforms, patch(material), setCar(matrixWorld) }
//   measureZone(gl, paint, zone, cut, W) (dev ?lookdev=zone): the opening front-on vs the outline, IoU and pictures.
import * as THREE from 'three';

export const ZONE_URL = '/models/paint/coupe-hero.json';
/** The front projection the cut's mask covers (m): the viewer's right, and up. */
const BOX = { r0: -1.1, r1: 1.1, y0: 0.4, y1: 1.0 };
const MASK_W = 2048, MASK_H = Math.round((MASK_W * (BOX.y1 - BOX.y0)) / (BOX.r1 - BOX.r0));
/** How far in front of the back plane's deepest point the cut starts (m): the face itself is never cut. */
const BACK_MARGIN = 0.005;

export const loadZone = () => fetch(ZONE_URL).then((r) => { if (!r.ok) throw new Error(`${ZONE_URL}: HTTP ${r.status}`); return r.json(); });

/** Each lamp's outline (r, up) and the depth (x) its cut stops at. */
export function zoneOutlines(zone) {
  return Object.entries(zone.lamps).map(([side, L]) => ({ side, poly: L.outline.map(([r, up]) => [r, up]), back: L.back_x[0] - BACK_MARGIN }));
}

/** Point in polygon (even-odd). */
export function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Intersection over union of two equal-sized binary masks (any truthy value is in). */
export function iou(a, b) {
  let and = 0, or = 0;
  for (let i = 0; i < a.length; i++) { const p = !!a[i], q = !!b[i]; if (p && q) and++; if (p || q) or++; }
  return or ? and / or : 1;
}

/** The outlines rasterised in the cut's front box (canvas rows from the top, i.e. `up` falling). */
function maskCanvas(outlines) {
  const cv = document.createElement('canvas');
  cv.width = MASK_W; cv.height = MASK_H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, MASK_W, MASK_H);
  ctx.fillStyle = '#fff';
  for (const { poly } of outlines) {
    ctx.beginPath();
    poly.forEach(([r, up], i) => {
      const x = ((r - BOX.r0) / (BOX.r1 - BOX.r0)) * MASK_W, y = ((BOX.y1 - up) / (BOX.y1 - BOX.y0)) * MASK_H;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  }
  return cv;
}

/** The cut, shared by every car material: the outlines' mask, each side's depth, and the car's frame. */
export function createCut(zone) {
  const outlines = zoneOutlines(zone);
  const tex = new THREE.CanvasTexture(maskCanvas(outlines));
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const backR = outlines.find((o) => o.side === 'right')?.back ?? 99, backL = outlines.find((o) => o.side === 'left')?.back ?? 99;
  const uniforms = {
    uZoneMask: { value: tex },
    uZoneBox: { value: new THREE.Vector4(BOX.r0, BOX.r1, BOX.y0, BOX.y1) },
    uZoneBack: { value: new THREE.Vector2(backL, backR) },
    uZoneInv: { value: new THREE.Matrix4() },
  };
  const patched = new Set();
  /** Discard this material's fragments inside the opening (wraps any onBeforeCompile it already has). */
  function patch(material) {
    if (!material || patched.has(material)) return;
    patched.add(material);
    const prev = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey?.bind(material);
    material.onBeforeCompile = (shader, r) => {
      prev?.(shader, r);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uZoneInv;\nvarying vec3 vZoneP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvZoneP = (uZoneInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uZoneMask;
uniform vec4 uZoneBox;
uniform vec2 uZoneBack;
varying vec3 vZoneP;
// the lamp openings: inside an outline (the car's front projection) and in front of its recess's back plane
void zoneCut() {
  float r = -vZoneP.z;
  vec2 uv = vec2((r - uZoneBox.x) / (uZoneBox.y - uZoneBox.x), (vZoneP.y - uZoneBox.z) / (uZoneBox.w - uZoneBox.z));
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return;
  if (vZoneP.x > (r > 0.0 ? uZoneBack.y : uZoneBack.x) && texture2D(uZoneMask, uv).r > 0.5) discard;
}`)
        .replace('void main() {', 'void main() {\n  zoneCut();');
    };
    material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|ign-zone`;
    material.needsUpdate = true;
  }
  /** The car's world matrix this frame (the cut is in the car's own frame; it rolls). */
  const setCar = (m) => uniforms.uZoneInv.value.copy(m).invert();
  return { uniforms, patch, setCar, outlines, dispose: () => tex.dispose() };
}

/** Is this mesh one of the rebuilt lamp zone's own parts (never cut)? */
export const isZonePart = (o) => /^lamp_(face|bowl|rim|glass)_/.test(o.name ?? '');

/**
 * Dev ?lookdev=zone (add-on 4 §4.1): the car front-on, orthographic along its forward axis. The opening is what shows
 * of the lamp's recess and face through the cut body (white; the body black); compared with the outlines and with
 * the kit's own masks placed by the same fit (the face's UVs). -> { iou: { left, right }, iouMask, W, H, pictures }
 */
export function measureZone(gl, paint, cut, faces, W = 1600) {
  const view = { r0: -1.1, r1: 1.1, y0: 0.4, y1: 1.0 };
  const H = Math.round((W * (view.y1 - view.y0)) / (view.r1 - view.r0));
  paint.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(paint);
  const cam = new THREE.OrthographicCamera(view.r0, view.r1, view.y1, view.y0, 0.01, 30);
  cam.position.set(box.max.x + 5, 0, 0);
  cam.up.set(0, 1, 0);
  cam.lookAt(box.max.x, 0, 0);
  cam.updateMatrixWorld();
  const scene = new THREE.Scene();
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
  cut.patch(black);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const proxy = (o, m) => {
    const p = new THREE.Mesh(o.geometry, m);
    p.matrixAutoUpdate = false; p.matrix.copy(o.matrixWorld);
    p.matrixWorldAutoUpdate = false; p.matrixWorld.copy(o.matrixWorld);
    scene.add(p);
  };
  const prevInv = cut.uniforms.uZoneInv.value.clone();
  cut.setCar(paint.parent ? paint.parent.matrixWorld : new THREE.Matrix4());
  const rt = new THREE.WebGLRenderTarget(W, H);
  const read = () => {
    const prev = gl.getRenderTarget();
    const pc = gl.getClearColor(new THREE.Color()), pa = gl.getClearAlpha();
    gl.setRenderTarget(rt); gl.setClearColor(0x000000, 1); gl.clear(true, true, true);
    gl.render(scene, cam);
    const px = new Uint8Array(W * H * 4);
    gl.readRenderTargetPixels(rt, 0, 0, W, H, px);
    gl.setRenderTarget(prev); gl.setClearColor(pc, pa);
    const m = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = px[((H - 1 - y) * W + x) * 4] > 127 ? 1 : 0;
    return m;
  };
  // 1. the opening: the recess and the face through the cut body
  paint.traverse((o) => {
    if (!o.isMesh) return;
    if (/^lamp_(face|bowl)_/.test(o.name)) proxy(o, white);
    else if (!isZonePart(o)) proxy(o, black);
  });
  const opening = read();
  // 2. the kit's own masks on the faces (their UVs), nothing else
  scene.clear();
  const kitMats = [];
  for (const f of faces) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uMask: { value: f.mask }, uBox: { value: f.boxUv } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uMask; uniform vec4 uBox; varying vec2 vUv;
        void main() { vec2 t = vec2(mix(uBox.x, uBox.z, vUv.x), mix(uBox.y, uBox.w, vUv.y));   // (v down, glTF)
          gl_FragColor = vec4(vec3(step(0.5, texture2D(uMask, t).r)), 1.0); }`,
      side: THREE.DoubleSide,
    });
    kitMats.push(m);
    proxy(f.mesh, m);
  }
  const kit = read();
  // 3. the outlines themselves, in the same view
  const outline = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = view.r0 + ((x + 0.5) / W) * (view.r1 - view.r0), up = view.y1 - ((y + 0.5) / H) * (view.y1 - view.y0);
    if (cut.outlines.some((o) => inside(o.poly, r, up))) outline[y * W + x] = 1;
  }
  const half = (m, right) => m.map((v, i) => (((i % W) >= W / 2) === right ? v : 0));
  const result = {
    iou: { left: iou(half(opening, false), half(outline, false)), right: iou(half(opening, true), half(outline, true)) },
    iouMask: { left: iou(half(opening, false), half(kit, false)), right: iou(half(opening, true), half(kit, true)) },
    W, H,
  };
  // the overlay: the opening white, the outline's edge green, the kit's mask edge magenta
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H);
  const edge = (m, i) => m[i] && (!m[i - 1] || !m[i + 1] || !m[i - W] || !m[i + W]);
  for (let i = W; i < W * H - W; i++) {
    const o = opening[i] ? 200 : 0;
    let c = [o, o, o];
    if (edge(kit, i)) c = [255, 0, 255];
    if (edge(outline, i)) c = [0, 255, 0];
    img.data.set([...c, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  result.picture = cv.toDataURL('image/png');
  cut.uniforms.uZoneInv.value.copy(prevInv);
  scene.clear(); rt.dispose(); black.dispose(); white.dispose(); kitMats.forEach((m) => m.dispose());
  return result;
}

/** The outline's height (top − bottom) at lateral r, or 0 outside it. */
function heightAt(poly, r) {
  const zs = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ra, za] = poly[j], [rb, zb] = poly[i];
    if ((ra - r) * (rb - r) <= 0 && ra !== rb) zs.push(za + ((zb - za) * (r - ra)) / (rb - ra));
  }
  return zs.length ? Math.max(...zs) - Math.min(...zs) : 0;
}

/**
 * Add-on 4 §0's table, read off the placed outlines (pure): per side, the width and the inner and outer ends as shares
 * of the body's width, the centre's height down the front (roof 0, bumper bottom 1), the aspect, the brow's tilt
 * (deg, the top edge sloping down toward the centre line), and the outer end's height over the inner end's.
 */
export function zoneMeasures(zone) {
  const W = zone.body_width, out = {};
  for (const [side, L] of Object.entries(zone.lamps)) {
    const poly = L.outline;
    const rs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const r0 = Math.min(...rs), r1 = Math.max(...rs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const inner = Math.min(Math.abs(r0), Math.abs(r1)), outer = Math.max(Math.abs(r0), Math.abs(r1));
    const sgn = r0 + r1 > 0 ? 1 : -1;                   // + on the viewer's right
    const w = r1 - r0;
    // the top edge: the outline's highest point in each of 12 columns across its middle, a line through them
    const cols = [];
    for (let k = 2; k <= 9; k++) {
      const r = r0 + (w * k) / 11;
      let top = -Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ra, za] = poly[j], [rb, zb] = poly[i];
        if ((ra - r) * (rb - r) <= 0 && ra !== rb) top = Math.max(top, za + ((zb - za) * (r - ra)) / (rb - ra));
      }
      cols.push([Math.abs(r), top]);
    }
    const n = cols.length, mx = cols.reduce((s, c) => s + c[0], 0) / n, my = cols.reduce((s, c) => s + c[1], 0) / n;
    const k = cols.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / cols.reduce((s, [x]) => s + (x - mx) ** 2, 0);
    const at = (u) => heightAt(poly, sgn > 0 ? r0 + u * w : r1 - u * w);   // u from the inner end out
    out[side] = {
      width: w / W, inner: inner / W, outerGap: (W / 2 - outer) / W,
      centre: (zone.roof - (z0 + z1) / 2) / (zone.roof - zone.bumper_bottom),
      aspect: w / (z1 - z0), brow: (Math.atan(k) * 180) / Math.PI, outerOverInner: at(0.9) / Math.max(1e-6, at(0.1)),
    };
  }
  return out;
}
