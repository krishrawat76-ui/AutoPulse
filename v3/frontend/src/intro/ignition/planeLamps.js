// Round 8's headlamps (spec 5D add-on), kept behind dev ?lamps=plane for comparison: Krish's lamp kit on a flat
// plane in front of the model's lamp opening (add-on 3 replaced it with imageLamps.js, the image projected onto the
// model's own lens). Photographic images of one lamp, off and lit, registered to each other, with a shared housing
// mask (public/intro/lamp/). Code only lights, tints and animates them. One plane per lamp, two materials on it:
//   - base (normal blending, alpha = the mask): the lamp switched off, at the scene's light level (an ambient term
//     ~0.3, up a little as the car comes out of the dark), so the dim chrome housing reads as in the target;
//   - emission (additive, HDR): the light the lamp adds, on − off, revealed by the lid and gained so the rings and the
//     LED strip cross the bloom threshold; tinted to the health colour while the hottest centres stay near-white,
//     as coloured LEDs photograph (healthy = white).
// The lid (Spec 5A's wake): its edge runs parallel to the LED strip in the image (slope −0.26, ~15°), rising from
// the bottom of the lamp to above the strip as the lamp wakes. The image is the viewer's right-hand lamp (grille side
// on the left, tall outer end on the right); the left-hand lamp is the same image mirrored, lid and all.
//
// createPlaneLamps({ paint, centre, fwd, width, height, length }) -> { group, lamps, update(t, colors, reduced, room),
//   onScreen(camera, W, H), dispose() }: the same shape as lamps.js's createLamps.
import * as THREE from 'three';
import { findLamps } from './lamps.js';
import { ringFill } from './wake.js';

const KIT = '/intro/lamp/';
/** The kit's image size, and the housing silhouette's box in it (measured from lamp-right-mask.png). */
const IMG = { w: 700, h: 440 }, SIL = { x0: 19, y0: 23, x1: 678, y1: 418 };
/** The LED strip's line in the lit image (pixels, y down): y = K x + B. */
const STRIP = { k: -0.26, b: 218 };
/** Each lamp's housing as a share of the car's front width (between the model lamps' outer edges), 5D add-on §1. */
const LAMP_SHARE = 0.23;
/** The lamps' aim (forward and a little down): the smoke's beams and pools follow it. */
const BEAM_DIP = (7 * Math.PI) / 180;

