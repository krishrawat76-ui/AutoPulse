// The ignition intro's headlamps (spec 5D add-on 3 §1): Krish's lamp kit (public/intro/lamp/: one lamp, off and lit,
// registered to each other) projected onto the model's own lamp meshes, so the car's lamp opening is the frame and
// the image only fills it: one outline, no empty pocket, nothing over the bonnet.
//   - The projection (lampFit.js): planar, along the car's forward axis. The opening is rendered front-on into a
//     mask; an affine fit puts the image's interior (its own housing frame cropped off) into it, the LED strip along
//     the opening's top edge and the rings in its widest part. Where the opening reaches past the interior (the low
//     grille-side tip, the round outer end) the image is sampled just inside the interior: more dark chrome, no frame.
//   - In the body, not on it: the lamp drawn a few mm behind the lens (the body's edge overlaps it), darkened in a
//     thin band along the opening's edge (the shut-line), under a clear glass layer on the lens itself (the studio's
//     strips in it, a faint highlight along its top edge). Faces turned away from the camera (where the lens wraps
//     round the corner) go to the housing's dark.
//   - Two passes on each lamp mesh: base (opaque): the lamp switched off, at the room's light level; emission
//     (additive, HDR): the light the lamp adds (on − off), revealed by the lid and tinted to the health colour while
//     the hottest centres stay near-white (healthy = white).
// The lid (Spec 5A's wake): its edge runs parallel to the LED strip (slope −0.26 in the image), rising from the bottom
// of the lamp to above the strip as it wakes. The image is the viewer's right-hand lamp; the left one is mirrored.
//
// createImageLamps({ gl, paint, centre, fwd, width, height, length }) -> { group, lamps, update(t, colors, reduced,
//   room), onScreen(camera, W, H), dispose() }: the same shape as lamps.js's createLamps. Call before `paint` joins a
//   moving parent: the fit is made in the model's own frame.
import * as THREE from 'three';
import { findLamps } from './lamps.js';
import { INTERIOR, distanceField, fitImage, outline, renderOpening } from './lampFit.js';
import { ringFill } from './wake.js';

const KIT = '/intro/lamp/';
const IMG = { w: 700, h: 440 };
/** The LED strip's line in the lit image (pixels, y down): y = K x + B. */
const STRIP = { k: -0.26, b: 218 };
/** The lamps' aim (forward and a little down): the smoke's light streaks follow it. */
const BEAM_DIP = (7 * Math.PI) / 180;
/** The opening's mask: its width (px), how far the lamp sits behind the lens (m), the shut-line's width (mask px ~ mm). */
const MASK_W = 512, INSET = 0.004, SHUT = 7;

