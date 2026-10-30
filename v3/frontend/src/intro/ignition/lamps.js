// The ignition intro's lamps (spec 5D §3): our own procedural lamp units over the model's lamp openings. The model's
// lamp meshes take the body's paint (its boxy lenses disappear); each lamp is drawn on three planes, in the rig's units
// (x from the lamp's outer end inwards, y down; lensfit.js fits them inside the model's opening):
//   - the interior, set back inside the lamp (INSET): a slim, slanted housing (the top edge sloping down toward the
//     grille, the outer end taller), dark smoked chrome inside;
//   - the light, on the same set-back plane, added on top: two thick angel-eye rings (a band ~10 % of the diameter,
//     crisp on the inside, softening outward), the outer one larger and a touch brighter, a small dark projector in
//     each catching a faint highlight; the LED eyebrow, a thin very bright strip along the housing's top edge, curving
//     down at the outer end. Engine off, only faint catch-lines on the guides;
//   - the rim, on the front plane: a thin bevel round the housing, lit along its top (the room's overhead light) and
//     dark below. The rim in front and the interior behind give the unit real depth and parallax as the car rolls in.
// The wake (wake.js): each ring fills from its bottom up both sides, the inner ring first; the eyebrow lights from its
// inner end out with it. Colours: the health rung (colors.js), every rung with this same construction.
//
// createLamps({ paint, centre, fwd, width, height, length }) -> { group, lamps, update(t, colors, reduced, room),
//   onScreen(camera, W, H), dispose() }. t = seconds since the wake started (< 0 or null: engine off); room 0..1 is
//   how far the car has come out of the dark (the rim's highlight follows the room's light).
import * as THREE from 'three';
import { INNER_DIM, OUTER_DELAY, innerLevel, ringFill } from './wake.js';
import { housingFor } from './lensfit.js';

const LAMP = /^(light_front_|headlights?-frame)/;
/** The mockup lens's box (its units are the rig's) and the light plane around it. */
const LENS = { x0: 62, x1: 331, y0: 231, y1: 327 };
const CX = (LENS.x0 + LENS.x1) / 2, CY = (LENS.y0 + LENS.y1) / 2;
const HALF_W = 260, HALF_H = 140;
/** How far the interior and its light sit behind the rim (m): the unit's depth. */
const INSET = 0.035;
/**
 * Our lamp unit's size, as shares of the car's width (5D look-dev round 1: the coupé's own lamp openings are far
 * smaller than the target's lamps): each lamp ~24 % of the car's width and ~10 % tall at its outer end, its outer
 * end just inside the car's flank.
 */
const UNIT_W = 0.24, UNIT_H = 0.1, UNIT_EDGE = 0.005;
/** The lamps' aim (forward and a little down). */
const BEAM_DIP = (7 * Math.PI) / 180;

const vertexShader = /* glsl */ `
uniform float uMirror;
varying vec2 vP;
void main() {
  vP = vec2(${CX.toFixed(1)} + (uv.x - 0.5) * ${(2 * HALF_W).toFixed(1)} * uMirror, ${CY.toFixed(1)} - (uv.y - 0.5) * ${(2 * HALF_H).toFixed(1)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const common = /* glsl */ `
