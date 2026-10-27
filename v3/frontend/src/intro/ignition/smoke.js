// The ignition intro's smoke (spec 5D §5): thick, lumpy grey smoke in the 3-D scene, so the car sits in it.
//   - four smoke textures made at startup on a canvas (fractal noise in a soft round falloff, 256 x 256);
//   - ~100 large camera-facing sprites in three layers: behind the car, around its bumper, close to the camera
//     (largest and faintest); densest low down, rising at the sides (a little higher on the right), thinner in the
//     middle so the car's front stays readable;
//   - normal blending, no depth writes, a soft-particle fade against the car's depth (a depth pre-pass at half
//     resolution, scene.js), so no sprite cuts the body with a hard line;
//   - a slow drift left to right with a gentle rotation (20-40 s cycles), brighter near the lamps' beams.
// Seeded, so frames are repeatable; `time` can be frozen (?lookdev=1).
// createSmoke({ ground, centre, fwd, right, front }) -> { group, update(time, lampsWorld, lit), setDepth(texture,
//   W, H, camera), dispose() }. `front`: the car's front at the end of its roll-in, on the ground.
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

/** A smoke puff texture: fractal value noise in a soft round falloff, in the alpha channel. */
function puffTexture(seed, size = 256) {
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
      const a = Math.max(0, Math.min(1, (f - 0.36) * 2.4)) * fall;   // contrasty: lumps and curls, not an even haze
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

const vertexShader = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aParams;     // size, rotation at t = 0, rotation speed (rad/s), opacity
attribute float aSpeed;     // drift along the screen's right (m/s)
uniform float uTime, uMinR, uSpan;
uniform vec3 uRight;
varying vec2 vUv;
varying float vAlpha, vViewZ;
varying vec3 vWorld;
void main() {
  // drift left to right, wrapping round the band
  float r0 = dot(aCenter, uRight);
  float r = uMinR + mod(r0 - uMinR + aSpeed * uTime, uSpan);
  vec3 c = aCenter + uRight * (r - r0);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  float ang = aParams.y + aParams.z * uTime;
  vec2 q = vec2(cos(ang) * position.x - sin(ang) * position.y, sin(ang) * position.x + cos(ang) * position.y);
  mv.xy += q * aParams.x;
  vUv = uv;
  // fade in and out at the band's ends, so the wrap never pops
  float k = (r - uMinR) / uSpan;
  vAlpha = aParams.w * smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.88, 1.0, k));
  vViewZ = -mv.z;
  vWorld = c;
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = /* glsl */ `
#include <packing>
uniform sampler2D uTex, uDepth;
uniform vec2 uRes;
uniform float uNear, uFar, uSoft, uLit;
uniform vec3 uLow, uHigh;
uniform vec3 uL0, uL1, uD0, uD1;
varying vec2 vUv;
varying float vAlpha, vViewZ;
varying vec3 vWorld;
float beam(vec3 p, vec3 L, vec3 d) {
  vec3 w = p - L;
  float t = max(dot(w, d), 0.0);
  return exp(-dot(w - d * t, w - d * t) / (2.0 * 0.55 * 0.55)) * smoothstep(0.0, 0.6, t) * exp(-t / 4.0);
}
void main() {
  float a = texture2D(uTex, vUv).a * vAlpha;
  if (a < 0.003) discard;
  // soft particles: fade out where the sprite reaches the car's surface
  float d = texture2D(uDepth, gl_FragCoord.xy / uRes).x;
  float sceneZ = d >= 1.0 ? 1e4 : -perspectiveDepthToViewZ(d, uNear, uFar);
  a *= smoothstep(0.0, uSoft, sceneZ - vViewZ);
  // grey, softly lit from above, a little brighter in the lamps' beams
  vec3 col = mix(uLow, uHigh, smoothstep(0.15, 0.95, 1.0 - vUv.y));
  col *= 1.0 + 0.6 * uLit * (beam(vWorld, uL0, uD0) + beam(vWorld, uL1, uD1));
  gl_FragColor = vec4(col, a);
}`;