const vertexShader = /* glsl */ `
uniform mat4 uLocal;         // the mesh's transform in the model's frame (the fit's frame)
uniform vec3 uCentre, uRight, uFwd;
uniform float uSide, uInset;
uniform vec4 uView;          // the mask's box: u0, u1, y0, y1 (m)
uniform vec2 uMaskSize;
uniform vec3 uFitX, uFitY;   // mask px -> image px
varying vec2 vImg, vMask;
varying float vFacing;
void main() {
  vec3 p = (uLocal * vec4(position, 1.0)).xyz - uCentre;
  float u = dot(p, uRight) * uSide;                       // outboard: the left lamp mirrored
  vec2 m = vec2((u - uView.x) / (uView.y - uView.x) * uMaskSize.x, (uView.w - p.y) / (uView.w - uView.z) * uMaskSize.y);
  vMask = m / uMaskSize;
  vImg = vec2(dot(uFitX, vec3(m, 1.0)), dot(uFitY, vec3(m, 1.0)));
  vFacing = dot(normalize(mat3(uLocal) * normal), uFwd);
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.xyz -= normalize(mat3(modelMatrix) * uFwd) * uInset;  // a few mm behind the lens: the body's edge overlaps it
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const common = /* glsl */ `
uniform sampler2D uOff, uOn, uEdge;
uniform float uLit, uLid;
varying vec2 vImg, vMask;
varying float vFacing;
// the image's interior (its housing frame cropped off): tip, inner top, outer top, outer bottom (image px)
const vec2 Q0 = vec2(${INTERIOR.tip.map((v) => v.toFixed(1)).join(', ')});
const vec2 Q1 = vec2(${INTERIOR.innerTop.map((v) => v.toFixed(1)).join(', ')});
const vec2 Q2 = vec2(${INTERIOR.outerTop.map((v) => v.toFixed(1)).join(', ')});
const vec2 Q3 = vec2(${INTERIOR.outerBottom.map((v) => v.toFixed(1)).join(', ')});
// how far p lies outside the edge a -> b (the quad runs clockwise on screen, y down), and that edge's outward normal
float outside(vec2 p, vec2 a, vec2 b, out vec2 n) { vec2 e = normalize(b - a); n = vec2(e.y, -e.x); return dot(p - a, n); }
// p pulled inside the interior: past an edge, back along its normal (twice, for the corners)
vec2 inside(vec2 p) {
  for (int k = 0; k < 2; k++) {
    vec2 n, best = vec2(0.0);
    float o = -1e9, d;
    d = outside(p, Q0, Q1, n); if (d > o) { o = d; best = n; }
    d = outside(p, Q1, Q2, n); if (d > o) { o = d; best = n; }
    d = outside(p, Q2, Q3, n); if (d > o) { o = d; best = n; }
    d = outside(p, Q3, Q0, n); if (d > o) { o = d; best = n; }
    if (o > -6.0) p -= best * (o + 6.0);
  }
  return p;
}
vec2 kitUv(vec2 px) { return vec2(px.x / ${IMG.w.toFixed(1)}, 1.0 - px.y / ${IMG.h.toFixed(1)}); }
// the lid: an edge parallel to the LED strip, from below the lamp (shut) to above the strip (open)
float lidMask(vec2 px) {
  float s = (px.y - (${STRIP.k.toFixed(3)} * px.x + ${STRIP.b.toFixed(1)})) / ${Math.hypot(1, STRIP.k).toFixed(4)};
  float edge = mix(390.0, -110.0, uLid);
  return smoothstep(edge - 16.0, edge + 16.0, s);
}
// the shut-line along the opening's edge, and the faces turned away (the lens wrapping round the corner)
float seat() {
  float d = texture2D(uEdge, vMask).r * 32.0;
  return smoothstep(0.0, ${SHUT.toFixed(1)}, d) * smoothstep(0.25, 0.6, vFacing);
}`;

const baseShader = /* glsl */ `
${common}
uniform float uAmb, uGlint;
void main() {
  vec2 px = inside(vImg);
  vec3 off = texture2D(uOff, kitUv(px)).rgb;
  // the glass's top edge: a faint highlight where it catches the overhead light
  float top = texture2D(uEdge, vMask).g * 32.0;
  float glint = exp(-top * top / (2.0 * 2.0 * 2.0)) * smoothstep(0.4, 0.8, vFacing);
  gl_FragColor = vec4(off * uAmb * seat() + vec3(uGlint * glint), 1.0);
}`;

const emissionShader = /* glsl */ `
${common}
uniform vec3 uTint;
uniform float uGain;
void main() {
  if (uLit <= 0.0) discard;
  vec2 px = inside(vImg);
  vec2 uv = kitUv(px);
  vec3 g = max(texture2D(uOn, uv).rgb - texture2D(uOff, uv).rgb, 0.0);
  float y = dot(g, vec3(0.2126, 0.7152, 0.0722));
  // tinted, the hottest centres kept near-white (healthy: uTint is white)
  vec3 tinted = mix(uTint * y, vec3(y), smoothstep(0.75, 1.0, y));
  // only the bright light (rings, projector, strip) is gained past the bloom threshold
  float gain = mix(1.2, uGain, smoothstep(0.35, 0.8, y));
  gl_FragColor = vec4(tinted * gain * uLit * lidMask(px) * seat(), 0.0);
}`;

const ADDITIVE = {
  transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/** The opening's edge field as a texture: R the distance to its outline, G the distance down from its top edge (px / 32). */
function edgeTexture(mask, W, H, o) {
  const dist = distanceField(mask, W, H, 32);
  const data = new Uint8Array(W * H * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    data[i * 2] = Math.round((dist[i] / 32) * 255);
    data[i * 2 + 1] = o.top[x] == null || !mask[i] ? 255 : Math.round((Math.min(32, y - o.top[x]) / 32) * 255);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createImageLamps({ gl, paint, centre, fwd, width, height, length }) {
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();   // screen right, head-on
  paint.updateMatrixWorld(true);
  const found = findLamps(paint, { centre, fwd, right, width, height, length });
  const group = new THREE.Group();
  group.name = 'ignition-lamps';
  const loader = new THREE.TextureLoader();
  const tex = (name) => {
    const t = loader.load(KIT + name);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const textures = { off: tex('lamp-right-off.png'), on: tex('lamp-right-on.png') };
  const mats = [], extra = [];
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#000000', metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6,
    transparent: true, opacity: 0.16, depthWrite: false,
  });
  mats.push(glass);
  const dir = fwd.clone().multiplyScalar(Math.cos(BEAM_DIP)).addScaledVector(up, -Math.sin(BEAM_DIP)).normalize();
  const fits = [];
  const eyes = found.map((L) => {
    if (!L.meshes.length) return null;
    const o = renderOpening(gl, { meshes: L.meshes, side: L.side, right, fwd, W: MASK_W });
    const ol = outline(o.mask, o.W, o.H);
    const fit = fitImage(ol);
    if (!fit) return null;
    fits.push({ side: L.side, meshes: L.meshes.map((m) => m.name), fit: fit.map((v) => +v.toFixed(3)) });
    const edge = edgeTexture(o.mask, o.W, o.H, ol);
    extra.push(edge);
    const shared = () => ({
      uLocal: { value: new THREE.Matrix4() }, uCentre: { value: o.centre.clone() }, uRight: { value: right.clone() },
      uFwd: { value: fwd.clone() }, uSide: { value: L.side }, uInset: { value: INSET },
      uView: { value: new THREE.Vector4(o.view.u0, o.view.u1, o.view.y0, o.view.y1) }, uMaskSize: { value: new THREE.Vector2(o.W, o.H) },
      uFitX: { value: new THREE.Vector3(fit[0], fit[1], fit[2]) }, uFitY: { value: new THREE.Vector3(fit[3], fit[4], fit[5]) },
      uOff: { value: textures.off }, uOn: { value: textures.on }, uEdge: { value: edge }, uLit: { value: 0 }, uLid: { value: 0 },
    });
    const parts = L.meshes.map((mesh) => {
      const bu = { ...shared(), uAmb: { value: 0.3 }, uGlint: { value: 0.02 } };
      // (gain 5 on the plane lamps; in the smaller real opening it bloomed the projector into a white blob, round 9)
      const eu = { ...shared(), uTint: { value: new THREE.Color('#ffffff') }, uGain: { value: 3.6 } };
      bu.uLocal.value.copy(mesh.matrixWorld);
      eu.uLocal.value.copy(mesh.matrixWorld);
      const base = new THREE.ShaderMaterial({ vertexShader, fragmentShader: baseShader, uniforms: bu });
      const emission = new THREE.ShaderMaterial({ vertexShader, fragmentShader: emissionShader, uniforms: eu, ...ADDITIVE });
      mesh.material = base;
      // the light and the glass ride on the lamp mesh itself (its geometry, its transform)
      const light = new THREE.Mesh(mesh.geometry, emission);
      light.name = `ignition-light-${mesh.name}`;      // (not light_front_*: findLamps must not take it for a part)
      light.renderOrder = 11;
      const cover = new THREE.Mesh(mesh.geometry, glass);
      cover.name = `ignition-glass-${mesh.name}`;
      cover.renderOrder = 12;
      mesh.add(light, cover);
      mats.push(base, emission);
      return { base, emission };
    });
    return { L, parts, pos: o.centre.clone(), dir };
  }).filter(Boolean);
  if (import.meta.env?.DEV) console.info('[ignition] lamps projected onto the lens:', JSON.stringify(fits));

  const tint = new THREE.Color();
  let key = '';
  /** t: seconds since the wake started (< 0 or null: engine off); room 0..1: the car out of the dark. */
  function update(t, colors, reduced = false, room = 0) {
    const c = colors ?? { tube: '#E6EEFF' };
    if (c.tube !== key) { key = c.tube; tint.set(c.tube); }
    const off = t == null || t < 0;
    const lid = off ? 0 : reduced ? 1 : ringFill(t, 0);
    const lit = off ? 0 : reduced ? Math.min(1, t / 0.3) : Math.min(1, t / 0.2);
    for (const e of eyes) for (const p of e.parts) {
      p.base.uniforms.uAmb.value = 0.28 + 0.12 * room;
      p.base.uniforms.uGlint.value = 0.012 + 0.03 * room;
      const u = p.emission.uniforms;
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
    extra.forEach((x) => x.dispose());
    Object.values(textures).forEach((x) => x.dispose());
    group.removeFromParent();
  }
  const lamps = eyes.map((e) => ({ pos: e.pos.clone(), dir: e.dir.clone() }));
  return { group, lamps, update, onScreen, dispose, fits };
}
