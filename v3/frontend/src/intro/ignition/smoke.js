// The ignition intro's smoke (spec 5D add-on 3 §2): a platform of low-lying fog the car sits and drives on, like a
// stage covered in dry-ice fog.
//   - The bed: three stacked horizontal planes, a mostly level top surface at 15 % of the screen's height above the
//     ground at the car (Krish, overriding add-on 3's 15-25 cm: ~0.33 m at the stop framing, over the lower bumper),
//     the layers below it at a quarter and two thirds of that; animated 3-D fractal noise (a slow drift left to right,
//     a gentle rolling texture on top), from behind the car to the camera, fading out at its far edges and into the
//     dark behind the car (a horizon). Soft against the car's depth (the tyres sink in; a depth pre-pass at half resolution, scene.js).
//   - Sitting on it: the car's contact shadow darkens the fog's surface under it; two soft streaks of the lamps' light
//     (the health colour, low contrast) skim the top surface ahead of the car; during the roll-in the fog parts round
//     the front tyres and swirls behind them (`wake`, settling ~2 s after the car stops).
//   - A few sprites, a fixed count set once (recycled, never added): low lumps along the bed's front edge, thin wisps
//     at the far left and right edges no higher than the bumper, a soft haze radiating a little off the bed's top
//     (Krish), and a very faint high haze. Each wraps left to right inside its own band, and its height limit is
//     checked at its current position, so nothing rises or wanders in front of the car. (Round 8's bug: a sprite's allowed rise was fixed where it spawned, at the frame's edges, and
//     it then drifted across the whole frame; after a few minutes the tall plumes covered the screen.)
// Seeded, so frames are repeatable; `time` can be frozen (?lookdev=1).
// createSmoke({ ground, fwd, right, front, bumperY, footprint }) -> { group, update({ time, lamps, lit, tint, car,
//   wheels, wake, frameH }), setDepth(texture, W, H, camera), dispose() }. `front`: the car's front at the end of its roll-in,
//   on the ground; `footprint`: the car's half length and half width (m), for its shadow.
import * as THREE from 'three';

/** A small seeded random (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The bed's top surface: its height above the ground as a share of the frame's height at the car (Krish: ~15 %). */
export const PLATFORM = 0.15;
/** Until the frame is known: the top at the 1440 x 900 stop framing (m). */
const TOP_DEFAULT = 0.33;
/** The bed's layers: height as a share of the top, opacity, and 0..1 from the bottom (the top one carries the light). */
export const BED = [
  { f: 0.25, alpha: 0.1, k: 0 },
  { f: 0.62, alpha: 0.075, k: 0.5 },
  { f: 1, alpha: 0.062, k: 1 },
];
/**
 * The sprites' bands, relative to the car's front at the end of its roll-in: lateral (m, screen right +) and along
 * the car's forward axis (m, toward the camera +); `top`: the highest any part of a sprite may reach above the ground
 * (m; null: the haze, faint enough to sit anywhere); `alpha`: its opacity. Each sprite wraps inside its band.
 */
export const SPRITES = [
  { name: 'front edge', n: 12, lat: [-4.2, 4.2], along: [1.0, 3.0], size: [0.5, 0.8], y: [0.06, 0.12], top: 0.35, alpha: [0.07, 0.12] },
  { name: 'left wisps', n: 5, lat: [-3.7, -2.5], along: [-3.0, -1.5], size: [0.5, 0.8], y: [0.12, 0.2], top: 'bumper', alpha: [0.06, 0.1] },
  { name: 'right wisps', n: 5, lat: [2.5, 3.7], along: [-3.0, -1.5], size: [0.5, 0.8], y: [0.12, 0.2], top: 'bumper', alpha: [0.06, 0.1] },
  { name: 'high haze', n: 4, lat: [-6, 6], along: [-9, -6], size: [4, 6], y: [1.2, 1.8], top: null, alpha: [0.02, 0.03] },
  // (Krish: "make the smoke radiate a bit") a soft haze over the bed's top surface, fading out RISE above it
  { name: 'rising haze', n: 14, lat: [-4.5, 4.5], along: [-2.0, 2.4], size: [0.9, 1.4], y: [0.26, 0.38], top: 'rise', alpha: [0.7, 0.95] },
];
/** How far the haze radiates above the bed's top (m). */
export const RISE = 0.12;
/** The bed's top (m above the ground) for a frame `frameH` m high at the car. */
export const bedTop = (frameH) => (frameH > 0 ? PLATFORM * frameH : TOP_DEFAULT);

