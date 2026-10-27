// The ignition intro's 3-D side, played on the persistent stage (spec 01). Spec 5D: the look of Krish's target.
//   - The car is always our painted coupé (Krish's choice, 5D §2), whatever car is paired: its frame (box, forward
//     axis) comes from the model itself once it is in.
//   - Near-black paint read only through sharp highlights from a small studio: one large soft light overhead, two
//     thin vertical strips front-left and front-right (5D §4). Nothing low in front: that is what put sparkle dots
//     on the bonnet and bumper.
//   - Our own lamp units (lamps.js) wake (wake.js); the car rolls out of the dark (a gentle start, a long
//     deceleration, the wheels turning with the distance) and stops at the target's framing: 40 % of the width, the
//     lamp line at 57 % of the height (5D §6). The camera stays put, at lamp height + 0.25 m, turning to follow.
//   - It sits in 3-D smoke (smoke.js), softened against the car's depth (a half-resolution depth pre-pass).
//   - ACES at exposure 0.9, bloom only on the lamps. No floor.
// S.eyesAt (a performance.now() time) starts the wake; S.debugT freezes the clock (e2e, ?lookdev=1), S.smokeT the
// smoke's. Events through S.emit: 'roll' when the car starts rolling, 'rolled' when it stops.
//
// createIgnition({ gl, scene, camera, geo }) -> { ready, update(now, W, H, S) -> pose, render(dt), setSize,
//   lampsOnScreen(W, H), detach(), dispose() }. `geo` (the paired x-ray car's geometry) frames the room until the
//   coupé is in.
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { forgetScene, loadScene } from '../../stage/carModel.js';
import { distanceForWidth } from './framing.js';
import { createLamps } from './lamps.js';
import { createImageLamps } from './imageLamps.js';
import { createSmoke } from './smoke.js';
import { straightenFrontWheels, wheelSpinner } from './wheels.js';
import { approach, emergeAt, ringFill } from './wake.js';

/** The intro's car (5D §2): our own sleek coupé, closest to the target. */
export const HERO = 'coupe';
const FOV = 30;
/** The car's width as a share of the viewport: far back in the dark, and where the roll-in stops (the target). */
// (measured on the compares: at 0.46 the car came out 46 % wide against the target's ~39 %; 0.41 matches it)
export const HOLD_WIDTH = 0.3;
export const NEAR_WIDTH = 0.41;
/** The lamps: Krish's image lamp kit (imageLamps.js), or the procedural ones (lamps.js) behind dev ?lamps=procedural. */
const PROCEDURAL_LAMPS = import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('lamps') === 'procedural';
/** Where the lamp line sits on screen (fraction of the height from the top), and the camera above it (m). */
const LAMP_LINE = 0.57, CAMERA_ABOVE_LAMPS = 0.25;
/** The room's light on the body: engine off (a trace) -> the car fully in. */
const ENV_OFF = 0.3, ENV_ON = 1;

const PAINT = /car[- ]?(paint|body)/i;
const GLASS = /windshield|window|glass/i;
const LENS = /^(light_front_|headlights?-frame)/;

/**
 * The lower body fades out low down (alpha and colour together: the canvas is premultiplied), by world height, into
 * the dark and the smoke. Opaque materials stay opaque to depth.
 */
function fadeBottom(material, lo, hi) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    prev?.(shader, r);
    shader.uniforms.uFadeLo = { value: lo };
    shader.uniforms.uFadeHi = { value: hi };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vIgnY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvIgnY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vIgnY;\nuniform float uFadeLo;\nuniform float uFadeHi;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor *= smoothstep(uFadeLo, uFadeHi, vIgnY);');
  };
  material.customProgramCacheKey = () => `ign-fade-${lo}-${hi}`;
  material.needsUpdate = true;
}

/**
 * The studio the paint reflects (5D §4): black; soft light overhead (the bonnet's creases, the roofline, the tops of
 * the wings); two thin vertical strips front-left and front-right (the A-pillars, the mirror tops, the wings' edges).
 * Flat panels facing the camera see black.
 */
