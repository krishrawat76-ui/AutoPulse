// Spec 5F add-on 2, the nano flip: the cubes on the page. One InstancedBufferGeometry (a unit cube, each vertex knowing
// its face), per-instance attributes from the plan, every motion in the vertex shader: the CPU sets one time uniform.
//   - top face (outward at rest): the painted car as it looked at t = 0 (two snapshots: the front camera and the orbit's
//     three-quarter end; each cube samples the one facing it better), at the corner's rest position, so the slice of
//     the car turns with the cube;
//   - four sides: the circuit atlas, traces in the health colour (0.35 at rest, a pulse running across while turning,
//     1.6x in the faulty zone);
//   - bottom (outward after the turn): dark glass with lit edges (warm ink; the faulty zone's in the health colour); the
//     x-ray car shows through it (reveal.js).
// The turn (§7a, Krish's rework): half the cubes 180° in one move (0.24 s), half two 90° steps (0.13 s) with a 0.08 s
// pause on a circuit side; about a surface tangent, either way; about the cube's own centre; ease-in-out, no overshoot.
// A stay cube slides onto the paired car's skin during the same turn. 1.15x at rest, 0.85x mid-turn.
// Step 2: stay cubes in full; move and fold cubes turn in place and hold (their travel and fold: step 3); grow cubes wait.
import * as THREE from 'three';
import { F, MOVE_SCALE, REST_SCALE, ROLE, STRIDE, TURN, ZONES, decodePlan, fillGrid, turnTime } from './planCore.js';
import { ATLAS, circuitAtlas } from './circuitAtlas.js';
import { NANO, gridTexture, resetNano } from '../../../stage/reveal.js';

/** The turn clock's table R(W): entries (clock.js; the same count there). */
export const RMAP = 512;
/** A move or fold cube's fade as it lands (s, on the turn clock), until step 3 gives them their travel. */
const LAND_FADE = '0.15';
/** The share of the dissolve each cube takes to fade (the rest is the stagger from the nose to the tail). */
const DIS_FADE_K = 0.4;

