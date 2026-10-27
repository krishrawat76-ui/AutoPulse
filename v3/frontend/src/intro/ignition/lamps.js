// The ignition intro's eyes (spec 5A §5), on the painted car: one light plane per headlamp, laid on the front of the
// car's own lens meshes and drawn by one shader in the mockup lamp's own units (docs/intro-ref/ignition-mockup.dc.html:
// the swept lens path, the two halo rings centred at (134, 274) and (256, 295), the strip along the lens bottom).
//   - unlit (§3): grey rings at 0.09, the strip at 0.07, a highlight along the lens top, pin-points on the projectors;
//   - lit (§5): per guide a near-white core, a saturated tube and a soft bloom, clipped to the lens so only the ")("
//     side arcs show, a coloured wash inside the lens (brightest along the bottom), a faint ring reflection in the
//     cover, the soft veil around the lamp, and the glare streak; inside the lamp, where the light is made, a
//     white-hot projector lens in each ring, its reflector bowl and the strip's discrete LEDs;
//   - the light leaving each lens: a soft cone forward and a little down through the mist, on with the beams;
//   - the lid: an upper eyelid whose edge runs along the lens brow (~12 deg, mirrored on the right lamp), feathered,
//     applied to every lit layer in the shader, so the bloom pass (threshold 1) only ever sees the uncovered light.
// Lamps the model doesn't name (or doesn't have) get the same rig at a place derived from the car's box.
//
// createLamps({ paint, centre, fwd, width, height, length }) -> { group, update(t, colors, reduced), onScreen(camera,
//   W, H), dispose() }. t = seconds since the eyes started opening (< 0: shut, unlit).
import * as THREE from 'three';
import { beamAt, flareAt, lidAt, lidOffset, litAt, swellAt } from './lid.js';

const LAMP = /^(light_front_|headlights?-frame)/;
/** The mockup lens's box and the light plane around it, in mockup units. */
const LENS = { x0: 62, x1: 331, y0: 231, y1: 327 };
const CX = (LENS.x0 + LENS.x1) / 2, CY = (LENS.y0 + LENS.y1) / 2;
const HALF_W = 260, HALF_H = 140;
/** The right eye opens 30 ms after the left (spec §5: "if it looks more alive"). */
const RIGHT_LAG = 0.03;

