// The ignition intro's headlamps (spec 5D add-on 4 §3): lamp kit v2 (public/intro/lamp/lamp-{left,right}-*, Krish's
// own images, one per side, with alpha) on the hero coupe's rebuilt lamp zone (lampZone.js, scripts/build-hero.sh).
// The opening is the lamp's own outline, so the image just fills the recess's back plane (lamp_face_*: its UVs run
// 0..1 across the outline's box in the image, lamp-outline.json):
//   - base (opaque): the lamp switched off, at the room's light level (~0.3, a little up as the car comes out of the
//     dark); where the kit's own alpha is clear (a cut-away bracket) the housing's dark;
//   - emission (additive, HDR): the light the lamp adds (on − off), revealed by the lid, tinted to the health colour
//     while the hottest centres stay near-white (healthy = white), gained so the rings and the LED strip bloom.
// The lid (Spec 5A's wake): its edge parallel to the LED strip along the outline's top edge, rising from below the lamp
// to above it as the lamp wakes. The recess walls (lamp_bowl_*) are dark smoked chrome, the rim (lamp_rim_*) is body
// paint, the glass (lamp_glass_*) a clear coat over it all.
//
// createImageLamps({ paint, outline }) -> { group, lamps, update(t, colors, reduced, room), onScreen(camera, W, H),
//   faces, texturesReady, dispose() }: the same shape as lamps.js's createLamps. `outline`: lamp-outline.json.
import * as THREE from 'three';
import { ringFill } from './wake.js';

const KIT = '/intro/lamp/';
export const OUTLINE_URL = `${KIT}lamp-outline.json`;
/** The lamps' aim (forward and a little down): the smoke's light streaks follow it. */
const BEAM_DIP = (7 * Math.PI) / 180;
const FACE = /^lamp_face_([LR])$/;

/** The outline's top edge in its box (u across, v down): v = k u + b, fitted over its upper middle. */
export function topEdge(points) {
  const top = points.filter(([u, v]) => v < 0.45 && u > 0.15 && u < 0.85);
  const n = top.length;
  const mu = top.reduce((s, p) => s + p[0], 0) / n, mv = top.reduce((s, p) => s + p[1], 0) / n;
  const k = top.reduce((s, [u, v]) => s + (u - mu) * (v - mv), 0) / top.reduce((s, [u]) => s + (u - mu) ** 2, 0);
  return { k, b: mv - k * mu };
}
/** The lid's edge (v = k u + e) from shut (below the whole lamp) to open (above it), for lid 0..1. */
export function lidEdge(k, lid) {
  const shut = 1.06 - Math.min(0, k), open = -0.06 - Math.max(0, k);
  return shut + (open - shut) * lid;
}

// (spec 5F: both shaders take a clipping plane, the HUD's scan line removes the coupé behind it)
const vertexShader = /* glsl */ `
#include <clipping_planes_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;

const common = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform sampler2D uOff, uOn;
uniform vec4 uBox;         // the outline's box in the image's UVs: u0, v0 (top), u1, v1 (bottom)
uniform float uLit, uK, uEdge;
varying vec2 vUv;          // across the outline's box, v down (glTF's convention: the exporter flips Blender's)
vec2 kitUv() { return vec2(mix(uBox.x, uBox.z, vUv.x), mix(uBox.y, uBox.w, vUv.y)); }
// the lid: revealed below an edge parallel to the LED strip
float lidMask() {
  float v = vUv.y;
  return smoothstep(-0.04, 0.04, v - (uK * vUv.x + uEdge));
}`;

const baseShader = /* glsl */ `
${common}
uniform float uAmb;
void main() {
  #include <clipping_planes_fragment>
  vec4 off = texture2D(uOff, kitUv());
  gl_FragColor = vec4(mix(vec3(0.012), off.rgb, off.a) * uAmb, 1.0);
}`;

const emissionShader = /* glsl */ `
${common}
uniform vec3 uTint;
uniform float uGain;
void main() {
  #include <clipping_planes_fragment>
  if (uLit <= 0.0) discard;
  vec2 uv = kitUv();
  vec4 on = texture2D(uOn, uv), off = texture2D(uOff, uv);
  vec3 g = max(on.rgb * on.a - off.rgb * off.a, 0.0);
  float y = dot(g, vec3(0.2126, 0.7152, 0.0722));
  // tinted, the hottest centres kept near-white (healthy: uTint is white)
  vec3 tinted = mix(uTint * y, vec3(y), smoothstep(0.75, 1.0, y));
  // only the bright light (rings, projector, strip) is gained past the bloom threshold
  float gain = mix(1.2, uGain, smoothstep(0.35, 0.8, y));
  gl_FragColor = vec4(tinted * gain * uLit * lidMask(), 0.0);
}`;

