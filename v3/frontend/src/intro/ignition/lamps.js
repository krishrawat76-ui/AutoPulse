// The ignition intro's eyes (spec 5A §5), on the painted car: one light plane per headlamp, just in front of the car's
// own lens, drawn by one shader in the mockup lamp's units (docs/intro-ref/ignition-mockup.dc.html). The rig follows
// the model's lens (lensfit.js): its brow, its bottom edge, and two halo rings centred between them, sized so the
// lens cuts only their tops and bottoms.
//   - unlit (§3): grey rings at 0.09, the strip at 0.07, the brow line, a highlight along the lens top, pin-points and
//     dome highlights on the projectors;
//   - lit (§5): per guide a near-white core, a saturated tube and a soft bloom (the rings, the bottom strip and the
//     LED brow along the top); a coloured wash inside the lens (brightest along the bottom), faint fluting and a ring
//     reflection in the cover; inside the lamp, where the light is made, a white-hot projector lens in each ring, its
//     faceted reflector bowl and the LEDs as discrete points; the glare streak;
//   - the lid: an upper eyelid parallel to the lens brow (mirrored on the right lamp), feathered, applied to every lit
//     layer in the shader, so the bloom pass (threshold 1) only ever sees the uncovered light;
//   - the light is drawn only on the model's own lens and housing (stencil), and outside them only a halo at 3 % of
//     the lamp's brightness;
//   - the light leaving each lens: a soft cone forward and a little down through the mist, on with the beams.
// Lamps the model doesn't name (or doesn't have) get the same rig at a place derived from the car's box.
//
// createLamps({ paint, centre, fwd, width, height, length }) -> { group, update(t, colors, reduced), onScreen(camera,
//   W, H), dispose() }. t = seconds since the eyes started opening (< 0: shut, unlit).
import * as THREE from 'three';
import { beamAt, flareAt, lidAt, lidOffset, litAt, swellAt } from './lid.js';
import { fitLens } from './lensfit.js';

const LAMP = /^(light_front_|headlights?-frame)/;
/** The mockup lens's box (its units are the rig's) and the light plane around it. */
const LENS = { x0: 62, x1: 331, y0: 231, y1: 327 };
const CX = (LENS.x0 + LENS.x1) / 2, CY = (LENS.y0 + LENS.y1) / 2;
const HALF_W = 260, HALF_H = 140;
/** The mockup's lens, for a lamp without usable meshes: brow, bottom, rings (x, y, r). */
const MOCKUP_FIT = { x0: 62, x1: 331, top: [83, 233, 318, 284], bot: [92, 301, 311, 326], h: 90,
  rings: [{ x: 134, y: 274, r: 45 }, { x: 256, y: 295, r: 51 }] };
/** The right eye opens 30 ms after the left (spec §5: "if it looks more alive"). */
const RIGHT_LAG = 0.03;
/** The halo outside the lamp, as a share of the lamp's own brightness (Krish: about 3 %). */
const HALO = 0.03;

const vertexShader = /* glsl */ `
uniform float uMirror;
varying vec2 vP;
void main() {
  // the rig's coordinates: x along the lens from its outer end, y down
  vP = vec2(${CX.toFixed(1)} + (uv.x - 0.5) * ${(2 * HALF_W).toFixed(1)} * uMirror, ${CY.toFixed(1)} - (uv.y - 0.5) * ${(2 * HALF_H).toFixed(1)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// shared by the lamp and its halo: the fitted lens and the lid
const common = /* glsl */ `
uniform vec3 uCore, uTube, uBloom;
uniform vec3 uR1, uR2;          // the rings: x, y, r
uniform vec4 uTop, uBot;        // the lens brow and bottom edge: x0, y0, x1, y1
uniform vec2 uX;                // the lens's x range
uniform float uH;               // the lens's height
uniform float uOn, uLit, uSwell, uOffset, uFeather;
varying vec2 vP;
float lineY(vec4 L, float x) { return L.y + (x - L.x) * (L.w - L.y) / (L.z - L.x); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float band(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.55, w * 0.5 + 0.55, d); }
float soft(float d, float sigma) { return exp(-(d * d) / (2.0 * sigma * sigma)); }
// the lid: its edge runs parallel to the brow; uOffset is in the mockup's units (its lens was 96 tall)
float lidAt(vec2 p) {
  float k = uH / 96.0;
  float edge = lineY(uTop, p.x) + uOffset * k;
  return smoothstep(edge - uFeather * k, edge + uFeather * k, p.y);
}`;

const fragmentShader = /* glsl */ `
${common}
uniform float uFlareA, uFlareSx;

