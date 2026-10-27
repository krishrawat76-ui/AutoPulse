// The ignition intro's smoke (spec 5D §5, placed as a ground bed per the 5D add-on §4): lumpy grey smoke lying on the
// ground, so the car is parked in it rather than floating above it.
//   - four smoke textures made at startup on a canvas (fractal noise in a soft round falloff, 256 x 256);
//   - ~100 large camera-facing sprites: behind the car, a bed crossing the lower bumper and the wheels, and close to
//     the camera (largest and faintest); all low: the density falls off with height, dense from the ground to the
//     bumper line, gone by the bottom of the lamps; only the plumes at the left and right edges rise higher (a little
//     more on the right);
//   - the ground under the car darkens the smoke there (its contact shadow), and two soft pools of the lamps' light
//     on the ground just ahead of them light the bed from inside;
//   - normal blending, no depth writes, a soft-particle fade against the car's depth (a depth pre-pass at half
//     resolution, scene.js), so no sprite cuts the body with a hard line;
//   - a slow drift left to right with a gentle rotation (20-40 s cycles), brighter near the lamps' beams.
// Seeded, so frames are repeatable; `time` can be frozen (?lookdev=1).
// createSmoke({ ground, fwd, right, front, bumperY, lampBottomY, footprint }) -> { group, update(time, lampsWorld, lit,
//   carCentre), setDepth(texture, W, H, camera), dispose() }. `front`: the car's front at the end of its roll-in, on
//   the ground; `footprint`: the car's half length and half width (m), for its shadow.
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
attribute vec2 aDrift;      // drift speed along the screen's right (m/s), how far this sprite may rise (a side plume)
uniform float uTime, uMinR, uSpan;
uniform vec3 uRight, uCamRight, uCamUp;
varying vec2 vUv;
varying float vAlpha, vViewZ, vRise;
varying vec3 vWorld;
void main() {
  // drift left to right, wrapping round the band
  float r0 = dot(aCenter, uRight);
  float r = uMinR + mod(r0 - uMinR + aDrift.x * uTime, uSpan);
  vec3 c = aCenter + uRight * (r - r0);
  float ang = aParams.y + aParams.z * uTime;
  vec2 q = vec2(cos(ang) * position.x - sin(ang) * position.y, sin(ang) * position.x + cos(ang) * position.y) * aParams.x;
  // a camera-facing quad built in the world, so each fragment knows its height above the ground
  vec4 w = modelMatrix * vec4(c + uCamRight * q.x + uCamUp * q.y, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vUv = uv;
  float k = (r - uMinR) / uSpan;
  vAlpha = aParams.w * smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.88, 1.0, k));   // the wrap never pops
  vViewZ = -mv.z;
  vRise = aDrift.y;
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = /* glsl */ `
#include <packing>
uniform sampler2D uTex, uDepth;
uniform vec2 uRes;
uniform float uNear, uFar, uSoft, uLit, uGround, uBumper, uLampBottom;
uniform vec3 uLow, uHigh;
uniform vec3 uL0, uL1, uD0, uD1, uCar;
uniform vec2 uFoot;         // the car's half length, half width (m)
uniform vec3 uFwd, uRightW;
varying vec2 vUv;
varying float vAlpha, vViewZ, vRise;
varying vec3 vWorld;
float beam(vec3 p, vec3 L, vec3 d) {
  vec3 w = p - L;
  float t = max(dot(w, d), 0.0);
  return exp(-dot(w - d * t, w - d * t) / (2.0 * 0.55 * 0.55)) * smoothstep(0.0, 0.6, t) * exp(-t / 4.0);
}
// a pool of the lamp's light on the ground just ahead of it
float pool(vec3 p, vec3 L, vec3 d) {
  vec3 g = L + normalize(vec3(d.x, 0.0, d.z)) * 0.9;
  vec2 dq = p.xz - g.xz;
  return exp(-dot(dq, dq) / (2.0 * 0.6 * 0.6));
}
void main() {
  float a = texture2D(uTex, vUv).a * vAlpha;
  if (a < 0.003) discard;
  // a ground bed: dense to the bumper line, gone by the bottom of the lamps (higher only for the side plumes)
  float h = vWorld.y - vRise;
  a *= 1.0 - smoothstep(uBumper, uLampBottom, h);
  // soft particles: fade out where the sprite reaches the car's surface
  float d = texture2D(uDepth, gl_FragCoord.xy / uRes).x;
  float sceneZ = d >= 1.0 ? 1e4 : -perspectiveDepthToViewZ(d, uNear, uFar);
  a *= smoothstep(0.0, uSoft, sceneZ - vViewZ);
  if (a < 0.003) discard;
  // grey, softly lit from above, a little brighter in the lamps' beams and over their pools on the ground
  vec3 col = mix(uLow, uHigh, smoothstep(0.15, 0.95, 1.0 - vUv.y));
  float low = 1.0 - smoothstep(0.0, 0.45, vWorld.y - uGround);
  col *= 1.0 + uLit * (0.6 * (beam(vWorld, uL0, uD0) + beam(vWorld, uL1, uD1)) + 0.7 * low * (pool(vWorld, uL0, uD0) + pool(vWorld, uL1, uD1)));
  // the car's contact shadow: darker under the body, darkest between the wheels, low down
  vec3 rel = vWorld - uCar;
  vec2 e = vec2(dot(rel, uFwd) / uFoot.x, dot(rel, uRightW) / uFoot.y);
  float under = (1.0 - smoothstep(0.6, 1.15, length(e))) * (1.0 - smoothstep(0.1, 0.55, vWorld.y - uGround));
  col *= 1.0 - 0.7 * under;
  gl_FragColor = vec4(col, a);
}`;