const vertexShader = /* glsl */ `
uniform float uMirror;
varying vec2 vUv;
void main() {
  vUv = vec2(uMirror > 0.0 ? uv.x : 1.0 - uv.x, uv.y);      // the left lamp: the image mirrored
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const common = /* glsl */ `
uniform sampler2D uOff, uOn, uMask;
uniform float uLit, uLid;
varying vec2 vUv;
// the mask, tightened: the kit's images sit on white, and the mask's feathered edge let a grey outline of it through
// (look-dev round 7)
float housing(vec2 uv) { return smoothstep(0.55, 0.95, texture2D(uMask, uv).r); }
// the lid: an edge parallel to the LED strip, from below the lamp (shut) to above the strip (open)
float lidMask() {
  vec2 px = vec2(vUv.x * ${IMG.w.toFixed(1)}, (1.0 - vUv.y) * ${IMG.h.toFixed(1)});
  float s = (px.y - (${STRIP.k.toFixed(3)} * px.x + ${STRIP.b.toFixed(1)})) / ${Math.hypot(1, STRIP.k).toFixed(4)};
  float edge = mix(390.0, -110.0, uLid);
  return smoothstep(edge - 16.0, edge + 16.0, s);
}`;

const baseShader = /* glsl */ `
${common}
uniform float uAmb;
void main() {
  float mask = housing(vUv);
  if (mask < 0.004) discard;
  vec3 off = texture2D(uOff, vUv).rgb;
  gl_FragColor = vec4(off * uAmb, mask);
}`;

const emissionShader = /* glsl */ `
${common}
uniform vec3 uTint;
uniform float uGain;
void main() {
  float mask = housing(vUv);
  if (mask < 0.004 || uLit <= 0.0) discard;
  vec3 g = max(texture2D(uOn, vUv).rgb - texture2D(uOff, vUv).rgb, 0.0);
  float y = dot(g, vec3(0.2126, 0.7152, 0.0722));
  // tinted, the hottest centres kept near-white (healthy: uTint is white)
  vec3 tinted = mix(uTint * y, vec3(y), smoothstep(0.75, 1.0, y));
  // only the bright light (rings, projector, strip) is gained past the bloom threshold; the housing's reflections stay low
  float gain = mix(1.2, uGain, smoothstep(0.35, 0.8, y));
  gl_FragColor = vec4(tinted * gain * uLit * lidMask() * mask, 0.0);
}`;

const ADDITIVE = {
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

export function createPlaneLamps({ paint, centre, fwd, width, height, length }) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();   // screen right, head-on
  const found = findLamps(paint, { centre, fwd, right, width, height, length });
  const group = new THREE.Group();
  group.name = 'ignition-lamps';
  const loader = new THREE.TextureLoader();
  const tex = (name, srgb) => {
    const t = loader.load(KIT + name);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const textures = { off: tex('lamp-right-off.png', true), on: tex('lamp-right-on.png', true), mask: tex('lamp-right-mask.png', false) };
  const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
  // the car's front width between the model lamps' outer edges: the lamps are sized and placed on it
  const outer = found.map((L) => L.r + L.side * (L.w / 2));
  const frontWidth = Math.abs(outer[1] - outer[0]);
  const lampW = LAMP_SHARE * frontWidth;
  const planeW = (lampW * IMG.w) / (SIL.x1 - SIL.x0), planeH = (planeW * IMG.h) / IMG.w;
  const geometry = new THREE.PlaneGeometry(planeW, planeH);
  // the silhouette's centre in the image, from the plane's centre (so the housing, not the image, is placed)
  const silCx = ((SIL.x0 + SIL.x1) / 2 / IMG.w - 0.5) * planeW;
  const silCy = (0.5 - (SIL.y0 + SIL.y1) / 2 / IMG.h) * planeH;
  const mats = [];
  const eyes = found.map((L, i) => {
    const mirror = L.side > 0 ? 1 : -1;                 // the image is the right-hand lamp; the left one mirrored
    const shared = () => ({
      uOff: { value: textures.off }, uOn: { value: textures.on }, uMask: { value: textures.mask },
      uMirror: { value: mirror }, uLit: { value: 0 }, uLid: { value: 0 },
    });
    const base = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: baseShader, uniforms: { ...shared(), uAmb: { value: 0.3 } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const emission = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: emissionShader,
      uniforms: { ...shared(), uTint: { value: new THREE.Color('#ffffff') }, uGain: { value: 5 } },
      ...ADDITIVE, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    // the housing's centre: its outer end on the model lamp's outer edge, at the model lamp's height, in front of it
    const cr = outer[i] - L.side * (lampW / 2);
    const pos = new THREE.Vector3().addScaledVector(right, cr).addScaledVector(up, L.y).addScaledVector(fwd, L.front + 0.006);
    const plane = (mat, name, order) => {
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = name;
      mesh.quaternion.setFromRotationMatrix(basis);
      // shift the plane so the silhouette's centre (not the image's) sits on pos; mirrored for the left lamp
      mesh.position.copy(pos).addScaledVector(right, -silCx * mirror).addScaledVector(up, -silCy);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      group.add(mesh);
    };
    const side = L.side < 0 ? 'l' : 'r';
    plane(base, `ignition-lamp-${side}`, 10);
    plane(emission, `ignition-eye-${side}`, 11);
    mats.push(base, emission);
    const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
    return { L, base, emission, pos, dir };
  });
  if (import.meta.env?.DEV) console.info('[ignition] image lamps:', `${lampW.toFixed(3)} m each, ${(LAMP_SHARE * 100).toFixed(0)} % of the front width ${frontWidth.toFixed(3)} m`);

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
      u.uLid.value = lid;
      u.uTint.value.copy(tint);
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
    geometry.dispose();
    Object.values(textures).forEach((x) => x.dispose());
    group.removeFromParent();
  }
  const lamps = eyes.map((e) => ({ pos: e.pos.clone(), dir: e.dir.clone() }));
  return { group, lamps, update, onScreen, dispose };
}