uniform vec2 uP0, uP1, uP2, uP3;   // the housing: outer top, inner top, inner bottom, outer bottom
uniform vec3 uR1, uR2;             // the rings (outer, inner): x, y, r
uniform vec2 uB0, uB1, uB2;        // the eyebrow: outer drop, outer top, inner top
varying vec2 vP;
#define PI 3.14159265
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float soft(float d, float s) { return exp(-(d * d) / (2.0 * s * s)); }
// the housing, a quad with rounded corners; negative inside
float sdHousing(vec2 p) {
  vec2 v[4]; v[0] = uP0; v[1] = uP1; v[2] = uP2; v[3] = uP3;
  float d = dot(p - v[0], p - v[0]);
  float s = 1.0;
  for (int i = 0, j = 3; i < 4; j = i, i++) {
    vec2 e = v[j] - v[i];
    vec2 w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s *= -1.0;
  }
  return s * sqrt(d) + 3.0;                       // rounded by 3 units
}
float upAngle(vec2 p, vec2 c) { return atan(abs(p.x - c.x), p.y - c.y); }
float wakeMask(float a, float f) { float h = f * PI * 1.03; return f <= 0.0 ? 0.0 : 1.0 - smoothstep(h - 0.14, h + 0.02, a); }`;

// the interior: dark smoked chrome inside the housing (normal blending, opaque inside)
const interiorShader = /* glsl */ `
${common}
uniform float uRoom;
void main() {
  vec2 p = vP;
  float sd = sdHousing(p);
  float inside = 1.0 - smoothstep(-0.8, 0.8, sd);
  if (inside < 0.002) discard;
  float topY = mix(uP0.y, uP1.y, clamp((p.x - uP0.x) / (uP1.x - uP0.x), 0.0, 1.0));
  float botY = mix(uP3.y, uP2.y, clamp((p.x - uP3.x) / (uP2.x - uP3.x), 0.0, 1.0));
  float sy = clamp((p.y - topY) / max(botY - topY, 1.0), 0.0, 1.0);
  // near-black, the upper part a shade lighter (the overhead light in the smoked chrome), faint reflector streaks
  vec3 col = vec3(0.006, 0.007, 0.009) + vec3(0.012, 0.013, 0.015) * (1.0 - sy) * (0.4 + 0.6 * uRoom)
           + vec3(0.006) * (0.5 + 0.5 * sin(p.y * 0.9 + p.x * 0.05)) * (1.0 - sy);
  gl_FragColor = vec4(col, inside);
}`;

// the light: rings, projectors, eyebrow (additive, on the interior)
const lightShader = /* glsl */ `
${common}
uniform vec3 uCore, uTube, uBloom;
uniform float uFill1, uFill2, uLevel1, uLevel2;
// a ring's profile: lit from just inside its radius (a crisp inner edge) across a band of ~10 % of the diameter,
// softening outward
float ringBand(float l, float R) {
  float inner = smoothstep(0.9 * R - 0.7, 0.9 * R + 0.5, l);
  float outer = l < 1.1 * R ? 1.0 : exp(-(l - 1.1 * R) / (0.06 * R));
  return inner * outer;
}
void main() {
  vec2 p = vP;
  float sd = sdHousing(p);
  float inside = 1.0 - smoothstep(-0.6, 0.6, sd);
  if (inside < 0.002) discard;
  vec3 guide = mix(uTube, uCore, 0.45);
  vec2 c1 = uR1.xy, c2 = uR2.xy;
  float l1 = length(p - c1), l2 = length(p - c2);
  float a1 = upAngle(p, c1), a2 = upAngle(p, c2);
  float m1 = wakeMask(a1, uFill1) * uLevel1, m2 = wakeMask(a2, uFill2) * uLevel2;
  float f1 = uFill1 * uLevel1, f2 = uFill2 * uLevel2;
  float on = max(uFill1, uFill2);
  // the eyebrow: distance to its two segments; lit from its inner end outward as the rings wake
  float db = min(sdSeg(p, uB0, uB1), sdSeg(p, uB1, uB2));
  float along = clamp((uB2.x - p.x) / (uB2.x - uB0.x), 0.0, 1.0);      // 0 at the inner end, 1 at the outer drop
  float browOn = 1.0 - smoothstep(on * 1.05 - 0.08, on * 1.05, along);

  // engine off: faint catch-lines on the guides and the eyebrow, nothing glows
  float catchA = 0.12 * (soft(abs(l1 - uR1.z), 0.6) * smoothstep(1.6, 2.4, a1) + soft(abs(l2 - uR2.z), 0.6) * smoothstep(1.6, 2.4, a2))
               + 0.1 * soft(db, 0.5);
  vec3 col = vec3(0.85, 0.87, 0.9) * catchA * (1.0 - 0.8 * on);

  if (on > 0.0005) {
    // the rings: emissive well past the bloom threshold (~4.5), crisp inside, a soft glow outward, and the light they
    // throw into the bowl inside them (the target's rings glow across their middle)
    float ring = ringBand(l1, uR1.z) * m1 + ringBand(l2, uR2.z) * m2;
    float glow = soft(abs(l1 - uR1.z), 0.14 * uR1.z) * m1 + soft(abs(l2 - uR2.z), 0.14 * uR2.z) * m2;
    float fill = f1 * pow(clamp(l1 / uR1.z, 0.0, 1.0), 2.0) * step(l1, uR1.z) + f2 * pow(clamp(l2 / uR2.z, 0.0, 1.0), 2.0) * step(l2, uR2.z);
    col += guide * ring * 4.5 + uBloom * glow * 0.25 + guide * fill * 0.3;
    // the projectors: dark lenses, a faint highlight crescent; the bowl lit faintly by its ring
    float pr1 = 0.3 * uR1.z, pr2 = 0.3 * uR2.z;
    float spec = f1 * soft(length(p - c1 + vec2(0.2, 0.28) * pr1), 0.1 * pr1) + f2 * soft(length(p - c2 + vec2(0.2, 0.28) * pr2), 0.1 * pr2);
    float rim = f1 * soft(abs(l1 - pr1), 0.8) + f2 * soft(abs(l2 - pr2), 0.8);
    float bowl = f1 * smoothstep(pr1, pr1 + 2.0, l1) * (1.0 - smoothstep(pr1, 0.88 * uR1.z, l1))
               + f2 * smoothstep(pr2, pr2 + 2.0, l2) * (1.0 - smoothstep(pr2, 0.88 * uR2.z, l2));
    col += vec3(1.0) * spec * 0.5 + guide * rim * 0.25 + uBloom * bowl * 0.06;
    // the LED eyebrow: the brightest line after the rings
    float brow = (1.0 - smoothstep(1.4, 2.8, db)) * browOn;
    col += guide * brow * 5.0 + uBloom * soft(db, 4.0) * browOn * 0.2;
  }
  gl_FragColor = vec4(col * inside, 0.0);
}`;

// the rim: a thin bevel just outside the housing, on the front plane (normal blending)
const rimShader = /* glsl */ `
${common}
uniform float uRoom;
void main() {
  vec2 p = vP;
  float sd = sdHousing(p);
  float band = smoothstep(-0.4, 0.2, sd) * (1.0 - smoothstep(2.2, 3.2, sd));     // the bevel, just outside the edge
  float lip = smoothstep(-1.6, -0.9, sd) * (1.0 - smoothstep(-0.3, 0.1, sd));    // the inner edge, just inside
  if (band + lip < 0.002) discard;
  // which way the edge faces: up-facing edges catch the room's overhead light
  vec2 e = vec2(0.8, 0.0);
  vec2 n = normalize(vec2(sdHousing(p + e.xy) - sdHousing(p - e.xy), sdHousing(p + e.yx) - sdHousing(p - e.yx)) + 1e-5);
  float up = smoothstep(0.1, -0.7, n.y);                                         // y is down: n.y < 0 faces up
  vec3 lit = vec3(0.6, 0.63, 0.68);
  vec3 col = mix(vec3(0.002), lit * (0.03 + 0.07 * uRoom), up) * band + lit * (0.06 + 0.18 * uRoom) * up * lip;
  gl_FragColor = vec4(col, max(band, lip * 0.9));
}`;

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
    if (/^ignition-/.test(o.name ?? '')) return;          // our own light and glass layers on a lamp mesh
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

export function createLamps({ paint, centre, fwd, width, height, length }) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();   // screen right, head-on
  const found = findLamps(paint, { centre, fwd, right, width, height, length });
  const group = new THREE.Group();
  group.name = 'ignition-lamps';
  const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
  const mats = [];
  const geoms = [];
  const units = [];
  const eyes = found.map((model) => {
    // our unit, sized from the car (the target's proportions), at the model lamp's height and front, its outer end
    // just inside the flank; the model's lamp (now body panel) sits under it
    // (look-dev round 3: placed from the car's box, whose width includes the mirrors, they overhung the body; the
    // outer end now sits on the model lamp's own outer edge)
    const L = { ...model, w: UNIT_W * width, h: UNIT_H * width };
    const outerEdge = model.r + L.side * (model.w / 2);
    L.r = outerEdge - L.side * (UNIT_EDGE * width + L.w / 2);
    const px = L.w / (LENS.x1 - LENS.x0);
    const hh = (0.5 * L.h) / px;
    const fit = { x0: LENS.x0, x1: LENS.x1, top: [LENS.x0, CY - hh, LENS.x1, CY - hh], bot: [LENS.x0, CY + hh, LENS.x1, CY + hh], h: 2 * hh };
    const u = housingFor(fit);
    units.push({ u });
    const shape = () => ({
      uMirror: { value: L.side < 0 ? 1 : -1 },
      uP0: { value: new THREE.Vector2(...u.poly[0]) }, uP1: { value: new THREE.Vector2(...u.poly[1]) },
      uP2: { value: new THREE.Vector2(...u.poly[2]) }, uP3: { value: new THREE.Vector2(...u.poly[3]) },
      uR1: { value: new THREE.Vector3(u.rings[0].x, u.rings[0].y, u.rings[0].r) },
      uR2: { value: new THREE.Vector3(u.rings[1].x, u.rings[1].y, u.rings[1].r) },
      uB0: { value: new THREE.Vector2(...u.brow[0]) }, uB1: { value: new THREE.Vector2(...u.brow[1]) },
      uB2: { value: new THREE.Vector2(...u.brow[2]) },
    });
    const g = new THREE.PlaneGeometry(2 * HALF_W * px, 2 * HALF_H * px);
    // the interior and its light sit INSET behind the front; drawn over the model's (painted) lamp regardless of
    // depth, since that is now body panel standing in front of them
    const interior = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: interiorShader, uniforms: { ...shape(), uRoom: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: false,
    });
    const light = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: lightShader,
      uniforms: { ...shape(), uCore: { value: new THREE.Color() }, uTube: { value: new THREE.Color() }, uBloom: { value: new THREE.Color() },
        uFill1: { value: 0 }, uFill2: { value: 0 }, uLevel1: { value: 1 }, uLevel2: { value: 1 } },
      ...ADDITIVE, depthTest: false,
    });
    const rim = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: rimShader, uniforms: { ...shape(), uRoom: { value: 0 } },
      transparent: true, depthWrite: false,
    });
    const front = new THREE.Vector3().addScaledVector(right, L.r).addScaledVector(up, L.y).addScaledVector(fwd, L.front + 0.004);
    const plane = (mat, name, at, order) => {
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = name;
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.position.copy(at);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
    };
    const side = L.side < 0 ? 'l' : 'r';
    const back = front.clone().addScaledVector(fwd, -INSET);
    plane(interior, `ignition-lamp-interior-${side}`, back, 10);
    plane(light, `ignition-eye-${side}`, back, 11);
    plane(rim, `ignition-lamp-rim-${side}`, front, 12);
    mats.push(interior, light, rim); geoms.push(g);
    const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
    return { L, light, flat: [interior, rim], pos: front, dir };
  });
  if (import.meta.env?.DEV) {
    console.info('[ignition] lamp units:', eyes.map((e, i) => `${e.L.side < 0 ? 'left' : 'right'} ${e.L.w.toFixed(3)} x ${e.L.h.toFixed(3)} m, rings r ${units[i].u.rings.map((r) => r.r.toFixed(0)).join('/')}`).join('; '));
  }

  const lin = { core: new THREE.Color(), tube: new THREE.Color(), bloom: new THREE.Color() };
  let key = '';
  /** t: seconds since the wake started (< 0 or null: engine off); room: 0..1, the car out of the dark. */
  function update(t, colors, reduced = false, room = 0) {
    const c = colors ?? { core: '#FFFFFF', tube: '#E6EEFF', bloom: '#C9DBFF' };
    const k = `${c.core}${c.tube}${c.bloom}`;
    if (k !== key) { key = k; lin.core.set(c.core); lin.tube.set(c.tube); lin.bloom.set(c.bloom); }
    const off = t == null || t < 0;
    // reduced motion: no sweep, both rings fade on together in 0.3 s
    const inner = off ? 0 : reduced ? Math.min(1, t / 0.3) : ringFill(t, 0);
    const outer = off ? 0 : reduced ? inner : ringFill(t, OUTER_DELAY);
    const innerLvl = off ? 1 : reduced ? INNER_DIM : innerLevel(t);
    for (const e of eyes) {
      const u = e.light.uniforms;
      u.uCore.value.copy(lin.core); u.uTube.value.copy(lin.tube); u.uBloom.value.copy(lin.bloom);
      u.uFill1.value = outer;                              // uR1 is the outer ring, uR2 the one nearest the centre
      u.uFill2.value = inner;
      u.uLevel2.value = innerLvl;
      for (const m of e.flat) m.uniforms.uRoom.value = room;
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
  /** Each lamp's position and aim in the car's frame (the smoke brightens near the beams). */
  const lamps = eyes.map((e) => ({ pos: e.pos.clone(), dir: e.dir.clone() }));
  return { group, lamps, update, onScreen, dispose };
}