/** Where a sprite starting at `r0` is at `time`, drifting at `speed` (m/s), wrapping inside [min, min + span). */
export function wrapInBand(r0, min, span, speed, time) {
  return min + ((((r0 - min + speed * time) % span) + span) % span);
}

/** A smoke puff texture: fractal value noise in a soft round falloff, in the alpha channel. */
function puffTexture(seed, size = 128) {
  const R = rng(seed);
  const G = 32;
  const grid = Array.from({ length: (G + 1) * (G + 1) }, R);
  const at = (x, y) => grid[(y % G) * (G + 1) + (x % G)];
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 4, ny = (y / size) * 4;
      let f = 0, amp = 0.55, fr = 1;
      for (let o = 0; o < 5; o++) { f += amp * noise(nx * fr + o * 7.1, ny * fr + o * 3.7); amp *= 0.5; fr *= 2; }
      const dx = x / size - 0.5, dy = y / size - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const fall = Math.max(0, 1 - r) ** 1.6;
      const a = Math.max(0, Math.min(1, (f - 0.36) * 2.4)) * fall;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// the soft fade against the car's depth, and the car's contact shadow: shared by the bed and the sprites
const common = /* glsl */ `
#include <packing>
uniform sampler2D uDepth;
uniform vec2 uRes, uFoot;
uniform float uNear, uFar, uSoft, uGround, uLit, uFade;
uniform vec3 uCar, uFwd, uRight, uTint, uLow, uHigh;
float soft(float viewZ, float range) {
  float d = texture2D(uDepth, gl_FragCoord.xy / uRes).x;
  float sceneZ = d >= 1.0 ? 1e4 : -perspectiveDepthToViewZ(d, uNear, uFar);
  return smoothstep(0.0, range, sceneZ - viewZ);
}
// 1 under the car (darkest between the wheels), 0 away from it
float under(vec3 p) {
  vec3 r = p - uCar;
  vec2 e = vec2(dot(r, uFwd) / uFoot.x, dot(r, uRight) / uFoot.y);
  return 1.0 - smoothstep(0.7, 1.0, length(e));
}`;

const bedVertex = /* glsl */ `
varying vec3 vWorld;
varying float vViewZ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const bedFragment = /* glsl */ `
${common}
uniform float uTime, uLayer, uOpacity, uWake;
uniform vec3 uFront;
uniform vec2 uW0, uW1, uL0, uL1;   // the front wheels and the lamps, (lateral, along) from uFront
varying vec3 vWorld;
varying float vViewZ;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s;
}
// the fog pushed aside round a front tyre and turned into a swirl behind it, while the car rolls
vec2 wakeAt(vec2 q, vec2 w) {
  vec2 d = q - w;
  float r2 = dot(d, d);
  vec2 o = d * inversesqrt(r2 + 1e-4);
  float f = exp(-r2 / 0.12) * uWake;
  float behind = exp(-d.x * d.x / 0.05) * exp(min(d.y, 0.0) / 1.2) * step(d.y, 0.0) * uWake;
  return q + (o * 0.22 + vec2(-o.y, o.x) * 0.3 * sign(d.x)) * f
           + vec2(sin(d.y * 6.0 + uTime * 1.3), cos(d.y * 5.0 - uTime)) * 0.16 * behind;
}
// a streak of a lamp's light skimming the fog's top ahead of the lamp
float streak(vec2 q, vec2 L) {
  float t = q.y - L.y;
  float w = 0.28 * (1.0 + 0.18 * max(t, 0.0));
  return exp(-(q.x - L.x) * (q.x - L.x) / (2.0 * w * w)) * smoothstep(0.0, 0.8, t) * exp(-max(t, 0.0) / 3.5);
}
void main() {
  vec3 rel = vWorld - uFront;
  vec2 q = vec2(dot(rel, uRight), dot(rel, uFwd));
  vec2 p = wakeAt(wakeAt(q, uW0), uW1);
  float drift = uTime * 0.1;
  float n = fbm(vec3((p.x - drift) * 0.55, p.y * 0.8, uTime * 0.04 + uLayer * 2.7));
  float n2 = fbm(vec3((p.x - drift * 1.6) * 1.6, p.y * 2.0, uTime * 0.07 + 5.0 + uLayer * 1.3));
  // lumps with thin gaps; the top layer patchier (its rolling surface)
  float dens = smoothstep(0.3 + 0.08 * uLayer, 0.7, n * 0.75 + n2 * 0.35);
  // out to the far sides, into the dark behind the car, and gone before the camera's own feet
  float edge = (1.0 - smoothstep(4.5, 8.0, abs(q.x))) * smoothstep(-9.5, -5.0, q.y) * (1.0 - smoothstep(3.4, 4.4, q.y));
  float parted = 1.0 - 0.45 * uWake * (exp(-dot(q - uW0, q - uW0) / 0.05) + exp(-dot(q - uW1, q - uW1) / 0.05));
  // the fog gathers round the car's base (the stage) and thins toward the camera, where the type sits; tight against
  // the body (a short soft fade), so it reaches the bumper and covers the tyres' bottom
  float stage = 1.0 - smoothstep(0.6, 3.2, q.y);
  float base = exp(-q.y * q.y / (2.0 * 0.9 * 0.9)) * (1.0 - smoothstep(1.4, 3.0, abs(q.x)));
  float sides = mix(0.4, 1.0, 1.0 - smoothstep(2.0, 5.0, abs(q.x)));
  float a = dens * edge * parted * uOpacity * (mix(0.12, 0.6, stage) * sides + 1.6 * base) * soft(vViewZ, uSoft * 0.35);  if (a < 0.002) discard;
  vec3 col = mix(uLow, uHigh, smoothstep(0.3, 0.8, n)) * mix(0.5, 1.0, edge) * mix(0.6, 1.0, stage);
  // the contact shadow: darker under the car, but still fog (seen under the front lip, it must not read as a gap)
  col *= 1.0 - 0.3 * under(vWorld);
  col += uLit * mix(vec3(1.0), uTint, 0.7) * (streak(q, uL0) + streak(q, uL1)) * 0.12 * (0.4 + 0.6 * uLayer);
  gl_FragColor = vec4(col, a * uFade);
}`;

const spriteVertex = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aParams;     // size, rotation at t = 0, rotation speed (rad/s), opacity
attribute vec4 aBand;       // the band's lateral start and span (m), drift speed (m/s), highest point (m above the
                            // ground; < 0: the rising haze, fading up to uRiseTop)
uniform float uTime;
uniform vec3 uRight, uCamRight, uCamUp;
varying vec2 vUv;
varying float vAlpha, vViewZ, vTop;
varying vec3 vWorld;
void main() {
  // drift left to right, wrapping inside its own band; the rising haze breathes up and down a little (no net drift)
  float r0 = dot(aCenter, uRight);
  float r = aBand.x + mod(r0 - aBand.x + aBand.z * uTime, aBand.y);
  vec3 c = aCenter + uRight * (r - r0);
  if (aBand.w < 0.0) c.y += 0.04 * sin(uTime * 0.35 + aParams.y);
  float ang = aParams.y + aParams.z * uTime;
  vec2 q = vec2(cos(ang) * position.x - sin(ang) * position.y, sin(ang) * position.x + cos(ang) * position.y) * aParams.x;
  // a camera-facing quad built in the world, so each fragment knows its height above the ground
  vec4 w = modelMatrix * vec4(c + uCamRight * q.x + uCamUp * q.y, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vUv = uv;
  float k = (r - aBand.x) / aBand.y;
  vAlpha = aParams.w * smoothstep(0.0, 0.15, k) * (1.0 - smoothstep(0.85, 1.0, k));   // the wrap never pops
  vViewZ = -mv.z;
  vTop = aBand.w;
  gl_Position = projectionMatrix * mv;
}`;