void main() {
  vec2 p = vP;
  float W = uX.y - uX.x;
  float topY = lineY(uTop, p.x), botY = lineY(uBot, p.x);
  // the lens's interior (the stencil is its true outline; this softens the wash towards its edges)
  float inLens = smoothstep(-1.5, 1.5, p.y - topY) * smoothstep(-1.5, 1.5, botY - p.y) * smoothstep(-2.0, 2.0, p.x - uX.x) * smoothstep(-2.0, 2.0, uX.y - p.x);
  float sy = clamp((p.y - topY) / max(botY - topY, 1.0), 0.0, 1.0);

  vec2 c1 = uR1.xy, c2 = uR2.xy;
  float R1 = uR1.z, R2 = uR2.z;
  float l1 = length(p - c1), l2 = length(p - c2);
  float d1 = abs(l1 - R1), d2 = abs(l2 - R2);
  float dr = min(d1, d2);
  // the strip along the bottom edge and the LED brow along the top, inset from the edges
  vec2 sa = vec2(uX.x + 0.1 * W, 0.0), sb = vec2(uX.y - 0.06 * W, 0.0);
  sa.y = lineY(uBot, sa.x) - 0.13 * uH; sb.y = lineY(uBot, sb.x) - 0.13 * uH;
  vec2 ba = vec2(uX.x + 0.12 * W, 0.0), bb = vec2(uX.y - 0.08 * W, 0.0);
  ba.y = lineY(uTop, ba.x) + 0.11 * uH; bb.y = lineY(uTop, bb.x) + 0.11 * uH;
  float ds = sdSeg(p, sa, sb), db = sdSeg(p, ba, bb);
  float ss = clamp(dot(p - sa, sb - sa) / dot(sb - sa, sb - sa), 0.0, 1.0);
  float sbw = clamp(dot(p - ba, bb - ba) / dot(bb - ba, bb - ba), 0.0, 1.0);
  float pr1 = 0.29 * R1, pr2 = 0.29 * R2;   // the projector lenses

  // ---- unlit: light catching the dark lamp (always there, under the lit layers)
  vec3 grey = vec3(0.82, 0.84, 0.88);
  vec3 col = grey * inLens * (0.09 * band(dr, 2.4) + 0.07 * band(ds, 2.0) + 0.05 * band(db, 1.6));
  float pin = max(1.0 - smoothstep(1.2, 2.4, length(p - c1 + 0.1 * R1)), 1.0 - smoothstep(1.3, 2.6, length(p - c2 + 0.1 * R2)));
  col += vec3(0.32) * pin;
  // a crescent of the room on each projector's dome
  float dome = max(soft(length((p - c1 + vec2(0.1, 0.13) * R1) * vec2(1.0, 1.8)), 0.07 * R1), soft(length((p - c2 + vec2(0.1, 0.13) * R2) * vec2(1.0, 1.8)), 0.07 * R2));
  col += vec3(0.05) * dome;
  float proj = max(1.0 - smoothstep(pr1 - 1.5, pr1, l1), 1.0 - smoothstep(pr2 - 1.5, pr2, l2));
  col += vec3(0.022, 0.023, 0.027) * proj;
  vec2 ta = vec2(uX.x + 0.08 * W, lineY(uTop, uX.x + 0.08 * W) + 0.04 * uH), tb = vec2(uX.x + 0.82 * W, lineY(uTop, uX.x + 0.82 * W) + 0.04 * uH);
  float tk = clamp(dot(p - ta, tb - ta) / dot(tb - ta, tb - ta), 0.0, 1.0);
  col += vec3(1.0) * band(sdSeg(p, ta, tb), 1.4) * (tk < 0.35 ? tk / 0.35 : 1.0 - (tk - 0.35) / 0.65) * 0.2;
  col *= 1.0 - 0.85 * uOn;                              // the lit layers take over

  // ---- lit, under the lid
  float lid = lidAt(p);
  float k = lid * uOn * uLit * uSwell;
  if (k > 0.0005) {
    float g1 = clamp(((p.x - c1.x) + (p.y - c1.y)) / (4.0 * R1) + 0.5, 0.0, 1.0);
    float g2 = clamp(((p.x - c2.x) + (p.y - c2.y)) / (4.0 * R2) + 0.5, 0.0, 1.0);
    float core = max(band(d1, 1.2) * mix(0.5, 1.0, g1), band(d2, 1.2) * mix(0.5, 1.0, g2)) + 0.9 * band(ds, 1.1) + 0.75 * band(db, 1.0);
    float tube = max(max(band(dr, 3.2), band(ds, 3.0)), 0.8 * band(db, 2.4));
    float bloom = 0.75 * max(max(soft(dr, 2.8), soft(ds, 2.8)), 0.8 * soft(db, 2.4));
    float wash = 0.42 * max(1.0 - smoothstep(0.0, 1.3 * R1, l1), 1.0 - smoothstep(0.0, 1.3 * R2, l2));
    float stripA = sy < 0.72 ? 0.16 * sy / 0.72 : mix(0.16, 0.5, (sy - 0.72) / 0.28);
    vec3 stripC = sy < 0.72 ? uBloom : mix(uBloom, uTube, (sy - 0.72) / 0.28);
    float fluting = 0.05 * (0.5 + 0.5 * sin(p.y * 1.1)) * (1.0 - sy);
    float refl = 0.2 * max(soft(abs(length(p - c1 - 5.0) - R1), 1.4), soft(abs(length(p - c2 - 5.0) - R2), 1.4));
    // the guides are cut by the lens's brow and bottom: ")(" arcs, as in ref 01
    vec3 lit = inLens * (uCore * core * 4.2 + uTube * tube * 2.4 + uBloom * bloom * 0.9
             + uBloom * (wash + fluting) * 1.4 + stripC * stripA * 1.4 + uTube * refl * 1.6);
    // inside the lamp: the projectors (white-hot centre, thin rim), the reflector bowls with their facets, the LEDs
    float hot = max(soft(l1, 0.07 * R1), soft(l2, 0.07 * R2));
    float prRim = max(band(abs(l1 - pr1), 1.2), band(abs(l2 - pr2), 1.2));
    float a1 = atan(p.y - c1.y, p.x - c1.x), a2 = atan(p.y - c2.y, p.x - c2.x);
    float bowl1 = smoothstep(pr1 - 0.5, pr1 + 0.5, l1) * (1.0 - smoothstep(pr1, R1 - 3.0, l1)) * (0.7 + 0.3 * cos(a1 * 12.0));
    float bowl2 = smoothstep(pr2 - 0.5, pr2 + 0.5, l2) * (1.0 - smoothstep(pr2, R2 - 3.0, l2)) * (0.7 + 0.3 * cos(a2 * 12.0));
    float led = band(ds, 2.4) * pow(0.5 + 0.5 * cos(6.28318 * ss * 18.0), 6.0) + band(db, 2.0) * pow(0.5 + 0.5 * cos(6.28318 * sbw * 22.0), 6.0);
    float domeLit = max(soft(length((p - c1 + vec2(0.1, 0.13) * R1) * vec2(1.0, 1.8)), 0.06 * R1), soft(length((p - c2 + vec2(0.1, 0.13) * R2) * vec2(1.0, 1.8)), 0.06 * R2));
    lit += uCore * hot * 5.0 + uTube * prRim * 1.6 + uBloom * max(bowl1, bowl2) * 0.35 + uCore * led * 2.5 + uCore * domeLit * 0.8;
    col += lit * k;
  }

  // ---- the glare: a thin anamorphic streak in the tube colour across the lamp, along its lower third
  if (uFlareA > 0.001) {
    float fy = mix(lineY(uTop, p.x), lineY(uBot, p.x), 0.66);
    float dy = abs(p.y - fy);
    float fx = abs(p.x - 0.5 * (uX.x + uX.y)) / (0.78 * W * max(uFlareSx, 0.001));
    col += (uTube * band(dy, 2.0) * 2.6 + uBloom * soft(dy, 7.0) * 0.55) * max(0.0, 1.0 - fx) * uFlareA * lid;
  }
  gl_FragColor = vec4(col, 0.0);
}`;

// Outside the model's lamp only (stencil): a faint halo, 3 % of the lamp's brightness, falling off from the lens.
const haloShader = /* glsl */ `
${common}
uniform float uHalo;
void main() {
  vec2 p = vP;
  float topY = lineY(uTop, p.x), botY = lineY(uBot, p.x);
  float d = max(max(topY - p.y, p.y - botY), max(uX.x - p.x, p.x - uX.y));     // how far outside the lens
  vec2 q = vec2(clamp(p.x, uX.x, uX.y), clamp(p.y, topY, botY));                // the nearest lens point, for the lid
  float k = lidAt(q) * uOn * uLit * uSwell;
  float g = exp(-max(d, 0.0) / (0.22 * uH));
  gl_FragColor = vec4((uTube * 2.4 + uCore) * uHalo * g * k, 0.0);
}`;

// The light leaving each lens (Krish, after phase 2): an open cone from the lens, forward and a little down, drawn
// additively as a soft sheet. Brightest where the eye looks through it (facing ratio), falling off with distance,
// broken up by the mist flowing sideways, and gone below the floor. Not raymarching (spec §8).
const BEAM_LEN = 3.2, BEAM_SPREAD = (11 * Math.PI) / 180, BEAM_DIP = (7 * Math.PI) / 180;
const beamVertex = /* glsl */ `
varying float vT;
varying vec3 vWorld, vNormal;
void main() {
  vT = clamp(-position.y / ${BEAM_LEN.toFixed(1)}, 0.0, 1.0);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const beamFragment = /* glsl */ `
uniform vec3 uBloom;
uniform float uOn, uTime;
varying float vT;
varying vec3 vWorld, vNormal;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  if (uOn < 0.001) discard;
  vec3 v = normalize(cameraPosition - vWorld);
  float facing = abs(dot(normalize(vNormal), v));
  float fall = pow(max(1.0 - vT, 0.0), 2.6) * smoothstep(0.0, 0.05, vT);   // max: pow of a negative is NaN, and bloom spreads NaN over the frame
  vec2 q = vWorld.xz * 1.3 + vec2(uTime * 0.09, 0.0);
  float mist = 0.55 + 0.45 * (0.6 * noise(q) + 0.4 * noise(q * 2.7 + 3.1));
  float floorFade = smoothstep(0.0, 0.35, vWorld.y);
  gl_FragColor = vec4(uBloom * pow(facing, 1.4) * fall * mist * floorFade * uOn * 0.3, 0.0);
}`;

/** The model's lens and housing meshes write 1 to the stencil buffer (scene.js); the light planes draw only there. */
export const LAMP_STENCIL = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
};
const stencilTest = (func) => ({
  stencilWrite: true, stencilRef: 1, stencilFunc: func, stencilWriteMask: 0x00,
  stencilZPass: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
});
const ADDITIVE = {
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/** The extent [lo, hi] of a box along a unit axis. */
function extent(box, axis) {
  const c = box.getCenter(new THREE.Vector3());
  const h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const m = c.dot(axis);
  const e = Math.abs(axis.x) * h.x + Math.abs(axis.y) * h.y + Math.abs(axis.z) * h.z;
  return [m - e, m + e];
}

/**
 * Where each headlamp is: { side: -1 (screen left) | 1, r: centre along `right`, w: width, y, h, front, meshes } in
 * world units. The model's lamp meshes in the front of the car, without the low fog lamps; one mesh that spans both
 * lamps (the pickup) is split down the middle; a missing side mirrors the other; no lamps at all: a place from the box.
 */
export function findLamps(paint, { centre, fwd, right, width, height, length }) {
  const c0 = centre.dot(right), f0 = centre.dot(fwd);
  const parts = [];
  paint.updateMatrixWorld(true);
  paint.traverse((o) => {
    if (!o.isMesh || !(LAMP.test(o.name ?? '') || LAMP.test(o.parent?.name ?? ''))) return;
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return;
    const [, f2] = extent(box, fwd);
    if (f2 < f0 + 0.25 * length) return;                // the rear lamps, or something mid-car
    const [r1, r2] = extent(box, right);
    parts.push({ o, r1: r1 - c0, r2: r2 - c0, y1: box.min.y, y2: box.max.y, front: f2 });
  });
  const top = Math.max(-Infinity, ...parts.map((p) => (p.y1 + p.y2) / 2));
  const lamps = { [-1]: null, [1]: null };
  const add = (side, p, r1, r2) => {
    const L = lamps[side];
    if (!L) { lamps[side] = { r1, r2, y1: p.y1, y2: p.y2, front: p.front, meshes: [p.o] }; return; }
    L.r1 = Math.min(L.r1, r1); L.r2 = Math.max(L.r2, r2);
    L.y1 = Math.min(L.y1, p.y1); L.y2 = Math.max(L.y2, p.y2); L.front = Math.max(L.front, p.front);
    L.meshes.push(p.o);
  };
  for (const p of parts) {
    if ((p.y1 + p.y2) / 2 < top - 0.2 * height) continue;   // fog lamps, low in the bumper
    const mid = 0.04 * width;
    if (p.r1 < -mid && p.r2 > mid) {                        // one mesh across the front: split it
      add(-1, p, p.r1, -mid); add(1, p, mid, p.r2);
    } else add(p.r1 + p.r2 < 0 ? -1 : 1, p, p.r1, p.r2);
  }
  const mirror = (L) => ({ ...L, r1: -L.r2, r2: -L.r1, meshes: [] });
  if (!lamps[-1] && lamps[1]) lamps[-1] = mirror(lamps[1]);
  if (!lamps[1] && lamps[-1]) lamps[1] = mirror(lamps[-1]);
  if (!lamps[-1]) {
    const y = 0.6 * height, w = 0.17 * width;
    const front = f0 + 0.48 * length;
    lamps[1] = { r1: 0.3 * width - w / 2, r2: 0.3 * width + w / 2, y1: y - 0.04 * height, y2: y + 0.04 * height, front, meshes: [] };
    lamps[-1] = mirror(lamps[1]);
  }
  return [-1, 1].map((side) => {
    const L = lamps[side];
    return { side, r: c0 + (L.r1 + L.r2) / 2, w: L.r2 - L.r1, y: (L.y1 + L.y2) / 2, h: L.y2 - L.y1, front: L.front, meshes: L.meshes, c0 };
  });
}

/**
 * The lamp's lens vertices on the lamp plane, in the rig's units (x from the outer end inwards, y down). The lens and
 * its insides (light_front_*), not the housing around them, which is taller: the rings must be cut by the lens.
 */
function projectLamp(L, right, px, maxPoints = 6000) {
  const xy = [];
  const v = new THREE.Vector3();
  const mir = L.side < 0 ? 1 : -1;
  const lens = L.meshes.filter((o) => /^light_front_/.test(o.name ?? '') || /^light_front_/.test(o.parent?.name ?? ''));
  for (const o of lens.length ? lens : L.meshes) {
    const pos = o.geometry?.attributes?.position;
    if (!pos) continue;
    const every = Math.max(1, Math.floor(pos.count / maxPoints));
    for (let i = 0; i < pos.count; i += every) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const r = v.dot(right);
      if (Math.sign(r - L.c0) !== L.side) continue;       // a mesh across both lamps: only this lamp's half
      xy.push(CX + ((r - L.r) / px) * mir, CY - (v.y - L.y) / px);
    }
  }
  return xy;
}

