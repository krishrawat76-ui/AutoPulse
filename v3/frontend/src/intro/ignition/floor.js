// The ignition intro's floor (spec 5A, Krish's rework: "the floor reflects that bit of light", ref the M4 photo):
// dark wet concrete that only ever adds light, so the DOM mist behind the transparent canvas still shows through.
//   - a mirror of the scene (three's Reflector, half resolution, mipmapped), blurred more the further from the car,
//     broken up by a wet / dry noise, at low strength: the lamps and the car's highlights in the ground;
//   - the lamps' light pool in the health colour: an ellipse on the ground ahead of each lamp along its aim, and a
//     soft glow under the bumper;
//   - all of it fading to nothing a few metres from the car and toward the camera.
// createFloor({ ground }) -> { mesh, update(lampsWorld, carFront, colors, glow), setSize(W, H), dispose() }
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const SHADER = {
  name: 'IgnitionFloor',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uPool: { value: new THREE.Color() },
    uGlow: { value: 0 },
    uRefl: { value: 0.1 },
    uL0: { value: new THREE.Vector3() }, uL1: { value: new THREE.Vector3() },
    uD0: { value: new THREE.Vector2(1, 0) }, uD1: { value: new THREE.Vector2(1, 0) },
    uCar: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uPool;
    uniform float uGlow, uRefl;
    uniform vec3 uL0, uL1, uCar;
    uniform vec2 uD0, uD1;
    varying vec4 vUv;
    varying vec3 vWorld;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1 + 1.7) + 0.2 * noise(p * 4.3 + 3.1); }
    // one lamp's pool: an ellipse ahead of it along its aim, widening with distance
    float pool(vec2 q, vec3 L, vec2 d) {
      vec2 rel = q - L.xz;
      float along = dot(rel, d);
      float lat = dot(rel, vec2(-d.y, d.x));
      float w = 0.3 + 0.16 * max(along, 0.0);
      return exp(-pow(along - 0.7, 2.0) / (2.0 * 0.85 * 0.85)) * exp(-lat * lat / (2.0 * w * w)) * smoothstep(-0.6, 0.15, along);
    }
    void main() {
      vec2 q = vWorld.xz;
      float fromCar = distance(q, uCar.xz);
      float fade = 1.0 - smoothstep(2.0, 6.0, fromCar);
      if (fade <= 0.0) discard;
      // wet and dry patches, large and soft (fine noise here breaks the reflection into speckles)
      float wet = 0.5 + 0.5 * smoothstep(0.3, 0.7, fbm(q * 0.8));
      float grit = 0.85 + 0.15 * noise(q * 38.0);
      // the mirror, blurred through its mipmaps (smooth even for a small bright lamp; sparse taps scatter it into
      // speckles), more away from the contact with the car, plus a few taps to soften the mip steps
      float k = clamp(fromCar / 4.0, 0.0, 1.0);
      float bias = mix(1.5, 3.5, k);
      float rad = (0.006 + 0.02 * k) * vUv.w;
      vec3 refl = texture2DProj(tDiffuse, vUv, bias).rgb;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7854 + 0.39;
        float s = i < 4 ? 0.5 : 1.0;
        refl += texture2DProj(tDiffuse, vUv + vec4(vec2(cos(a), sin(a)) * rad * s, 0.0, 0.0), bias).rgb;
      }
      refl /= 9.0;
      float under = exp(-pow(distance(q, uCar.xz), 2.0) / (2.0 * 0.8 * 0.8));
      // only the lamps' drop-off reaches the ground: faint (Krish's target: no bright glow on the floor)
      float light = (pool(q, uL0, uD0) + pool(q, uL1, uD1)) * 0.05 + under * 0.015;
      vec3 col = refl * uRefl * wet + uPool * light * uGlow * grit * (0.75 + 0.25 * wet);
      gl_FragColor = vec4(col * fade, 0.0);
    }`,
};

/** `hidden(o)`: what the mirror leaves out (the lamps' halos: their stencil test has no stencil buffer in the
 *  mirror's render target, so there they would fill their whole plane). */
export function createFloor({ ground, hidden = () => false }) {
  const geometry = new THREE.PlaneGeometry(40, 40);
  const mesh = new Reflector(geometry, { shader: SHADER, textureWidth: 512, textureHeight: 512, clipBias: 0.003, multisample: 0 });
  mesh.name = 'ignition-floor';
  const tex = mesh.getRenderTarget().texture;          // mipmapped: the blur (see the shader)
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mirror = mesh.onBeforeRender;
  const off = [];
  mesh.onBeforeRender = (renderer, scene, camera, ...rest) => {
    scene.traverseVisible((o) => { if (hidden(o)) off.push(o); });
    off.forEach((o) => { o.visible = false; });
    mirror.call(mesh, renderer, scene, camera, ...rest);
    off.forEach((o) => { o.visible = true; });
    off.length = 0;
  };
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = ground + 0.001;
  mesh.renderOrder = -1;
  const m = mesh.material;
  // additive: the floor only ever adds light, so the mist behind the transparent canvas still shows
  Object.assign(m, {
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const u = m.uniforms;
  const pool = new THREE.Color();
  let key = '';

  /** lampsWorld: [{ pos: Vector3, dir: Vector3 }] (world); carFront: Vector3 on the ground; glow 0..1. */
  function update(lampsWorld, carFront, colors, glow) {
    if (colors && colors.bloom !== key) { key = colors.bloom; pool.set(colors.bloom); }
    u.uPool.value.copy(pool);
    u.uGlow.value = glow;
    lampsWorld.slice(0, 2).forEach((L, i) => {
      u[`uL${i}`].value.copy(L.pos);
      u[`uD${i}`].value.set(L.dir.x, L.dir.z).normalize();
    });
    u.uCar.value.copy(carFront);
  }
  /** The mirror at half the canvas's resolution. */
  function setSize(W, H) {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    mesh.getRenderTarget().setSize(Math.max(64, Math.round((W * dpr) / 2)), Math.max(64, Math.round((H * dpr) / 2)));
  }
  function dispose() { geometry.dispose(); mesh.dispose(); mesh.removeFromParent(); }
  return { mesh, update, setSize, dispose };
}
