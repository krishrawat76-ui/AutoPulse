// The ignition intro's eyes (spec 5A, Krish's rework after phase 2), on the painted car: one light plane per
// headlamp, just in front of the car's own lens, drawn by one shader in the rig's units. As in the references
// (docs/intro-ref/Headlight-lamp-light.png lit, engine_not_started.png off):
//   - two angel-eye rings per lamp, fitted to the front-facing part of the model's lens (lensfit.js): complete at
//     their bottom and sides, only their top cut by the lens's brow; each one even, solid line of light in the health
//     colour with a soft edge, as a light guide glows;
//   - inside each ring the projector lens, dark glass with a faint blue tint and glow (the blue accent), and the
//     reflector bowl lit by the ring; a chrome strip below the rings catching their light;
//   - engine off: nothing glows; thin crisp white catch-lines along the upper side of each ring guide, the lens's
//     top edge and the chrome strip, and a pin-point on each projector;
//   - the wake: each ring lights from its bottom up both sides; the ring nearest the car's centre first, the outer
//     one a moment later (wake.js), so the lamp wakes diagonally; both lamps together; then the inner ring settles
//     dim and the outer one stays bright (the "eye" look);
//   - the light is drawn only on the model's own lamp (stencil): nothing bleeds past it but the tight bloom; where
//     it lands, it is the floor's (floor.js: the pool along each lamp's aim) and the bodywork's (scene.js).
// Lamps the model doesn't name (or doesn't have) get the same rig at a place derived from the car's box.
//
// createLamps({ paint, centre, fwd, width, height, length }) -> { group, lamps, update(t, colors, reduced),
//   onScreen(camera, W, H), dispose() }. t = seconds since the wake started (< 0 or null: engine off).
import * as THREE from 'three';
import { INNER_DIM, OUTER_DELAY, innerLevel, ringFill } from './wake.js';
import { fitLens } from './lensfit.js';

const LAMP = /^(light_front_|headlights?-frame)/;
/** The mockup lens's box (its units are the rig's) and the light plane around it. */
const LENS = { x0: 62, x1: 331, y0: 231, y1: 327 };
const CX = (LENS.x0 + LENS.x1) / 2, CY = (LENS.y0 + LENS.y1) / 2;
const HALF_W = 260, HALF_H = 140;
/** The mockup's lens, for a lamp without usable meshes: brow, bottom, rings (x, y, r). */
const MOCKUP_FIT = { x0: 62, x1: 331, top: [83, 233, 318, 284], bot: [92, 301, 311, 326], h: 90,
  rings: [{ x: 134, y: 262, r: 34 }, { x: 256, y: 284, r: 36 }] };

const vertexShader = /* glsl */ `
uniform float uMirror;
varying vec2 vP;
void main() {
  // the rig's coordinates: x along the lens from its outer end, y down
  vP = vec2(${CX.toFixed(1)} + (uv.x - 0.5) * ${(2 * HALF_W).toFixed(1)} * uMirror, ${CY.toFixed(1)} - (uv.y - 0.5) * ${(2 * HALF_H).toFixed(1)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// shared by the lamp and its halo: the fitted lens and the wake
const common = /* glsl */ `
uniform vec3 uCore, uTube, uBloom;
uniform vec3 uR1, uR2;          // the rings (outer, inner): x, y, r
uniform vec4 uTop, uBot;        // the lens brow and bottom edge: x0, y0, x1, y1
uniform vec2 uX;                // the lens's x range
uniform float uH;               // the lens's height
uniform float uFill1, uFill2;   // the rings' wake, 0..1 (outer, inner)
uniform float uLevel1, uLevel2; // the rings' brightness (the inner one settles dim: the "eye" look)
uniform float uLit;             // overall brightness of the lit layers
varying vec2 vP;
#define PI 3.14159265
float lineY(vec4 L, float x) { return L.y + (x - L.x) * (L.w - L.y) / (L.z - L.x); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float band(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.55, w * 0.5 + 0.55, d); }
float soft(float d, float sigma) { return exp(-(d * d) / (2.0 * sigma * sigma)); }
// the angle up the ring from its bottom (0) to its top (PI), the same on both sides
float upAngle(vec2 p, vec2 c) { return atan(abs(p.x - c.x), p.y - c.y); }
// how much of a ring is lit at this angle, its wake at fill f: from the bottom up both sides, a soft head
float wakeMask(float a, float f) { float h = f * PI * 1.03; return f <= 0.0 ? 0.0 : 1.0 - smoothstep(h - 0.14, h + 0.02, a); }
float wakeHead(float a, float f) { float h = f * PI * 1.03; return f <= 0.0 || f >= 1.0 ? 0.0 : soft(a - h + 0.05, 0.1); }`;

const fragmentShader = /* glsl */ `
${common}