function studio(fwd, side) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0, 0, 0);
  const panel = (w, h, gain, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color('#EEF0F4').multiplyScalar(gain), side: THREE.DoubleSide }));
    m.position.copy(pos);
    m.lookAt(look);
    room.add(m);
    return m;
  };
  // the overhead light as two long soft strips above the wings, the middle dark (look-dev: one centred panel painted
  // the bonnet grey (round 3), then put a blob on the nose and the grille centre (round 4)); the creases, the
  // roofline and the wing tops catch them
  for (const s of [-1, 1]) {
    const strip = panel(0.6, 4.2, 4.0, side.clone().multiplyScalar(1.1 * s).setY(5), side.clone().multiplyScalar(1.1 * s));
    strip.rotation.z = Math.atan2(fwd.z, fwd.x) + Math.PI / 2;
  }
  // the side strips: the A-pillars and the mirror caps (look-dev rounds 2, 5 and the add-on: too dim against the target)
  for (const s of [-1, 1]) panel(0.22, 3.6, 2.4, side.clone().multiplyScalar(3.6 * s).addScaledVector(fwd, 3.6).setY(2.0), new THREE.Vector3(0, 0.9, 0));
  return room;
}

/**
 * The car's contact shadow (5D add-on §4): a soft dark ellipse on the ground under it, darkest between the wheels,
 * so it is parked on the smoky floor rather than floating. It rides with the car; the smoke darkens under it too.
 */
function contactShadow(F) {
  const g = new THREE.PlaneGeometry(F.length * 1.15, F.width * 1.1);
  const m = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv;
      void main() {
        vec2 e = (vUv - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.45, 1.0, length(e));
        gl_FragColor = vec4(vec3(0.0), 0.85 * a);
      }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ignition-contact-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = Math.atan2(F.fwd.z, F.fwd.x);
  mesh.position.copy(F.centre).setY(F.min.y + 0.004);
  mesh.renderOrder = 15;
  return mesh;
}

/** The car's frame from a box and its forward / side axes (as geometryOf in carModel.js). */
function frameOf(box, fwdXZ, sideXZ) {
  const fwd = new THREE.Vector3(fwdXZ[0], 0, fwdXZ[1]);
  const side = new THREE.Vector3(sideXZ[0], 0, sideXZ[1]);
  const min = box.min.clone(), max = box.max.clone();
  const size = max.clone().sub(min);
  const centre = min.clone().add(max).multiplyScalar(0.5);
  const width = Math.abs(side.x) * size.x + Math.abs(side.z) * size.z;
  const length = Math.abs(fwd.x) * size.x + Math.abs(fwd.z) * size.z;
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();
  return { fwd, side, right, min, max, size, centre, width, length, height: size.y, half: length / 2 };
}

/** The painted model's own frame: its box, the long axis forward, toward its front lamps. */
function heroFrame(paint) {
  paint.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(paint);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const along = s.x >= s.z ? 'x' : 'z';
  let lampAt = 0, n = 0;
  paint.traverse((o) => { if (/^light_front_/.test(o.name ?? '')) { lampAt += o.getWorldPosition(new THREE.Vector3())[along]; n++; } });
  const sign = n ? Math.sign(lampAt / n - c[along]) || 1 : 1;
  return frameOf(box, along === 'x' ? [sign, 0] : [0, sign], along === 'x' ? [0, 1] : [1, 0]);
}