const vertexShader = /* glsl */ `
uniform float uMirror;
varying vec2 vP;
void main() {
  // the mockup lamp's coordinates: x along the lens from its outer corner, y down
  vP = vec2(${CX.toFixed(1)} + (uv.x - 0.5) * ${(2 * HALF_W).toFixed(1)} * uMirror, ${CY.toFixed(1)} - (uv.y - 0.5) * ${(2 * HALF_H).toFixed(1)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform vec3 uCore, uTube, uBloom;
uniform float uOn, uLit, uSwell, uOffset, uFeather, uFlareA, uFlareSx;
varying vec2 vP;
#define R1 45.0
#define R2 51.0

float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// the lens path, its quadratic corners split at their midpoints; negative inside
float sdLens(vec2 p) {
  vec2 v[12];
  v[0] = vec2(66.0, 238.0);  v[1] = vec2(72.3, 233.3); v[2] = vec2(83.0, 233.0);   v[3] = vec2(318.0, 284.0);
  v[4] = vec2(327.5, 290.0); v[5] = vec2(330.0, 300.0); v[6] = vec2(326.0, 318.0); v[7] = vec2(320.8, 324.5);
  v[8] = vec2(311.0, 326.0); v[9] = vec2(92.0, 301.0);  v[10] = vec2(71.5, 293.8); v[11] = vec2(62.0, 280.0);
  float d = dot(p - v[0], p - v[0]);
  float s = 1.0;
  for (int i = 0, j = 11; i < 12; j = i, i++) {
    vec2 e = v[j] - v[i];
    vec2 w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s *= -1.0;
  }
  return s * sqrt(d);
}
float band(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.55, w * 0.5 + 0.55, d); }
float soft(float d, float sigma) { return exp(-(d * d) / (2.0 * sigma * sigma)); }

void main() {
  vec2 p = vP;
  // the mockup's rings (r 38 / 44) grown so the lens cuts their tops and bottoms as in ref 01: ")(" arcs, not donuts
  vec2 c1 = vec2(134.0, 274.0), c2 = vec2(256.0, 295.0);
  float l1 = length(p - c1), l2 = length(p - c2);
  float d1 = abs(l1 - R1), d2 = abs(l2 - R2);
  float dr = min(d1, d2);
  float ds = sdSeg(p, vec2(92.0, 299.5), vec2(311.0, 324.5));
  float sd = sdLens(p);
  float clip = 1.0 - smoothstep(-0.7, 0.7, sd);

  // ---- unlit: light catching the dark lamp (always there, under the lit layers)
  vec3 grey = vec3(0.82, 0.84, 0.88);
  vec3 col = grey * clip * (0.09 * band(dr, 2.4) + 0.07 * band(ds, 2.0));
  float pin = max(1.0 - smoothstep(1.2, 2.4, length(p - vec2(130.0, 270.0))), 1.0 - smoothstep(1.3, 2.6, length(p - vec2(251.0, 290.0))));
  col += vec3(0.32) * pin;
  float proj = max(1.0 - smoothstep(11.0, 13.0, length(p - c1)), 1.0 - smoothstep(12.0, 14.0, length(p - c2)));
  col += vec3(0.022, 0.023, 0.027) * proj;
  vec2 ta = vec2(84.0, 236.0), tb = vec2(300.0, 282.0);
  float tk = clamp(dot(p - ta, tb - ta) / dot(tb - ta, tb - ta), 0.0, 1.0);
  float topLine = band(sdSeg(p, ta, tb), 1.4) * (tk < 0.35 ? tk / 0.35 : 1.0 - (tk - 0.35) / 0.65) * 0.2;
  col += vec3(1.0) * topLine;
  col *= 1.0 - 0.85 * uOn;                              // the lit layers take over

  // ---- lit, under the lid
  float edge = 202.0 + (p.x + 60.0) * (113.0 / 520.0) + uOffset;
  float lid = smoothstep(edge - uFeather, edge + uFeather, p.y);
  float k = lid * uOn * uLit * uSwell;
  if (k > 0.0005) {
    float g1 = clamp(((p.x - c1.x) + (p.y - c1.y)) / (4.0 * R1) + 0.5, 0.0, 1.0);
    float g2 = clamp(((p.x - c2.x) + (p.y - c2.y)) / (4.0 * R2) + 0.5, 0.0, 1.0);
    float core = max(band(d1, 1.2) * mix(0.5, 1.0, g1), band(d2, 1.2) * mix(0.5, 1.0, g2)) + 0.9 * band(ds, 1.1);
    float tube = max(band(dr, 3.2), band(ds, 3.0));
    float bloom = 0.75 * max(soft(dr, 2.8), soft(ds, 2.8));
    float wash = 0.42 * max(1.0 - smoothstep(0.0, 58.0, l1), 1.0 - smoothstep(0.0, 66.0, l2));
    float sy = clamp((p.y - ${LENS.y0.toFixed(1)}) / ${(LENS.y1 - LENS.y0).toFixed(1)}, 0.0, 1.0);
    float stripA = sy < 0.72 ? 0.16 * sy / 0.72 : mix(0.16, 0.5, (sy - 0.72) / 0.28);
    vec3 stripC = sy < 0.72 ? uBloom : mix(uBloom, uTube, (sy - 0.72) / 0.28);
    float refl = 0.2 * max(soft(abs(length(p - c1 - 5.0) - R1), 1.4), soft(abs(length(p - c2 - 5.0) - R2), 1.4));
    vec3 lit = clip * (uCore * core * 4.2 + uTube * tube * 2.4 + uBloom * bloom * 0.9 + uBloom * wash * 1.4 + stripC * stripA * 1.4 + uTube * refl * 1.6);
    // inside the lamp, where the light is made: a projector lens in each ring (white-hot at its centre, a thin rim),
    // the reflector bowl around it, and the strip's LEDs as discrete points along the guide
    float hot = max(soft(l1, 3.2), soft(l2, 3.4));
    float prRim = max(band(abs(l1 - 13.0), 1.2), band(abs(l2 - 14.0), 1.2));
    float bowl = max(smoothstep(12.5, 13.5, l1) * (1.0 - smoothstep(13.0, R1 - 3.0, l1)),
                     smoothstep(13.5, 14.5, l2) * (1.0 - smoothstep(14.0, R2 - 3.0, l2)));
    vec2 sa = vec2(92.0, 299.5), sb = vec2(311.0, 324.5);
    float ss = clamp(dot(p - sa, sb - sa) / dot(sb - sa, sb - sa), 0.0, 1.0);
    float led = band(ds, 2.4) * pow(0.5 + 0.5 * cos(6.28318 * ss * 18.0), 6.0);
    lit += clip * (uCore * hot * 5.0 + uTube * prRim * 1.6 + uBloom * bowl * 0.35 + uCore * led * 2.5);
    // outside the lens: the soft veil (blurred lens and rings), kept close to the lamp
    float veil = 0.4 * (0.35 * (1.0 - smoothstep(-18.0, 18.0, sd)) + 0.4 * soft(dr, 10.0) * clip);
    lit += uBloom * veil * 0.6;
    col += lit * k;
  }

  // ---- the glare: a thin anamorphic streak in the tube colour across the lamp
  if (uFlareA > 0.001) {
    float dy = abs(p.y - 296.0);
    float fx = abs(p.x - ${CX.toFixed(1)}) / (205.0 * max(uFlareSx, 0.001));
    float along = max(0.0, 1.0 - fx);
    col += (uTube * band(dy, 2.0) * 2.6 + uBloom * soft(dy, 7.0) * 0.55) * along * uFlareA * lid;
  }
  gl_FragColor = vec4(col, 0.0);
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
const IN_LAMP = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilWriteMask: 0x00,
  stencilZPass: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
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
 * Where each headlamp is: { side: -1 (screen left) | 1, r: centre along `right`, w: width, y, h, front } in world
 * units. The model's lamp meshes in the front of the car, without the low fog lamps; one mesh that spans both lamps
 * (the pickup) is split down the middle; a missing side mirrors the other; no lamps at all: a place from the box.
 */
export function findLamps(paint, { centre, fwd, right, width, height, length }) {
  const c0 = centre.dot(right), f0 = centre.dot(fwd);
  const parts = [];
  paint.updateMatrixWorld(true);
  paint.traverse((o) => {
    if (!o.isMesh || !(LAMP.test(o.name ?? '') || LAMP.test(o.parent?.name ?? ''))) return;
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return;
    const [f1, f2] = extent(box, fwd);
    if (f2 < f0 + 0.25 * length) return;                // the rear lamps, or something mid-car
    const [r1, r2] = extent(box, right);
    parts.push({ r1: r1 - c0, r2: r2 - c0, y1: box.min.y, y2: box.max.y, front: f2 });
  });
  const top = Math.max(-Infinity, ...parts.map((p) => (p.y1 + p.y2) / 2));
  const lamps = { [-1]: null, [1]: null };
  const add = (side, p, r1, r2) => {
    const L = lamps[side];
    if (!L) { lamps[side] = { r1, r2, y1: p.y1, y2: p.y2, front: p.front }; return; }
    L.r1 = Math.min(L.r1, r1); L.r2 = Math.max(L.r2, r2);
    L.y1 = Math.min(L.y1, p.y1); L.y2 = Math.max(L.y2, p.y2); L.front = Math.max(L.front, p.front);
  };
  for (const p of parts) {
    if ((p.y1 + p.y2) / 2 < top - 0.2 * height) continue;   // fog lamps, low in the bumper
    const mid = 0.04 * width;
    if (p.r1 < -mid && p.r2 > mid) {                        // one mesh across the front: split it
      add(-1, p, p.r1, -mid); add(1, p, mid, p.r2);
    } else add(p.r1 + p.r2 < 0 ? -1 : 1, p, p.r1, p.r2);
  }
  if (!lamps[-1] && lamps[1]) lamps[-1] = { ...lamps[1], r1: -lamps[1].r2, r2: -lamps[1].r1 };
  if (!lamps[1] && lamps[-1]) lamps[1] = { ...lamps[-1], r1: -lamps[-1].r2, r2: -lamps[-1].r1 };
  if (!lamps[-1]) {
    const y = 0.6 * height, w = 0.17 * width;
    const front = f0 + 0.48 * length;
    lamps[1] = { r1: 0.3 * width - w / 2, r2: 0.3 * width + w / 2, y1: y - 0.04 * height, y2: y + 0.04 * height, front };
    lamps[-1] = { ...lamps[1], r1: -lamps[1].r2, r2: -lamps[1].r1 };
  }
  return [-1, 1].map((side) => {
    const L = lamps[side];
    return { side, r: c0 + (L.r1 + L.r2) / 2, w: L.r2 - L.r1, y: (L.y1 + L.y2) / 2, h: L.y2 - L.y1, front: L.front };
  });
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
  const eyes = found.map((L) => {
    const px = L.w / (LENS.x1 - LENS.x0);
    const g = new THREE.PlaneGeometry(2 * HALF_W * px, 2 * HALF_H * px);
    const m = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: {
        uMirror: { value: L.side < 0 ? 1 : -1 },
        uCore: { value: new THREE.Color() }, uTube: { value: new THREE.Color() }, uBloom: { value: new THREE.Color() },
        uOn: { value: 0 }, uLit: { value: 0.86 }, uSwell: { value: 1 }, uOffset: { value: 84 }, uFeather: { value: 9 },
        uFlareA: { value: 0 }, uFlareSx: { value: 0 },
      },
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      ...IN_LAMP,                                          // only inside the model's own headlamp: no bleed past it
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `ignition-eye-${L.side < 0 ? 'l' : 'r'}`;
    mesh.quaternion.setFromRotationMatrix(basis);
    // the mockup lens's centre sits on the lamp's centre, just in front of its glass
    const pos = new THREE.Vector3().addScaledVector(right, L.r).addScaledVector(up, L.y).addScaledVector(fwd, L.front + 0.004);
    mesh.position.copy(pos);
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    group.add(mesh);
    mats.push(m); geoms.push(g);

    // the light leaving the lens: apex on the lens, opening forward and a little down
    const cg = new THREE.ConeGeometry(BEAM_LEN * Math.tan(BEAM_SPREAD), BEAM_LEN, 48, 1, true).translate(0, -BEAM_LEN / 2, 0);
    const cm = new THREE.ShaderMaterial({
      vertexShader: beamVertex, fragmentShader: beamFragment,
      uniforms: { uBloom: { value: new THREE.Color() }, uOn: { value: 0 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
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
    return { L, mesh, m, cm, pos };
  });
  if (import.meta.env?.DEV) console.info('[ignition] lamps:', found.map((L) => `${L.side < 0 ? 'left' : 'right'} ${L.w.toFixed(3)} x ${L.h.toFixed(3)} m`).join(', '));

  const lin = { core: new THREE.Color(), tube: new THREE.Color(), bloom: new THREE.Color() };
  let key = '';
  /** t: seconds since the eyes started opening (< 0 or null: unlit). */
  function update(t, colors, reduced = false) {
    const c = colors ?? { core: '#FFFFFF', tube: '#E6EEFF', bloom: '#C9DBFF' };
    const k = `${c.core}${c.tube}${c.bloom}`;
    if (k !== key) { key = k; lin.core.set(c.core); lin.tube.set(c.tube); lin.bloom.set(c.bloom); }
    for (const e of eyes) {
      const u = e.m.uniforms;
      const b = e.cm.uniforms;
      u.uCore.value.copy(lin.core); u.uTube.value.copy(lin.tube); u.uBloom.value.copy(lin.bloom);
      b.uBloom.value.copy(lin.bloom);
      b.uTime.value = performance.now() / 1000;
      if (t == null || t < 0) { u.uOn.value = 0; u.uFlareA.value = 0; u.uOffset.value = 84; b.uOn.value = 0; continue; }
      if (reduced) {                                       // no blink: the eyes fade on in 0.3 s, already narrowed
        u.uOn.value = Math.min(1, t / 0.3); u.uOffset.value = lidOffset(0.95); u.uLit.value = 1; u.uSwell.value = 1;
        u.uFlareA.value = 0.3 * u.uOn.value; u.uFlareSx.value = 0.85;
        b.uOn.value = u.uOn.value;
        continue;
      }
      b.uOn.value = beamAt(t);
      const te = e.L.side > 0 ? t - RIGHT_LAG : t;
      u.uOn.value = 1;
      u.uOffset.value = lidOffset(lidAt(te));
      u.uLit.value = litAt(te);
      u.uSwell.value = swellAt(te);
      const f = flareAt(te);
      u.uFlareA.value = f.a; u.uFlareSx.value = f.sx;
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