/** The unit cube: 6 faces x 4 corners; `face` 0 top (+z, the outward normal at rest), 1 bottom, 2-5 sides; `fuv` 0..1. */
function unitCube() {
  const pos = [], fuv = [], face = [], idx = [];
  // each face: its normal axis and two in-plane axes (right-handed, seen from outside)
  const faces = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ];
  faces.forEach(([n, u, v], f) => {
    const base = pos.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      for (let k = 0; k < 3; k++) pos.push(0.5 * n[k] + (a - 0.5) * u[k] + (b - 0.5) * v[k]);
      fuv.push(a, b);
      face.push(f);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('fuv', new THREE.Float32BufferAttribute(fuv, 2));
  g.setAttribute('face', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
attribute vec2 fuv;
attribute float face;
attribute vec4 iRest;   // rest point on the skin (xyz), size
attribute vec4 iN;      // rest normal, role
attribute vec4 iT;      // rest tangent, start
attribute vec4 iL;      // landing point, turn type
attribute vec4 iLN;     // landing normal, axis code
attribute vec4 iMisc;   // zone, seed, landing time, travel time
// the two clocks (clock.js): the wave clock W (when a cube starts), the turn clock R (how far a started turn is), and
// R(W) as a table (R's value when W was w): a turn runs on R from the moment W reached its start
uniform float uW, uR, uWmax;
uniform sampler2D uRmap;
// the dissolve (§7d): starts at uDisAt on the wave clock, runs nose -> tail over uDisLen; uWave: nose (along fwd),
// length; uFwd: the car's forward axis (x, z)
uniform float uDisAt, uDisLen;
uniform vec2 uWave, uFwd;
uniform mat4 uVPa, uVPb;
uniform vec3 uCamA, uCamB;
varying vec2 vUv;
varying float vFace, vZone, vSeed, vPulse, vK, vFade, vDis;
varying vec4 vSnap;
varying float vWhich;
const float PI = 3.14159265;
float ease(float x) { x = clamp(x, 0.0, 1.0); return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }
vec3 rot(vec3 v, vec3 a, float ang) { float c = cos(ang), s = sin(ang); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
// the entry at or below w: one the wave clock has already passed when the cube starts (never an empty one)
float rAt(float w) { return texture2D(uRmap, vec2((floor(clamp(w / uWmax, 0.0, 1.0) * ${RMAP - 1}.0) + 0.5) / ${RMAP}.0, 0.5)).r; }
void main() {
  float size = iRest.w, role = iN.w, start = iT.w, turn = iL.w, axis = iLN.w;
  // the wave clock decides when it starts; once started, the turn runs on the turn clock (wave stretched, turns not)
  float started = uW - start;
  float tau = started >= 0.0 ? max(0.0, uR - rAt(start)) : started;
  // how far through its turn, 0..1 (two 90° steps: holding at 0.5 through the pause)
  float k;
  if (turn < 0.5) k = ease(tau / ${TURN.single.toFixed(3)});
  else k = tau < ${TURN.step.toFixed(3)} ? 0.5 * ease(tau / ${TURN.step.toFixed(3)})
    : (tau < ${(TURN.step + TURN.pause).toFixed(3)} ? 0.5 : 0.5 + 0.5 * ease((tau - ${(TURN.step + TURN.pause).toFixed(3)}) / ${TURN.step.toFixed(3)}));
  vec3 N = normalize(iN.xyz), T = normalize(iT.xyz), B = cross(N, T);
  // grow cubes wait (step 3); every other cube shows from a frame before its turn, its top the paint it replaces
  bool show = role < 0.5 || role > 1.5 ? started > -0.03 : false;
  // a move or fold cube lands where it started, off the paired car's skin (their travel and fold: step 3): it fades out
  // over ${LAND_FADE} s as it lands, so nothing dark is left standing where the paired car isn't
  float dur = turn < 0.5 ? ${TURN.single.toFixed(3)} : ${(2 * TURN.step + TURN.pause).toFixed(3)};
  vFade = role > 1.5 ? 1.0 - clamp((tau - dur) / ${LAND_FADE}, 0.0, 1.0) : 1.0;
  if (vFade <= 0.0) show = false;
  // the dissolve: each cube fades over 40 % of it, starting by its place from the nose to the tail
  float along = clamp((uWave.x - dot(iRest.xz, uFwd)) / uWave.y, 0.0, 1.0);
  vDis = clamp((uW - uDisAt - along * uDisLen * ${(1 - DIS_FADE_K).toFixed(2)}) / (uDisLen * ${DIS_FADE_K.toFixed(2)}), 0.0, 1.0);
  if (vDis >= 1.0) show = false;
  // 1.15x at rest, 0.85x mid-turn (no two turning cubes cut through each other), back to 1.15x as it lands
  float sc = mix(${REST_SCALE.toFixed(3)}, ${MOVE_SCALE.toFixed(3)}, sin(PI * k));
  float sRest = size * ${REST_SCALE.toFixed(3)};
  vec3 local = position * size * sc;
  vec3 p = T * local.x + B * local.y + N * local.z;
  // the turn about one of its surface tangents, either way
  vec3 ax = (mod(axis, 2.0) < 0.5 ? T : B) * (axis < 1.5 ? 1.0 : -1.0);
  p = rot(p, ax, PI * k);
  // a stay cube slides onto the paired car's skin during the same turn (move and fold cubes stay put until step 3)
  vec3 L = role < 0.5 ? iL.xyz : iRest.xyz;
  vec3 LN = role < 0.5 ? normalize(iLN.xyz) : N;
  vec3 c = cross(N, LN);
  float sn = length(c);
  if (sn > 1e-4) p = rot(p, c / sn, atan(sn, dot(N, LN)) * k);
  vec3 centre = mix(iRest.xyz - N * sRest * 0.5, L - LN * sRest * 0.5, k);
  vec3 world = centre + p;
  // the top face's colour: its corner's rest position seen by the snapshot camera facing it better
  vec3 restCorner = iRest.xyz - N * sRest * 0.5 + (T * position.x + B * position.y + N * position.z) * sRest;
  float a = dot(N, normalize(uCamA - iRest.xyz)), b = dot(N, normalize(uCamB - iRest.xyz));
  vWhich = a >= b ? 0.0 : 1.0;
  vSnap = (a >= b ? uVPa : uVPb) * vec4(restCorner, 1.0);
  vUv = fuv;
  vK = k;
  vFace = face;
  vZone = iMisc.x;
  vSeed = iMisc.y;
  // the pulse across the circuits: once per turn, 120 ms, centred on the moment the sides face out
  float mid = turn < 0.5 ? ${(TURN.single / 2).toFixed(3)} : ${(TURN.step + TURN.pause / 2).toFixed(3)};
  vPulse = (tau - (mid - 0.06)) / 0.12;
  gl_Position = show ? projectionMatrix * viewMatrix * modelMatrix * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const COMMON_FRAG = /* glsl */ `
uniform vec3 uTint, uInk;
uniform float uFault[${ZONES.length}];
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vFace, vZone, vSeed, vPulse, vK, vFade, vDis;
float faulty() {
  int z = int(vZone + 0.5);
  float f = 0.0;
  for (int i = 0; i < ${ZONES.length}; i++) if (i == z) f = uFault[i];
  return vZone < -0.5 ? 0.0 : f;
}
float hash(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
// this face's circuit: one of the atlas's variants, turned by a multiple of 90°; xy: the face's turned UVs
vec4 circuit(out vec2 u) {
  float h = hash(vSeed * 13.0 + vFace * 7.0);
  float variant = floor(h * ${(ATLAS.cols * ATLAS.rows).toFixed(1)});
  float turns = floor(hash(h * 31.0 + 1.7) * 4.0);
  u = vUv - 0.5;
  for (int i = 0; i < 4; i++) if (float(i) < turns) u = vec2(-u.y, u.x);
  u += 0.5;
  vec2 cell = vec2(mod(variant, ${ATLAS.cols.toFixed(1)}), floor(variant / ${ATLAS.cols.toFixed(1)}));
  return texture2D(uAtlas, (cell + clamp(u, 0.004, 0.996)) / vec2(${ATLAS.cols.toFixed(1)}, ${ATLAS.rows.toFixed(1)}));
}`;

const SOLID_FRAG = /* glsl */ `
${COMMON_FRAG}
uniform sampler2D uSnapA, uSnapB;
varying vec4 vSnap;
varying float vWhich;
void main() {
  if (vFace > 0.5 && vFace < 1.5) discard;           // the bottom: the glass pass
  if (vFace < 0.5) {
    // landed, the top (the coupé's paint) is inside the body: never drawn, whatever the landing's normal did
    if (vK > 0.998) discard;
    vec2 uv = vSnap.xy / vSnap.w * 0.5 + 0.5;
    vec3 col = vWhich < 0.5 ? texture2D(uSnapA, uv).rgb : texture2D(uSnapB, uv).rgb;
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  // a side shows only while its cube turns: before, it is under the skin; after, the skin is glass (look-dev, step 2: on
  // a curved panel the overlapping neighbours' sides poked out of the landed skin as grey metal along every crease)
  if (vK < 0.002 || vK > 0.998) discard;
  vec2 u;
  vec4 tex = circuit(u);
  float band = vPulse > 0.0 && vPulse < 1.0 ? exp(-pow((u.x - vPulse) * 7.0, 2.0)) * 3.2 : 0.0;
  float glow = (0.35 + band) * mix(1.0, 1.6, faulty());
  gl_FragColor = vec4(tex.rgb + uTint * tex.a * glow, 1.0);
}`;

const GLASS_FRAG = /* glsl */ `
${COMMON_FRAG}
uniform float uHold, uHoldT;
void main() {
  if (vFace < 0.5 || vFace > 1.5) discard;           // only the bottom: the window
  float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  // (look-dev, step 2: the cubes overlap their neighbours by design, so full-strength edges read as a white wire net over
  // the whole car; softly lit, thin, the faulty zone's stronger)
  float edge = 1.0 - smoothstep(0.012, 0.04, e);
  float f = faulty();
  vec3 ink = mix(uInk, uTint, f);
  // dark glass, ~85 % clear, a faint sheen toward the middle; the edges softly lit
  vec3 col = vec3(0.012, 0.014, 0.018) + 0.02 * (1.0 - e * 2.0) + ink * edge * mix(0.22, 0.6, f);
  float a = mix(0.15, 0.55, edge);
  // holding (the car loaded slower than the flip): circuits under the glass, a pulse running through them now and then
  if (uHold > 0.0) {
    vec2 u;
    float tr = circuit(u).a;
    float ph = fract(uHoldT * 0.35 + vSeed * 0.737);
    float band = exp(-pow((u.x - (ph * 1.6 - 0.3)) * 5.0, 2.0));
    // (look-dev: at 0.05 + 0.55 the circuits didn't read next to the x-ray's coloured zones; Krish: a little stronger)
    float glow = tr * (0.18 + 1.8 * band) * mix(1.0, 1.6, f) * uHold;
    col += uTint * glow;
    a = max(a, glow);
  }
  gl_FragColor = vec4(col, a * vFade * (1.0 - vDis));
}`;

/** The plan for this paired car (?nanoPlan=75: the 7.5 cm look-dev variant). */
export async function loadPlan(paired) {
  const tag = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('nanoPlan') : null;
  const url = `/intro/nano/plan-coupe-${paired}${tag ? `-${tag}` : ''}.bin`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return decodePlan(await res.arrayBuffer());
}

/**
 * The cubes for a decoded plan, in their own scene (drawn after the car, over it: reveal.js hides the paint at each spot
 * once its cube has turned). `atlas`: the circuit atlas (preloaded; else drawn now).
 * -> { scene, setClock(clock, holdT), setColors(tint, faults), setSnapshots(a, b), dispose, plan, hideAt }
 */
export function createNano(plan, atlas = circuitAtlas()) {
  const { header, cubes } = plan;
  const n = header.count;
  const geo = unitCube();
  const attr = (name, cols) => {
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) cols.forEach((k, j) => { a[i * 4 + j] = typeof k === 'number' ? k : cubes[i * STRIDE + F[k]]; });
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4));
  };
  attr('iRest', ['px', 'py', 'pz', 'size']);
  attr('iN', ['nx', 'ny', 'nz', 'role']);
  attr('iT', ['tx', 'ty', 'tz', 'start']);
  attr('iL', ['lx', 'ly', 'lz', 'turn']);
  attr('iLN', ['lnx', 'lny', 'lnz', 'axis']);
  attr('iMisc', ['zone', 'seed', 'landing', 'travel']);
  geo.instanceCount = n;

  const rmap = new THREE.DataTexture(new Float32Array(RMAP), RMAP, 1, THREE.RedFormat, THREE.FloatType);
  rmap.minFilter = rmap.magFilter = THREE.NearestFilter;
  rmap.needsUpdate = true;
  const shared = {
    uW: { value: -1 }, uR: { value: 0 }, uWmax: { value: 6 }, uRmap: { value: rmap },
    uDisAt: { value: 1e4 }, uDisLen: { value: 0.3 },
    uWave: { value: new THREE.Vector2(header.wave.nose, header.wave.length) }, uFwd: { value: new THREE.Vector2(...header.wave.fwd) },
    uHold: { value: 0 }, uHoldT: { value: 0 }, uAtlas: { value: atlas },
    uVPa: { value: new THREE.Matrix4() }, uVPb: { value: new THREE.Matrix4() },
    uCamA: { value: new THREE.Vector3() }, uCamB: { value: new THREE.Vector3() },
    uTint: { value: new THREE.Color('#ffffff') }, uInk: { value: new THREE.Color('#EEEAE3') },
    uFault: { value: new Array(ZONES.length).fill(0) },
  };
  const solid = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: SOLID_FRAG,
    uniforms: { ...shared, uSnapA: { value: null }, uSnapB: { value: null } },
  });
  // the glass first, writing the cubes' own depth: the circuit sides of the neighbours just under a landed window (the
  // cubes overlap) stay hidden instead of showing through it as grey metal. It blends over what the car pass drew (the
  // paint, the x-ray); that pass's depth is not this one's (cleared), so the spec's "doesn't write depth" holds for it.
  const glass = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: GLASS_FRAG, uniforms: shared,
    transparent: false, depthWrite: true,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = 'ignition-nano';
  scene.add(root);
  for (const [m, order] of [[glass, 0], [solid, 1]]) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    root.add(mesh);
  }

  // the paint's hide times (Krish, step 2: at the end of the covering cube's turn): every coupé cube, where it starts
  const { dims, min, max } = header.grid;
  const seeds = [];
  for (let i = 0; i < n; i++) {
    const role = cubes[i * STRIDE + F.role];
    if (role === ROLE.grow) continue;
    seeds.push({ p: [cubes[i * STRIDE + F.px], cubes[i * STRIDE + F.py], cubes[i * STRIDE + F.pz]], t: cubes[i * STRIDE + F.start] + turnTime(cubes[i * STRIDE + F.turn]) });
  }
  // (reach 1 voxel, ~5 cm: a landed cube's own window; spread further, a cube on the bumper's lip hid the tyre's paint
  // below it, which no cube covers, and the background showed there)
  const hideGrid = fillGrid(dims, min, max, seeds, 1);
  const hideTex = gridTexture(hideGrid, dims);
  const revealTex = gridTexture(plan.grid, dims);

  /** Turn the shared uniforms (reveal.js) on for this plan; `car`: the coupé's group (the plan's frame). */
  function attach(car) {
    NANO.uNanoHide.value = hideTex;
    NANO.uNanoReveal.value = revealTex;
    NANO.uNanoMin.value.set(...min);
    NANO.uNanoMax.value.set(...max);
    const w = header.wave;
    NANO.uNanoWave.value.set(w.nose, w.length, w.minY, w.height);
    NANO.uNanoFwd.value.set(w.fwd[0], w.fwd[1]);
    sync(car);
  }
  function sync(car) {
    car.updateMatrixWorld();
    NANO.uNanoInv.value.copy(car.matrixWorld).invert();
    root.matrix.copy(car.matrixWorld);
    root.matrixAutoUpdate = false;
    root.matrixWorldNeedsUpdate = true;
  }
  /**
   * The nano clock (clock.js) this frame: the wave clock for the starts, the paint and the reveal; the turn clock and
   * its table for the turns; `hold` 0..1 and `holdT` (s) for the circuits under the glass while the car holds.
   */
  /** The dissolve from wave-clock time `at` (null: none) over `len` designed seconds, nose -> tail. */
  function setDissolve(at, len) {
    shared.uDisAt.value = at ?? 1e4;
    shared.uDisLen.value = len;
  }
  function setClock(clock, hold = 0, holdT = 0) {
    shared.uW.value = clock.W;
    shared.uR.value = clock.R;
    shared.uWmax.value = clock.wmax;
    rmap.image.data.set(clock.table);
    rmap.needsUpdate = true;
    shared.uHold.value = hold;
    shared.uHoldT.value = holdT;
    NANO.uNanoT.value = clock.W;
  }
  function setColors(tint, faults) {
    shared.uTint.value.set(tint);
    for (let z = 0; z < ZONES.length; z++) shared.uFault.value[z] = faults?.[ZONES[z]] ? 1 : 0;
  }
  function setSnapshots(a, b) {
    solid.uniforms.uSnapA.value = a.texture;
    solid.uniforms.uSnapB.value = b.texture;
    shared.uVPa.value.copy(a.viewProj);
    shared.uVPb.value.copy(b.viewProj);
    shared.uCamA.value.copy(a.position);
    shared.uCamB.value.copy(b.position);
  }
  function detach() { resetNano(); }
  function dispose() {
    resetNano();
    geo.dispose(); solid.dispose(); glass.dispose(); atlas.dispose(); hideTex.dispose(); revealTex.dispose(); rmap.dispose();
  }
  /** When the paint at p (the plan's frame) goes: the covering cube's turn end (the JS mirror of the shader). */
  const hideAt = (p) => {
    const v = [0, 1, 2].map((k) => Math.floor(((p[k] - min[k]) / (max[k] - min[k])) * dims[k]));
    if (v.some((x, k) => x < 0 || x >= dims[k])) return null;
    const g = hideGrid[v[0] + dims[0] * (v[1] + dims[1] * v[2])];
    return g === 0xffff ? null : g / 1000;
  };
  /** Its textures, to upload ahead of the flip (scene.js warm). */
  const textures = () => [atlas, hideTex, revealTex, rmap];
  return { scene, root, plan, attach, sync, setClock, setDissolve, setColors, textures, setSnapshots, detach, dispose, hideAt, count: n };
}

export { decodePlan };