const spriteFragment = /* glsl */ `
${common}
uniform sampler2D uTex;
uniform float uBedTop, uRiseTop;
varying vec2 vUv;
varying float vAlpha, vViewZ, vTop;
varying vec3 vWorld;
void main() {
  float a = texture2D(uTex, vUv).a * vAlpha;
  // never above its band's limit, wherever it has drifted to; the rising haze thins steadily from the bed's top
  float h = vWorld.y - uGround;
  if (vTop < 0.0) a *= pow(1.0 - smoothstep(uBedTop - 0.05, uRiseTop, h), 1.6);
  else a *= 1.0 - smoothstep(vTop - 0.12, vTop, h);
  a *= soft(vViewZ, uSoft);
  if (a < 0.002) discard;
  vec3 col = mix(uLow, uHigh, smoothstep(0.15, 0.95, 1.0 - vUv.y));
  col *= 1.0 - 0.7 * under(vWorld) * (1.0 - smoothstep(0.1, 0.55, vWorld.y - uGround));
  gl_FragColor = vec4(col, a * uFade);
}`;

export function createSmoke({ ground, fwd, right, front, bumperY, footprint }) {
  const R = rng(5);
  const group = new THREE.Group();
  group.name = 'ignition-smoke';
  const shared = {
    uTime: { value: 0 }, uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.05 }, uFar: { value: 100 }, uSoft: { value: 0.15 }, uLit: { value: 0 }, uFade: { value: 1 },
    uGround: { value: ground }, uCar: { value: new THREE.Vector3() }, uFoot: { value: new THREE.Vector2(footprint[0], footprint[1]) },
    uFwd: { value: fwd.clone() }, uRight: { value: right.clone() }, uTint: { value: new THREE.Color('#ffffff') },
    uLow: { value: new THREE.Color('#2a2a2a') }, uHigh: { value: new THREE.Color('#4a4a4a') },
    uCamRight: { value: new THREE.Vector3(1, 0, 0) }, uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uFront: { value: front.clone() }, uWake: { value: 0 },
    uBedTop: { value: TOP_DEFAULT }, uRiseTop: { value: TOP_DEFAULT + RISE },
    uW0: { value: new THREE.Vector2() }, uW1: { value: new THREE.Vector2() },
    uL0: { value: new THREE.Vector2(-9, -9) }, uL1: { value: new THREE.Vector2(9, -9) },
  };
  const mats = [];
  const geos = [];

  // ---- the bed: flat planes in the world, from behind the car to the camera, wider than the frame
  const LAT = [-8.5, 8.5], ALONG = [-10, 4.6];
  // (built on the ground; each layer is lifted to its share of the top as the frame's size is known, in update)
  const corner = (l, a) => front.clone().addScaledVector(right, l).addScaledVector(fwd, a).setY(ground);
  const layers = [];
  for (const L of BED) {
    const g = new THREE.BufferGeometry();
    const c = [corner(LAT[0], ALONG[0]), corner(LAT[1], ALONG[0]), corner(LAT[1], ALONG[1]), corner(LAT[0], ALONG[1])];
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.flatMap((v) => v.toArray()), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.ShaderMaterial({
      vertexShader: bedVertex, fragmentShader: bedFragment,
      uniforms: { ...shared, uLayer: { value: L.k }, uOpacity: { value: L.alpha } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `ignition-fog-${L.k}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 17 + L.k * 2;          // the bottom layer first: the camera looks down onto the stack
    mesh.position.y = L.f * TOP_DEFAULT;
    group.add(mesh);
    layers.push({ mesh, f: L.f });
    mats.push(m); geos.push(g);
  }

  // ---- the sprites: a fixed count, each in its own band
  const textures = [11, 23, 37, 51].map((s) => puffTexture(s));
  const quad = new THREE.PlaneGeometry(1, 1);
  const lerp = (r, x) => r[0] + (r[1] - r[0]) * x;
  const perTex = textures.map(() => []);
  const f0 = front.dot(right);
  let i = 0;
  for (const B of SPRITES) {
    const top = B.top === 'bumper' ? bumperY - ground : B.top === 'rise' ? -1 : B.top ?? 99;
    for (let j = 0; j < B.n; j++, i++) {
      const size = lerp(B.size, R());
      // low sprites sit low enough that their whole quad stays under the band's top
      const y = top > 0 && top < 99 ? Math.min(lerp(B.y, R()), top - size / 2) : lerp(B.y, R());
      const c = front.clone().addScaledVector(fwd, lerp(B.along, R())).addScaledVector(right, lerp(B.lat, R()));
      c.y = ground + Math.max(y, 0.02);
      perTex[i % textures.length].push({
        c, size, rot: R() * Math.PI * 2, spin: (R() - 0.5) * (2 * Math.PI / 30), alpha: lerp(B.alpha, R()),
        band: [f0 + B.lat[0], B.lat[1] - B.lat[0], (B.lat[1] - B.lat[0]) / lerp([20, 40], R()), top],
      });
    }
  }
  textures.forEach((tex, k) => {
    const list = perTex[k];
    const g = new THREE.InstancedBufferGeometry().copy(quad);
    g.instanceCount = list.length;
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.c.toArray())), 3));
    g.setAttribute('aParams', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => [s.size, s.rot, s.spin, s.alpha])), 4));
    g.setAttribute('aBand', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.band)), 4));
    const m = new THREE.ShaderMaterial({
      vertexShader: spriteVertex, fragmentShader: spriteFragment, uniforms: { ...shared, uTex: { value: tex } },
      transparent: true, depthWrite: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `ignition-smoke-${k}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 22;
    group.add(mesh);
    mats.push(m); geos.push(g);
  });

  const v = new THREE.Vector3();
  const flat = (p, out) => { v.copy(p).sub(front); return out.set(v.dot(right), v.dot(fwd)); };
  /**
   * time (s): the smoke's clock; lamps: [{ pos }] (world); lit 0..1: the lamps on; tint: the health colour; car: its
   * centre on the ground; wheels: the front wheels' centres (world); wake 0..1: how much the rolling car stirs the fog;
   * frameH: the frame's height (m) at the car's front where its roll-in stops (the bed's top is a share of it);
   * fade 0..1: the whole platform's opacity (1: as always; the HUD's scan takes it to 0, spec 5F).
   */
  function update({ time, lamps, lit = 0, tint, car, wheels, wake = 0, frameH, fade = 1 }) {
    shared.uTime.value = time;
    shared.uFade.value = fade;
    const top = bedTop(frameH);
    if (top !== shared.uBedTop.value) {
      shared.uBedTop.value = top;
      shared.uRiseTop.value = top + RISE;
      for (const L of layers) L.mesh.position.y = L.f * top;
    }
    shared.uLit.value = lit;
    shared.uWake.value = wake;
    if (tint) shared.uTint.value.set(tint);
    lamps?.slice(0, 2).forEach((L, k) => flat(L.pos, shared[`uL${k}`].value));
    wheels?.slice(0, 2).forEach((w, k) => flat(w, shared[`uW${k}`].value));
    if (car) shared.uCar.value.copy(car);
  }
  /** The car's depth this frame (a DepthTexture), the drawing buffer's size and the camera (the soft fade, the quads). */
  function setDepth(texture, W, H, camera) {
    shared.uDepth.value = texture;
    shared.uRes.value.set(W, H);
    shared.uNear.value = camera.near;
    shared.uFar.value = camera.far;
    shared.uCamRight.value.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    shared.uCamUp.value.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  }
  function dispose() {
    mats.forEach((m) => m.dispose());
    geos.forEach((g) => g.dispose());
    textures.forEach((t) => t.dispose());
    quad.dispose();
    group.removeFromParent();
  }
  return { group, update, setDepth, dispose };
}