const ADDITIVE = {
  transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

export function createImageLamps({ paint, outline }) {
  const group = new THREE.Group();
  group.name = 'ignition-lamps';
  const loader = new THREE.TextureLoader();
  const loading = [];
  const tex = (name, srgb = true) => {
    let done;
    loading.push(new Promise((res) => { done = res; }));
    const t = loader.load(KIT + name, done, undefined, done);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const textures = [];
  const mats = [];
  // the recess walls and the glass (5D add-on 4 §2 steps 5 and 7)
  const bowl = new THREE.MeshPhysicalMaterial({ color: '#0c0d10', metalness: 0.9, roughness: 0.35, envMapIntensity: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#000000', metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6,
    transparent: true, opacity: 0.16, depthWrite: false,
  });
  mats.push(bowl, glass);
  paint.updateMatrixWorld(true);
  const eyes = [];
  paint.traverse((o) => {
    if (!o.isMesh) return;
    if (/^lamp_bowl_/.test(o.name)) { o.material = bowl; return; }
    if (/^lamp_glass_/.test(o.name)) { o.material = glass; o.renderOrder = 12; return; }
    const m = FACE.exec(o.name);
    if (!m) return;
    const side = m[1] === 'R' ? 'right' : 'left';
    const O = outline[side];
    const [iw, ih] = O.image, [x0, y0, x1, y1] = O.box;
    const off = tex(`lamp-${side}-off.png`), on = tex(`lamp-${side}-on.png`), mask = tex(`lamp-${side}-mask.png`, false);
    textures.push(off, on, mask);
    // the box in the image's UVs (flipY: v = 1 at the image's top)
    const boxUv = new THREE.Vector4(x0 / iw, 1 - y0 / ih, x1 / iw, 1 - y1 / ih);
    const { k } = topEdge(O.points);
    const shared = () => ({ uOff: { value: off }, uOn: { value: on }, uBox: { value: boxUv }, uLit: { value: 0 }, uK: { value: k }, uEdge: { value: lidEdge(k, 0) } });
    const base = new THREE.ShaderMaterial({ vertexShader, fragmentShader: baseShader, clipping: true, uniforms: { ...shared(), uAmb: { value: 0.3 } } });
    const emission = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: emissionShader, clipping: true, ...ADDITIVE,
      uniforms: { ...shared(), uTint: { value: new THREE.Color('#ffffff') }, uGain: { value: 3.6 } },
    });
    o.material = base;
    const light = new THREE.Mesh(o.geometry, emission);
    light.name = `ignition-light-${o.name}`;
    light.renderOrder = 11;
    o.add(light);
    mats.push(base, emission);
    const pos = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    eyes.push({ side, o, base, emission, k, pos, mask, boxUv });
  });
  eyes.sort((a, b) => (a.side === 'left' ? -1 : 1) - (b.side === 'left' ? -1 : 1));
  const fwd = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0);
  const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
  if (import.meta.env?.DEV) console.info('[ignition] hero lamps:', eyes.map((e) => `${e.side} ${e.o.name}`).join(', '));

  const tint = new THREE.Color();
  let key = '';
  /** t: seconds since the wake started (< 0 or null: engine off); room 0..1: the car out of the dark. */
  function update(t, colors, reduced = false, room = 0) {
    const c = colors ?? { tube: '#E6EEFF' };
    if (c.tube !== key) { key = c.tube; tint.set(c.tube); }
    const off = t == null || t < 0;
    const lid = off ? 0 : reduced ? 1 : ringFill(t, 0);
    const lit = off ? 0 : reduced ? Math.min(1, t / 0.3) : Math.min(1, t / 0.2);
    for (const e of eyes) {
      e.base.uniforms.uAmb.value = 0.28 + 0.12 * room;
      const u = e.emission.uniforms;
      u.uLit.value = lit;
      u.uEdge.value = lidEdge(e.k, lid);
      u.uTint.value.copy(tint);
    }
  }

  const v = new THREE.Vector3();
  const box = new THREE.Box3().setFromObject(paint);
  /** Each lamp's centre on screen in CSS px, and the car's width there. */
  function onScreen(camera, W, H) {
    const at = (p) => { v.copy(p).applyMatrix4(group.matrixWorld).project(camera); return { x: (v.x + 1) * W / 2, y: (1 - v.y) * H / 2 }; };
    const c = box.getCenter(new THREE.Vector3());
    const a = at(new THREE.Vector3(c.x, c.y, box.max.z)), b = at(new THREE.Vector3(c.x, c.y, box.min.z));
    return { lamps: eyes.map((e) => at(e.pos)), carW: Math.abs(b.x - a.x) };
  }

  function dispose() {
    mats.forEach((m) => m.dispose());
    textures.forEach((x) => x.dispose());
    group.removeFromParent();
  }
  const lamps = eyes.map((e) => ({ pos: e.pos.clone(), dir: dir.clone() }));
  return {
    group, lamps, update, onScreen, dispose,
    faces: eyes.map((e) => ({ mesh: e.o, mask: e.mask, boxUv: e.boxUv })),
    texturesReady: Promise.all(loading),
  };
}