export function createIgnition({ gl, scene, camera, geo }) {
  const group = new THREE.Group();
  group.name = 'ignition';
  scene.add(group);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const prev = { background: scene.background, environment: scene.environment, envI: scene.environmentIntensity, fog: scene.fog,
    toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure };
  scene.background = null;                            // transparent: the DOM room shows through
  scene.fog = null;
  gl.toneMapping = THREE.NoToneMapping;               // the composer tone-maps (ACES), once
  gl.toneMappingExposure = 0.9;                       // which reads the renderer's exposure (5D §4)

  // until the coupé is in, the paired car's frame places the room
  let F = frameOf(new THREE.Box3(new THREE.Vector3(...geo.box.min), new THREE.Vector3(...geo.box.max)), geo.fwd, geo.side);

  const pmrem = new THREE.PMREMGenerator(gl);
  const room = studio(F.fwd, F.side);
  const env = keep(pmrem.fromScene(room, 0.04).texture);
  pmrem.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = env;
  scene.environmentIntensity = ENV_OFF;
  // the car and its lamps roll together; the smoke and the camera stay
  const car = new THREE.Group();
  car.name = 'ignition-car';
  group.add(car);

  // ---- post: bloom on the lamps only (threshold 0.9: their emissive is ~7), ACES; 4x MSAA, half-float
  const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
  composer.addPass(new RenderPass(scene, camera));
  // (look-dev round 2: 1.2 / 0.6 washed the lamp units grey; the target's rings stay crisp)
  const bloom = new BloomEffect({ luminanceThreshold: 0.9, luminanceSmoothing: 0.1, mipmapBlur: true, intensity: 0.85, radius: 0.45 });
  composer.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
  // the car's depth for the smoke's soft fade, at half resolution
  const depthRT = keep(new THREE.WebGLRenderTarget(2, 2, { depthTexture: new THREE.DepthTexture(2, 2), depthBuffer: true }));
  const bufSize = new THREE.Vector2();

  // ---- the painted coupé
  let paint = null;
  let lamps = null;
  let wheels = null;
  let smoke = null;
  let lampY = null;
  const mats = [];
  const url = `/models/paint/${HERO}.glb`;
  const ready = loadScene(url).then((gltf) => {
    paint = gltf.clone(true);
    F = heroFrame(paint);
    // 5D §4: near-black paint, a clear coat for the sharp highlights; dark tinted glass with faint reflections
    const body = new THREE.MeshPhysicalMaterial({ color: '#07080a', metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.8 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#050608', metalness: 0, roughness: 0.06, envMapIntensity: 0.5 });
    mats.push(body, glass);
    paint.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.name || '', parent = o.parent?.name ?? '';
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      // the model's lamps become body panel: our own lamp units (lamps.js) stand in their openings
      if (LENS.test(name) || LENS.test(parent)) o.material = body;
      else if (GLASS.test(name) || GLASS.test(parent)) o.material = glass;
      else if (m && PAINT.test(m.name)) o.material = body;
    });
    const turned = straightenFrontWheels(paint, F.side);
    if (import.meta.env?.DEV) console.info('[ignition] coupe; front wheels straightened (deg):', JSON.stringify(turned));
    wheels = wheelSpinner(paint, F.fwd);
    const faded = new Map();
    paint.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!faded.has(m)) { const c = m.clone(); fadeBottom(c, F.min.y + F.height * 0.01, F.min.y + F.height * 0.14); faded.set(m, c); mats.push(c); }
        return faded.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    car.add(paint);
    const make = PROCEDURAL_LAMPS ? createLamps : createImageLamps;
    lamps = make({ paint, centre: F.centre, fwd: F.fwd, width: F.width, height: F.height, length: F.length });
    car.add(lamps.group);
    lampY = lamps.lamps.reduce((s, L) => s + L.pos.y, 0) / lamps.lamps.length;
    car.add(contactShadow(F));
    // the smoke lies on the ground: a bed to the bumper line, gone by the bottom of the lamps (5D add-on §4)
    const front = F.centre.clone().addScaledVector(F.fwd, F.half).setY(F.min.y);
    smoke = createSmoke({ ground: F.min.y, fwd: F.fwd, right: F.right, front,
      bumperY: F.min.y + 0.4, lampBottomY: lampY - 0.07, footprint: [F.half, F.width / 2] });
    group.add(smoke.group);
  });

  const pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: FOV, sx: 0, sy: 0 };
  const lampsWorld = [];
  const carGround = new THREE.Vector3();
  let rolling = 0;                                   // 0 still, 1 rolling ('roll' sent), 2 stopped ('rolled' sent)
  function update(now, W, H, S) {
    const t = S?.debugT ?? (S?.eyesAt != null ? (now - S.eyesAt) / 1000 : null);
    // the camera's distance to the car's widest part for each framing; the car starts back by the difference
    const dHold = distanceForWidth(F.width, HOLD_WIDTH, W, H, FOV);
    const dNear = distanceForWidth(F.width, NEAR_WIDTH, W, H, FOV);
    const a = t == null ? 0 : S?.reduced ? (t > 0.3 ? 1 : 0) : approach(t);
    const back = (dHold - dNear) * (1 - a);
    car.position.copy(F.fwd).multiplyScalar(-back);
    wheels?.spin((dHold - dNear) * a);
    // out of the dark: the room's light on the body comes up as the car comes in
    const e = t == null ? 0 : S?.reduced ? a : emergeAt(t);
    scene.environmentIntensity = ENV_OFF + (ENV_ON - ENV_OFF) * e;
    lamps?.update(t, S?.colors, S?.reduced, e);
    if (lamps && smoke) {
      car.updateMatrixWorld();
      lamps.lamps.forEach((L, i) => { lampsWorld[i] = { pos: car.localToWorld(L.pos.clone()), dir: L.dir }; });
      const lit = t == null ? 0 : S?.reduced ? Math.min(1, t / 0.3) : ringFill(t, 0);
      carGround.copy(F.centre).add(car.position).setY(F.min.y);
      smoke.update(S?.smokeT ?? now / 1000, lampsWorld, lit, carGround);
    }
    if (rolling === 0 && a > 0) { rolling = 1; S?.emit?.('roll'); }
    if (rolling === 1 && a >= 1) { rolling = 2; S?.emit?.('rolled'); }
    // 5D §6: the camera at lamp height + 0.25 m, front-on at the near framing, aimed at the grille; it stays where it
    // stood and turns to keep the lamp line at 57 % of the height as the car comes
    const ly = lampY ?? F.min.y + 0.55 * F.height;
    const widest = F.centre.clone().addScaledVector(F.fwd, F.half * 0.45);
    pose.pos.copy(widest).addScaledVector(F.fwd, dNear).setY(ly + CAMERA_ABOVE_LAMPS);
    pose.target.copy(F.centre).addScaledVector(F.fwd, F.half - back).setY(ly - 0.04);
    pose.fov = FOV;
    pose.sx = W / 2;
    pose.sy = LAMP_LINE * H;
    return pose;
  }

  function render(dt) {
    if (smoke && paint) {
      // the car's depth first (the smoke's soft fade), then the frame
      const prevRT = gl.getRenderTarget();
      gl.setRenderTarget(depthRT);
      gl.clear(true, true, false);
      gl.render(car, camera);
      gl.setRenderTarget(prevRT);
      gl.getDrawingBufferSize(bufSize);
      smoke.setDepth(depthRT.depthTexture, bufSize.x, bufSize.y, camera);
    }
    composer.render(dt);
  }
  function setSize(W, H) {
    composer.setSize(W, H);
    gl.getDrawingBufferSize(bufSize);
    depthRT.setSize(Math.max(2, Math.round(bufSize.x / 2)), Math.max(2, Math.round(bufSize.y / 2)));
  }
  /** The lamps on screen (CSS px) and the car's width there, once the model is in; else null. */
  function lampsOnScreen(W, H) { return lamps ? lamps.onScreen(camera, W, H) : null; }

  let detached = false;
  function detach() {
    if (detached) return;
    detached = true;
    scene.remove(group);
    scene.background = prev.background;
    scene.environment = prev.environment;
    scene.environmentIntensity = prev.envI ?? 1;
    scene.fog = prev.fog;
    gl.toneMapping = prev.toneMapping;
    gl.toneMappingExposure = prev.exposure;
  }
  function dispose() {
    detach();
    mats.forEach((m) => m.dispose());
    disposables.forEach((x) => x.dispose?.());
    composer.dispose();
    lamps?.dispose();
    lamps = null;
    smoke?.dispose();
    smoke = null;
    if (paint) forgetScene(url);
    paint = null;
  }

  return { ready, update, render, setSize, lampsOnScreen, detach, dispose };
}