export function createSmoke({ ground, fwd, right, front, bumperY, lampBottomY, footprint }) {
  const R = rng(5);
  const group = new THREE.Group();
  group.name = 'ignition-smoke';
  const textures = [11, 23, 37, 51].map((s) => puffTexture(s));
  const geometry = new THREE.PlaneGeometry(1, 1);
  const minR = -6.5, span = 13;
  const shared = {
    uTime: { value: 0 }, uMinR: { value: minR + front.dot(right) }, uSpan: { value: span }, uRight: { value: right.clone() },
    uCamRight: { value: new THREE.Vector3(1, 0, 0) }, uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 100 },
    // a short soft fade (0.45 m cleared the smoke just in front of the bumper, round 7)
    uSoft: { value: 0.15 }, uLit: { value: 0 },
    uGround: { value: ground }, uBumper: { value: bumperY }, uLampBottom: { value: lampBottomY },
    uLow: { value: new THREE.Color('#2a2a2a') }, uHigh: { value: new THREE.Color('#5a5a5a') },
    uL0: { value: new THREE.Vector3() }, uL1: { value: new THREE.Vector3() },
    uD0: { value: new THREE.Vector3(1, 0, 0) }, uD1: { value: new THREE.Vector3(1, 0, 0) },
    uCar: { value: new THREE.Vector3() }, uFoot: { value: new THREE.Vector2(footprint[0], footprint[1]) },
    uFwd: { value: fwd.clone() }, uRightW: { value: right.clone() },
  };
  // the layers (centres relative to the car's front at the end of its roll-in, heights above the ground):
  // [count, along fwd (m), size (m), opacity, height (m)]
  const LAYERS = [
    { n: 26, along: [-3.2, -1.0], size: [2.0, 3.0], alpha: [0.3, 0.5], y: [-0.25, 0.2] },     // behind the car
    // (round 7: lying below the bumper the car looked parked above the smoke; it now crosses the lower bumper)
    { n: 52, along: [-1.4, 0.8], size: [1.4, 2.4], alpha: [0.65, 0.95], y: [-0.2, 0.3] },    // the bed: lower bumper, wheels
    { n: 26, along: [2.0, 4.0], size: [3.0, 5.0], alpha: [0.2, 0.35], y: [-0.7, -0.05] },     // close to the camera
  ];
  const lerp = (r, x) => r[0] + (r[1] - r[0]) * x;
  const perTex = textures.map(() => []);
  for (const L of LAYERS) {
    for (let i = 0; i < L.n; i++) {
      const lat = minR + span * R();
      const side = Math.abs(lat);
      // the side plumes may rise (a little more on the right); the middle stays a low bed
      const rise = Math.max(0, side - 2.2) * (lat > 0 ? 0.6 : 0.48);
      const c = front.clone().addScaledVector(fwd, lerp(L.along, R())).addScaledVector(right, lat);
      c.y = ground + lerp(L.y, R()) + rise;
      perTex[i % textures.length].push({
        c, size: lerp(L.size, R()) * (1 + 0.2 * rise), rot: R() * Math.PI * 2,
        spin: (R() - 0.5) * (2 * Math.PI / 30), alpha: lerp(L.alpha, R()),
        speed: span / lerp([20, 40], R()) * 0.25, rise,
      });
    }
  }
  const meshes = textures.map((tex, k) => {
    const list = perTex[k];
    const g = new THREE.InstancedBufferGeometry().copy(geometry);
    g.instanceCount = list.length;
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.c.toArray())), 3));
    g.setAttribute('aParams', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => [s.size, s.rot, s.spin, s.alpha])), 4));
    g.setAttribute('aDrift', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => [s.speed, s.rise])), 2));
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

  /** time (s): the smoke's clock; lampsWorld: [{ pos, dir }] (world); lit 0..1: the lamps on; carCentre: on the ground. */
  function update(time, lampsWorld, lit, carCentre) {
    shared.uTime.value = time;
    shared.uLit.value = lit;
    lampsWorld?.slice(0, 2).forEach((L, i) => { shared[`uL${i}`].value.copy(L.pos); shared[`uD${i}`].value.copy(L.dir); });
    if (carCentre) shared.uCar.value.copy(carCentre);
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
    meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
    textures.forEach((t) => t.dispose());
    geometry.dispose();
    group.removeFromParent();
  }
  return { group, update, setDepth, dispose };
}