void main() {
  vec2 p = vP;
  float W = uX.y - uX.x;
  float topY = lineY(uTop, p.x), botY = lineY(uBot, p.x);
  float inLens = smoothstep(-1.5, 1.5, p.y - topY) * smoothstep(-1.5, 1.5, botY - p.y) * smoothstep(-2.0, 2.0, p.x - uX.x) * smoothstep(-2.0, 2.0, uX.y - p.x);
  float belowBrow = smoothstep(-0.8, 0.8, p.y - (topY + 0.03 * uH));    // the brow cuts the rings' tops straight

  vec2 c1 = uR1.xy, c2 = uR2.xy;
  float R1 = uR1.z, R2 = uR2.z;
  float l1 = length(p - c1), l2 = length(p - c2);
  float d1 = abs(l1 - R1), d2 = abs(l2 - R2);
  float a1 = upAngle(p, c1), a2 = upAngle(p, c2);
  float pr1 = 0.36 * R1, pr2 = 0.36 * R2;            // the projector lenses
  // the chrome strip below the rings
  vec2 sa = vec2(uX.x + 0.08 * W, 0.0), sb = vec2(uX.y - 0.04 * W, 0.0);
  sa.y = lineY(uBot, sa.x) - 0.06 * uH; sb.y = lineY(uBot, sb.x) - 0.06 * uH;
  float ds = sdSeg(p, sa, sb);
  float sk = clamp(dot(p - sa, sb - sa) / dot(sb - sa, sb - sa), 0.0, 1.0);

  // ---- engine off: thin crisp catch-lines, nothing glows (ref engine_not_started.png)
  float upper1 = smoothstep(1.6, 2.2, a1) * (1.0 - smoothstep(2.75, 3.05, a1));   // the upper flanks of a ring
  float upper2 = smoothstep(1.6, 2.2, a2) * (1.0 - smoothstep(2.75, 3.05, a2));
  vec3 col = vec3(0.85, 0.87, 0.9) * 0.22 * belowBrow * (band(d1, 0.9) * upper1 + band(d2, 0.9) * upper2);
  vec2 ta = vec2(uX.x + 0.1 * W, lineY(uTop, uX.x + 0.1 * W) + 0.05 * uH), tb = vec2(uX.x + 0.86 * W, lineY(uTop, uX.x + 0.86 * W) + 0.05 * uH);
  float tk = clamp(dot(p - ta, tb - ta) / dot(tb - ta, tb - ta), 0.0, 1.0);
  col += vec3(0.18) * band(sdSeg(p, ta, tb), 0.9) * smoothstep(0.0, 0.2, tk) * (1.0 - smoothstep(0.7, 1.0, tk));
  col += vec3(0.14) * band(ds, 1.0) * (0.4 + 0.6 * pow(0.5 + 0.5 * cos(6.28318 * sk * 3.0), 2.0));
  float pin = max(1.0 - smoothstep(0.8, 1.8, length(p - c1 + vec2(0.16, 0.2) * pr1)), 1.0 - smoothstep(0.8, 1.8, length(p - c2 + vec2(0.16, 0.2) * pr2)));
  col += vec3(0.3) * pin;
  float on = max(uFill1, uFill2);
  col *= 1.0 - 0.7 * on;                                 // the light takes over

  // ---- lit: the rings wake from the bottom (ref Headlight-lamp-light.png). Angel eyes: a light guide glows as one
  // even, solid line in its own colour with a soft edge (not a white core in a coloured tube: that reads as neon)
  if (on > 0.0005) {
    float m1 = wakeMask(a1, uFill1) * uLevel1, m2 = wakeMask(a2, uFill2) * uLevel2;
    float h1 = wakeHead(a1, uFill1) * uLevel1, h2 = wakeHead(a2, uFill2) * uLevel2;
    float f1 = uFill1 * uLevel1, f2 = uFill2 * uLevel2;
    // a thick, solid band (about 14 % of the ring's radius across), bright, a thin soft edge: the target's rings
    vec3 guide = mix(uTube, uCore, 0.35);
    float line = (1.0 - smoothstep(0.05 * R1, 0.085 * R1, d1)) * (m1 + 0.4 * h1) + (1.0 - smoothstep(0.05 * R2, 0.085 * R2, d2)) * (m2 + 0.4 * h2);
    float glow = soft(d1, 0.09 * R1) * m1 + soft(d2, 0.09 * R2) * m2;
    vec3 lit = belowBrow * (guide * line * 3.0 + uBloom * glow * 0.3);
    // inside each ring: the reflector bowl lit by the ring, the projector's blue-tinted glass, its highlight
    float bowl = f1 * (1.0 - smoothstep(pr1, R1 - 2.5, l1)) * smoothstep(pr1 - 0.5, pr1 + 0.5, l1)
               + f2 * (1.0 - smoothstep(pr2, R2 - 2.5, l2)) * smoothstep(pr2 - 0.5, pr2 + 0.5, l2);
    float glass = f1 * (1.0 - smoothstep(pr1 - 1.0, pr1, l1)) * (0.25 + 0.75 * l1 / pr1)
                + f2 * (1.0 - smoothstep(pr2 - 1.0, pr2, l2)) * (0.25 + 0.75 * l2 / pr2);
    float rim = f1 * band(abs(l1 - pr1), 1.3) + f2 * band(abs(l2 - pr2), 1.3);
    float spec = f1 * soft(length(p - c1 + vec2(0.2, 0.25) * pr1), 0.09 * pr1) + f2 * soft(length(p - c2 + vec2(0.2, 0.25) * pr2), 0.09 * pr2);
    // the glass: mostly dark, a deep blue tint brightest towards its rim (the light it catches from the ring)
    vec3 blue = vec3(0.16, 0.32, 1.0);
    lit += inLens * (uBloom * bowl * 0.1 + blue * glass * 0.14 + uTube * rim * 0.6 + vec3(1.0) * spec * 1.1);
    // the whole lamp lit from inside (Krish's target): its housing, reflectors and chrome glow in the rings' light,
    // brightest around the rings, a little everywhere in the unit, so the lamp reads as one lit shape. The stencil
    // keeps it to the model's own lamp.
    float house = 0.06 * on + 0.4 * max(f1 * exp(-d1 / (0.55 * R1)), f2 * exp(-d2 / (0.55 * R2)));
    lit += guide * house;
    // the chrome strip, catching the rings' light
    lit += inLens * uTube * band(ds, 2.2) * 0.55 * on * (0.55 + 0.45 * pow(0.5 + 0.5 * cos(6.28318 * sk * 3.0), 2.0));
    col += lit * uLit;
  }
  gl_FragColor = vec4(col, 0.0);
}`;


// The lamps' aim (forward and a little down): the floor's light pool falls along it (floor.js). No visible shafts:
// in the references the light shows only where it lands.
const BEAM_DIP = (7 * Math.PI) / 180;

/** The model's lens and housing meshes write 1 to the stencil buffer (scene.js); the light planes draw only there. */
export const LAMP_STENCIL = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
};
/** ... and every other part of the car writes 0 where it is drawn, so only the lamp's visible pixels stay marked. */
export const BODY_STENCIL = { ...LAMP_STENCIL, stencilRef: 0 };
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
 * its insides (light_front_*), not the housing around them, which is taller; and only where they face forward: the
 * sedan's lens wraps round the car's corner, and rings placed over that part sat outside the lamp on screen.
 */
function projectLamp(L, right, fwd, px, minFacing = 0.45, maxPoints = 6000) {
  const xy = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const mir = L.side < 0 ? 1 : -1;
  const lens = L.meshes.filter((o) => /^light_front_/.test(o.name ?? '') || /^light_front_/.test(o.parent?.name ?? ''));
  for (const o of lens.length ? lens : L.meshes) {
    const pos = o.geometry?.attributes?.position;
    if (!pos) continue;
    const nor = o.geometry.attributes.normal;
    nm.getNormalMatrix(o.matrixWorld);
    const every = Math.max(1, Math.floor(pos.count / maxPoints));
    for (let i = 0; i < pos.count; i += every) {
      if (nor && n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().dot(fwd) < minFacing) continue;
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
    // the front-facing lens; any of it if that leaves too little (a flat or odd model); else the mockup's lens
    const fit = fitLens(projectLamp(L, right, fwd, px)) ?? fitLens(projectLamp(L, right, fwd, px, -2)) ?? MOCKUP_FIT;
    fits.push(fit);
    const lensUniforms = () => ({
      uMirror: { value: L.side < 0 ? 1 : -1 },
      uCore: { value: new THREE.Color() }, uTube: { value: new THREE.Color() }, uBloom: { value: new THREE.Color() },
      uR1: { value: new THREE.Vector3(fit.rings[0].x, fit.rings[0].y, fit.rings[0].r) },
      uR2: { value: new THREE.Vector3(fit.rings[1].x, fit.rings[1].y, fit.rings[1].r) },
      uTop: { value: new THREE.Vector4(...fit.top) }, uBot: { value: new THREE.Vector4(...fit.bot) },
      uX: { value: new THREE.Vector2(fit.x0, fit.x1) }, uH: { value: fit.h },
      uFill1: { value: 0 }, uFill2: { value: 0 }, uLevel1: { value: 1 }, uLevel2: { value: 1 }, uLit: { value: 1 },
    });
    const g = new THREE.PlaneGeometry(2 * HALF_W * px, 2 * HALF_H * px);
    const m = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: lensUniforms(),
      ...ADDITIVE, ...stencilTest(THREE.EqualStencilFunc),     // only on the model's own headlamp: no bleed past it
    });
    const pos = new THREE.Vector3().addScaledVector(right, L.r).addScaledVector(up, L.y).addScaledVector(fwd, L.front + 0.004);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `ignition-eye-${L.side < 0 ? 'l' : 'r'}`;
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.position.copy(pos);                               // just in front of the lamp's glass
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    group.add(mesh);
    mats.push(m); geoms.push(g);

    const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
    return { L, lamp: [m], pos, dir };
  });
  if (import.meta.env?.DEV) {
    console.info('[ignition] lamps:', found.map((L, i) => {
      const f = fits[i];
      return `${L.side < 0 ? 'left' : 'right'} ${L.w.toFixed(3)} x ${L.h.toFixed(3)} m, lens ${(f.x1 - f.x0).toFixed(0)} x ${f.h.toFixed(0)}, rings r ${f.rings.map((r) => r.r.toFixed(0)).join('/')}${f === MOCKUP_FIT ? ' (mockup)' : ''}`;
    }).join('; '));
  }

  const lin = { core: new THREE.Color(), tube: new THREE.Color(), bloom: new THREE.Color() };
  let key = '';
  /** t: seconds since the wake started (< 0 or null: engine off). */
  function update(t, colors, reduced = false) {
    const c = colors ?? { core: '#FFFFFF', tube: '#E6EEFF', bloom: '#C9DBFF' };
    const k = `${c.core}${c.tube}${c.bloom}`;
    if (k !== key) { key = k; lin.core.set(c.core); lin.tube.set(c.tube); lin.bloom.set(c.bloom); }
    const off = t == null || t < 0;
    // reduced motion: no sweep, both rings fade on together in 0.3 s
    const inner = off ? 0 : reduced ? Math.min(1, t / 0.3) : ringFill(t, 0);
    const outer = off ? 0 : reduced ? inner : ringFill(t, OUTER_DELAY);
    const innerDim = off ? 1 : reduced ? INNER_DIM : innerLevel(t);    // the inner ring settles dim: the "eye" look
    for (const e of eyes) {
      for (const mat of e.lamp) {
        const u = mat.uniforms;
        u.uCore.value.copy(lin.core); u.uTube.value.copy(lin.tube); u.uBloom.value.copy(lin.bloom);
        u.uFill1.value = outer;                            // uR1 is the outer ring, uR2 the one nearest the centre
        u.uFill2.value = inner;
        u.uLevel2.value = innerDim;
      }
    }
  }

  const v = new THREE.Vector3();
  /** Each lamp's centre on screen in CSS px, and the car's width there. */
  function onScreen(camera, W, H) {
    const at = (p) => { v.copy(p).applyMatrix4(group.matrixWorld).project(camera); return { x: (v.x + 1) * W / 2, y: (1 - v.y) * H / 2 }; };
    const a = at(new THREE.Vector3().copy(centre).addScaledVector(right, -width / 2));
    const b = at(new THREE.Vector3().copy(centre).addScaledVector(right, width / 2));
    return { lamps: eyes.map((e) => at(e.pos)), carW: Math.abs(b.x - a.x) };
  }

  function dispose() {
    mats.forEach((m) => m.dispose());
    geoms.forEach((g) => g.dispose());
    group.removeFromParent();
  }
  /** Each lamp's position and aim in the car's frame, for the floor's light pool. */
  const lamps = eyes.map((e) => ({ pos: e.pos.clone(), dir: e.dir.clone() }));
  return { group, lamps, update, onScreen, dispose };
}