export function createSmoke({ ground, fwd, right, front }) {
  const R = rng(5);
  const group = new THREE.Group();
  group.name = 'ignition-smoke';
  const textures = [11, 23, 37, 51].map((s) => puffTexture(s));
  const geometry = new THREE.PlaneGeometry(1, 1);
  const minR = -6.5, span = 13;
  const shared = {
    uTime: { value: 0 }, uMinR: { value: minR + front.dot(right) }, uSpan: { value: span }, uRight: { value: right.clone() },
    uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 100 },
    uSoft: { value: 0.45 }, uLit: { value: 0 },
    uLow: { value: new THREE.Color('#2a2a2a') }, uHigh: { value: new THREE.Color('#5a5a5a') },
    uL0: { value: new THREE.Vector3() }, uL1: { value: new THREE.Vector3() },
    uD0: { value: new THREE.Vector3(1, 0, 0) }, uD1: { value: new THREE.Vector3(1, 0, 0) },
  };
  // the three layers: [count, along fwd from the car's front (m), size (m), opacity, height above the ground (m)]
  const LAYERS = [
    // (5D look-dev round 1: far too faint and even against the target: thicker, larger, lumpier)
    // (round 3: higher and denser it hazed the whole frame; the target is dark above the car)
    { n: 40, along: [-3.2, -0.8], size: [2.2, 3.4], alpha: [0.22, 0.4], y: [-0.1, 0.45] },  // behind the car
    { n: 48, along: [-0.2, 1.1], size: [1.6, 2.8], alpha: [0.6, 0.9], y: [-0.15, 0.35] },   // around the bumper
    { n: 30, along: [2.2, 4.4], size: [3.0, 5.0], alpha: [0.22, 0.38], y: [-0.5, 0.15] },   // close to the camera (round 2: denser at the bottom)
  ];
  const lerp = (r, x) => r[0] + (r[1] - r[0]) * x;
  const perTex = textures.map(() => []);
  for (const L of LAYERS) {
    for (let i = 0; i < L.n; i++) {
      const lat = minR + span * R();
      const side = Math.abs(lat);
      // thinner in the middle (the car's front stays readable), rising at the sides, a little higher on the right
      const rise = Math.max(0, side - 1.8) * (lat > 0 ? 0.42 : 0.34);
      const thin = 0.45 + 0.55 * Math.min(1, Math.max(0, (side - 0.5) / 1.6));
      const c = front.clone().addScaledVector(fwd, lerp(L.along, R())).addScaledVector(right, lat);
      c.y = ground + lerp(L.y, R()) + rise;
      perTex[i % textures.length].push({
        c, size: lerp(L.size, R()) * (1 + 0.25 * rise), rot: R() * Math.PI * 2,
        spin: (R() - 0.5) * (2 * Math.PI / 30), alpha: lerp(L.alpha, R()) * thin,
        speed: span / lerp([20, 40], R()) * 0.25,                // a slow drift: a quarter of the band per cycle
      });
    }
  }
  const meshes = textures.map((tex, k) => {
    const list = perTex[k];
    const g = new THREE.InstancedBufferGeometry().copy(geometry);
    g.instanceCount = list.length;
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.c.toArray())), 3));
    g.setAttribute('aParams', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => [s.size, s.rot, s.spin, s.alpha])), 4));
    g.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(new Float32Array(list.map((s) => s.speed)), 1));
    const m = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { ...shared, uTex: { value: tex } },
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `ignition-smoke-${k}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    group.add(mesh);
    return mesh;
  });

  /** time (s): the smoke's clock; lampsWorld: [{ pos, dir }] (world); lit 0..1: the lamps on. */
  function update(time, lampsWorld, lit) {
    shared.uTime.value = time;
    shared.uLit.value = lit;
    lampsWorld?.slice(0, 2).forEach((L, i) => { shared[`uL${i}`].value.copy(L.pos); shared[`uD${i}`].value.copy(L.dir); });
  }
  /** The car's depth this frame (a DepthTexture), the drawing buffer's size and the camera, for the soft fade. */
  function setDepth(texture, W, H, camera) {
    shared.uDepth.value = texture;
    shared.uRes.value.set(W, H);
    shared.uNear.value = camera.near;
    shared.uFar.value = camera.far;
  }
  function dispose() {
    meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
    textures.forEach((t) => t.dispose());
    geometry.dispose();
    group.removeFromParent();
  }
  return { group, update, setDepth, dispose };
}