export function createLamps({ paint, centre, fwd, width, height, length }) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();   // screen right, head-on
  const found = findLamps(paint, { centre, fwd, right, width, height, length });
  const group = new THREE.Group();
  group.name = 'ignition-lamps';
  const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
  const mats = [];
  const geoms = [];
  const fits = [];
  const eyes = found.map((L) => {
    const px = L.w / (LENS.x1 - LENS.x0);
    const fit = fitLens(projectLamp(L, right, px)) ?? MOCKUP_FIT;
    fits.push(fit);
    const lensUniforms = () => ({
      uMirror: { value: L.side < 0 ? 1 : -1 },
      uCore: { value: new THREE.Color() }, uTube: { value: new THREE.Color() }, uBloom: { value: new THREE.Color() },
      uR1: { value: new THREE.Vector3(fit.rings[0].x, fit.rings[0].y, fit.rings[0].r) },
      uR2: { value: new THREE.Vector3(fit.rings[1].x, fit.rings[1].y, fit.rings[1].r) },
      uTop: { value: new THREE.Vector4(...fit.top) }, uBot: { value: new THREE.Vector4(...fit.bot) },
      uX: { value: new THREE.Vector2(fit.x0, fit.x1) }, uH: { value: fit.h },
      uOn: { value: 0 }, uLit: { value: 0.86 }, uSwell: { value: 1 }, uOffset: { value: 84 }, uFeather: { value: 9 },
    });
    const g = new THREE.PlaneGeometry(2 * HALF_W * px, 2 * HALF_H * px);
    const m = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { ...lensUniforms(), uFlareA: { value: 0 }, uFlareSx: { value: 0 } },
      ...ADDITIVE,
      ...stencilTest(THREE.EqualStencilFunc),              // only on the model's own headlamp: no bleed past it
    });
    const hm = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: haloShader,
      uniforms: { ...lensUniforms(), uHalo: { value: HALO } },
      ...ADDITIVE,
      ...stencilTest(THREE.NotEqualStencilFunc),           // only around it: the faint halo
    });
    const pos = new THREE.Vector3().addScaledVector(right, L.r).addScaledVector(up, L.y).addScaledVector(fwd, L.front + 0.004);
    const plane = (mat, name, order) => {
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = name;
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.position.copy(pos);                             // just in front of the lamp's glass
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    plane(m, `ignition-eye-${L.side < 0 ? 'l' : 'r'}`, 10);
    plane(hm, `ignition-halo-${L.side < 0 ? 'l' : 'r'}`, 10);
    mats.push(m, hm); geoms.push(g);

    // the light leaving the lens: apex on the lens, opening forward and a little down
    const cg = new THREE.ConeGeometry(BEAM_LEN * Math.tan(BEAM_SPREAD), BEAM_LEN, 48, 1, true).translate(0, -BEAM_LEN / 2, 0);
    const cm = new THREE.ShaderMaterial({
      vertexShader: beamVertex, fragmentShader: beamFragment,
      uniforms: { uBloom: { value: new THREE.Color() }, uOn: { value: 0 }, uTime: { value: 0 } },
      ...ADDITIVE, side: THREE.DoubleSide,
    });
    const cone = new THREE.Mesh(cg, cm);
    cone.name = `ignition-beam-${L.side < 0 ? 'l' : 'r'}`;
    const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    cone.position.copy(pos).addScaledVector(fwd, 0.01);
    cone.renderOrder = 11;
    cone.frustumCulled = false;
    group.add(cone);
    mats.push(cm); geoms.push(cg);
    return { L, lamp: [m, hm], cm, pos };
  });
  if (import.meta.env?.DEV) {
    console.info('[ignition] lamps:', found.map((L, i) => {
      const f = fits[i];
      return `${L.side < 0 ? 'left' : 'right'} ${L.w.toFixed(3)} x ${L.h.toFixed(3)} m, lens ${(f.x1 - f.x0).toFixed(0)} x ${f.h.toFixed(0)}, rings r ${f.rings.map((r) => r.r.toFixed(0)).join('/')}${f === MOCKUP_FIT ? ' (mockup)' : ''}`;
    }).join('; '));
  }

  const lin = { core: new THREE.Color(), tube: new THREE.Color(), bloom: new THREE.Color() };
  let key = '';
  /** t: seconds since the eyes started opening (< 0 or null: unlit). */
  function update(t, colors, reduced = false) {
    const c = colors ?? { core: '#FFFFFF', tube: '#E6EEFF', bloom: '#C9DBFF' };
    const k = `${c.core}${c.tube}${c.bloom}`;
    if (k !== key) { key = k; lin.core.set(c.core); lin.tube.set(c.tube); lin.bloom.set(c.bloom); }
    for (const e of eyes) {
      const b = e.cm.uniforms;
      b.uBloom.value.copy(lin.bloom);
      b.uTime.value = performance.now() / 1000;
      const te = e.L.side > 0 ? t - RIGHT_LAG : t;
      const f = t != null && t >= 0 && !reduced ? flareAt(te) : null;
      b.uOn.value = t == null || t < 0 ? 0 : reduced ? Math.min(1, t / 0.3) : beamAt(t);
      for (const mat of e.lamp) {
        const u = mat.uniforms;
        u.uCore.value.copy(lin.core); u.uTube.value.copy(lin.tube); u.uBloom.value.copy(lin.bloom);
        if (t == null || t < 0) { u.uOn.value = 0; u.uOffset.value = 84; if (u.uFlareA) u.uFlareA.value = 0; continue; }
        if (reduced) {                                     // no blink: the eyes fade on in 0.3 s, already narrowed
          u.uOn.value = Math.min(1, t / 0.3); u.uOffset.value = lidOffset(0.95); u.uLit.value = 1; u.uSwell.value = 1;
          if (u.uFlareA) { u.uFlareA.value = 0.3 * u.uOn.value; u.uFlareSx.value = 0.85; }
          continue;
        }
        u.uOn.value = 1;
        u.uOffset.value = lidOffset(lidAt(te));
        u.uLit.value = litAt(te);
        u.uSwell.value = swellAt(te);
        if (u.uFlareA) { u.uFlareA.value = f.a; u.uFlareSx.value = f.sx; }
      }
    }
  }

  const v = new THREE.Vector3();
  /** Each lamp's centre on screen in CSS px, and the car's width there (for the DOM beams and floor spill). */
  function onScreen(camera, W, H) {
    const at = (p) => { v.copy(p).project(camera); return { x: (v.x + 1) * W / 2, y: (1 - v.y) * H / 2 }; };
    const a = at(new THREE.Vector3().copy(centre).addScaledVector(right, -width / 2));
    const b = at(new THREE.Vector3().copy(centre).addScaledVector(right, width / 2));
    return { lamps: eyes.map((e) => at(e.pos)), carW: Math.abs(b.x - a.x) };
  }

  function dispose() {
    mats.forEach((m) => m.dispose());
    geoms.forEach((g) => g.dispose());
    group.removeFromParent();
  }
  return { group, update, onScreen, dispose };
}
