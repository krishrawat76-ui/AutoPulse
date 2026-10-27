// The ignition intro's 3-D side (spec 5A), played on the persistent stage (spec 01): the painted car in a dark room.
// Phase 1, the hold (§3): the car far back (its width ~45 % of the viewport), low in frame, head-on, the engine off.
// Only a dim top rim light and a faint cool glow far in front catch it: the roofline, the bonnet's leading edge, the
// badge and the lamp lens edges. The lamps are unlit, dark glass. The room itself (black, mist, grain) is DOM around
// the transparent canvas (Mist.jsx).
// Krish's rework after phase 2, "the wolf out of the dark": engine off, the car further back and nearly invisible,
// only the lamps' catch-lines; S.eyesAt (a performance.now() time) starts the wake (lamps.js, wake.js), in the
// health colours S.colors; then the car rolls out of the dark toward the camera (a gentle start, a long
// deceleration, the wheels turning with the distance), emerging as it comes, its light pooling on a wet floor that
// reflects it (floor.js). The camera stays put. Events through S.emit: 'roll' when it starts, 'rolled' when it stops.
//
// createIgnition({ gl, scene, camera, type, geo }) -> { ready, update(now, W, H, S) -> pose, render(dt), setSize,
//   lampsOnScreen(W, H), detach(), dispose() }. `geo` is the x-ray car's geometry (geometryOf): the painted model
//   shares its frame.
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { forgetScene, loadScene } from '../../stage/carModel.js';
import { distanceForWidth } from './framing.js';
import { BODY_STENCIL, LAMP_STENCIL, createLamps } from './lamps.js';
import { createFloor } from './floor.js';
import { straightenFrontWheels, wheelSpinner } from './wheels.js';
import { approach, emergeAt, glowAt, ringFill } from './wake.js';

const FOV = 30;
/** The car's width as a share of the viewport in the hold, far back in the dark (Krish: further than the mockup). */
export const HOLD_WIDTH = 0.32;
/** ... and where it stops after rolling in (the lamps stay well inside the frame). */
export const NEAR_WIDTH = 0.5;
/** The room's light on the body: engine off (only catch-lines read) -> fully emerged. */
// Krish's target: pitch-black, the body a ghost-like silhouette, only razor-sharp glints even close up
const ENV_OFF = 0.1, ENV_ON = 0.34, RIM_OFF = 0.03, RIM_ON = 0.07;
/** The lamps' own light on the bodywork right around them, at full wake (cd): a faint, local gleam on the bumper. */
// Krish's target (his second screenshot): the highlights come from the lamps, not the room. The body stays near-black;
// the lamps' own light catches the bonnet's edge above them, the fenders and the bumper beside them, in their colour.
const LAMP_SPILL = 0.7;
/** The edge light along the car's silhouette: only a trace (the roofline and mirrors barely read in the target). */
const EDGE_OFF = 0.12, EDGE_ON = 0.16;
/** Where the car's centre sits on screen (fraction of the height from the top). */
const HOLD_Y = 0.55;

const PAINT = /car paint/i;
const GLASS = /windshield|window-glass|glass-rear/;
const LENS = /^(light_front_|headlights-frame)/;

/**
 * The dark room the paint reflects (spec §3, ref 03): black, with one long thin strip low and far in front of the
 * car (the faint cool glow: it draws the bonnet's leading edge, the badge and the lens edges) and one high in front
 * (towards the roofline). Thin lines in the clearcoat, never a hot spot.
 */
/**
 * The lower body fades out (spec §6: no hard bottom edge, ever): alpha and colour together (the canvas is
 * premultiplied), by world height, so the mist behind shows through. Opaque materials stay opaque to depth.
 */
function fadeBottom(material, lo, hi, rim) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    prev?.(shader, r);
    shader.uniforms.uFadeLo = { value: lo };
    shader.uniforms.uFadeHi = { value: hi };
    shader.uniforms.uRim = rim.strength;
    shader.uniforms.uRimCol = rim.color;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vIgnY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvIgnY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vIgnY;\nuniform float uFadeLo;\nuniform float uFadeHi;\nuniform float uRim;\nuniform vec3 uRimCol;')
      // the edge light (Krish: "the metal glossy look highlighting the outline of the car shape"): a thin, bright
      // line where the surface turns away from the eye, the way a studio's strip lights trace a dark car's
      // silhouette: the roofline, the pillars, the bonnet's shoulders, the mirrors, the fenders. Narrow (a steep
      // power of the grazing term), fading out toward the underbody with the rest of the car.
      .replace('#include <opaque_fragment>', `{
  float g = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
  float edge = smoothstep(0.68, 0.98, g);
  outgoingLight += uRimCol * (edge * edge) * uRim;
}
#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor *= smoothstep(uFadeLo, uFadeHi, vIgnY);');
  };
  material.customProgramCacheKey = () => `ign-fade-rim-${lo}-${hi}`;
  material.needsUpdate = true;
}
/**
 * The room the paint reflects: a dark studio. Black, with long thin softboxes, so the clearcoat carries long clean
 * highlight lines (Krish: "the reflection of the proper metal body"): one low and far in front (the bonnet's leading
 * edge, the badge, the lens edges), one overhead along the car (the roof, the bonnet's crown), one high behind (the
 * roofline), and one along each side (the fender shoulders and the flanks). Engine off, the room's intensity keeps
 * all of it to a trace; it rises as the car comes close (ENV_OFF -> ENV_ON).
 */
function darkRoom(fwd, side) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0, 0, 0);
  const strip = (w, h, color, gain, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide }));
    m.position.copy(pos);
    m.lookAt(look);
    room.add(m);
    return m;
  };
  strip(16, 0.25, '#DCE4F2', 2.2, fwd.clone().multiplyScalar(9).setY(0.3), new THREE.Vector3(0, 0.8, 0));
  strip(14, 0.12, '#E6EBF5', 1.8, fwd.clone().multiplyScalar(-1).setY(8), new THREE.Vector3(0, 1.2, 0));
  // a thin line overhead, long along the car: razor-sharp glints along the bonnet's crown, never a broad light blob
  // (Krish's target: "no broad, soft, or diffuse light is hitting the paint")
  const top = strip(0.09, 7, '#EEF1F6', 3.2, new THREE.Vector3(0, 5.5, 0), new THREE.Vector3(0, 0, 0));
  top.rotation.z = Math.atan2(fwd.z, fwd.x) + Math.PI / 2;
  // thin side lines, a little ahead of the car: the mirror caps, the grille edges, the fender shoulders
  for (const s of [-1, 1]) {
    strip(0.07, 3.2, '#E3E8F0', 2.0, side.clone().multiplyScalar(4.5 * s).addScaledVector(fwd, 1.5).setY(1.6), new THREE.Vector3(0, 0.8, 0));
  }
  return room;
}

export function createIgnition({ gl, scene, camera, type, geo }) {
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

  const fwd = new THREE.Vector3(geo.fwd[0], 0, geo.fwd[1]);
  const side = new THREE.Vector3(geo.side[0], 0, geo.side[1]);
  const min = new THREE.Vector3(...geo.box.min), max = new THREE.Vector3(...geo.box.max);
  const size = max.clone().sub(min);
  const centre = min.clone().add(max).multiplyScalar(0.5);
  const width = Math.abs(side.x) * size.x + Math.abs(side.z) * size.z;
  const length = Math.abs(fwd.x) * size.x + Math.abs(fwd.z) * size.z;
  const height = size.y;

  // ---- environment and light: almost nothing (spec §3, ref 03)
  const pmrem = new THREE.PMREMGenerator(gl);
  const room = darkRoom(fwd, side);
  const env = keep(pmrem.fromScene(room, 0.02).texture);
  pmrem.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = env;
  scene.environmentIntensity = ENV_OFF;
  // the car, its lamps and their cones roll together; the floor and the camera stay
  const car = new THREE.Group();
  car.name = 'ignition-car';
  group.add(car);
  // a dim top rim light, from above and a little behind: the roofline and the bonnet's top edge (it rides with the car)
  const rim = new THREE.DirectionalLight('#E6EBF5', RIM_OFF);
  rim.position.copy(centre).addScaledVector(fwd, -2.5).add(new THREE.Vector3(0, 6, 0));
  rim.target.position.copy(centre);
  car.add(rim, rim.target);
  const floor = createFloor({ ground: min.y });
  group.add(floor.mesh);


  // ---- post: bloom (only emissive layers, which go over 1.0) and ACES; 4x MSAA, half-float
  // a stencil buffer: the lamps' light is drawn only where the model's own lens and housing are (lamps.js)
  const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 4, stencilBuffer: true });
  composer.addPass(new RenderPass(scene, camera));
  // a tight bloom: the glow stays close to the lamps (spec §5), it doesn't wash over the bodywork; the threshold is
  // above the paint's brightest glints (badge, grille), below the lamps' cores and tubes
  const bloom = new BloomEffect({ luminanceThreshold: 1.35, luminanceSmoothing: 0.15, mipmapBlur: true, intensity: 0.5, radius: 0.28 });
  composer.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));

  // the edge light's shared uniforms: engine off, a trace; it comes up as the car emerges from the dark
  const edge = { strength: { value: EDGE_OFF }, color: { value: new THREE.Color('#BFCBE0') } };

  // ---- the painted car
  let paint = null;
  let lamps = null;
  let wheels = null;
  const mats = [];
  const url = `/models/paint/${type}.glb`;
  const ready = loadScene(url).then((gltf) => {
    paint = gltf.clone(true);
    // a low base roughness: the room's thin lines stay razor-sharp glints on the metal, not soft blobs
    const body = new THREE.MeshPhysicalMaterial({ color: '#0B0C0F', metalness: 0.6, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1 });
    const lens = new THREE.MeshPhysicalMaterial({ color: '#0C0C0E', metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
    Object.assign(lens, LAMP_STENCIL);                  // marks the headlamp's pixels for the light (no bleed past it)
    // tinted glass, a little rough, little direct specular: the rim light must not read as a lamp in the windscreen
    const glass = new THREE.MeshPhysicalMaterial({ color: '#07080A', metalness: 0, roughness: 0.42, specularIntensity: 0.25 });
    mats.push(body, lens, glass);
    const lensNames = [];
    paint.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.name || o.parent?.name || '';
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (LENS.test(name) || LENS.test(o.parent?.name ?? '')) { o.material = lens; lensNames.push(name); }
      else if (GLASS.test(name) || GLASS.test(o.parent?.name ?? '')) o.material = glass;
      else if (m && PAINT.test(m.name)) o.material = body;
    });
    if (import.meta.env?.DEV) console.info('[ignition] lens meshes:', lensNames.join(', ') || 'none');
    // the models' front wheels are modelled steered: straight ahead for the head-on shots
    const turned = straightenFrontWheels(paint, side);
    if (import.meta.env?.DEV) console.info('[ignition] front wheels straightened (deg):', JSON.stringify(turned));
    wheels = wheelSpinner(paint, fwd);
    // every material on the car fades out low down (cloned, so the shared GLB stays untouched): into the dark and
    // the mist, but low enough that the car still stands on the floor
    const faded = new Map();
    paint.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!faded.has(m)) {
          const c = m.clone();
          fadeBottom(c, min.y + height * 0.02, min.y + height * 0.2, edge);
          // everything that isn't the lamp clears the stencil where it ends up in front: lamp parts hidden behind the
          // bonnet would otherwise leave their mark, and the lamp's light would draw over the bonnet there
          if (m !== lens) Object.assign(c, BODY_STENCIL);
          faded.set(m, c); mats.push(c);
        }
        return faded.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    car.add(paint);
    lamps = createLamps({ paint, centre, fwd, width, height, length });
    car.add(lamps.group);
    // the lamps' light on the panels around them: a short-reach light just ahead of and a little above each lamp, in
    // its colour, so the bonnet's edge above it, the fender beside it and the bumper below catch it
    for (const L of lamps.lamps) {
      const p = new THREE.PointLight('#ffffff', 0, 0.95, 2);
      p.position.copy(L.pos).addScaledVector(fwd, 0.22).add(new THREE.Vector3(0, 0.06, 0));
      car.add(p);
      spills.push(p);
    }
  });
  const spills = [];
  const spillColor = new THREE.Color();

  // the hold pose: head-on along the car's forward axis, the camera a little above the bonnet
  const pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: FOV, sx: 0, sy: 0 };
  const half = (Math.abs(fwd.x) * size.x + Math.abs(fwd.z) * size.z) / 2;
  const front = new THREE.Vector3();
  const lampsWorld = [];
  let rolling = 0;                                    // 0 still, 1 rolling ('roll' sent), 2 stopped ('rolled' sent)
  function update(now, W, H, S) {
    // S.debugT: a fixed time, to check a beat's frame (e2e)
    const t = S?.debugT ?? (S?.eyesAt != null ? (now - S.eyesAt) / 1000 : null);
    lamps?.update(t, S?.colors, S?.reduced);
    // the camera holds the far framing; the car rolls toward it, to the near framing
    const d = distanceForWidth(width, HOLD_WIDTH, W, H) + half * 0.45;   // the widest part sits ahead of the centre
    const dNear = distanceForWidth(width, NEAR_WIDTH, W, H) + half * 0.45;
    const a = t == null ? 0 : S?.reduced ? (t > 0.3 ? 1 : 0) : approach(t);
    const moved = (d - dNear) * a;
    car.position.copy(fwd).multiplyScalar(moved);
    wheels?.spin(moved);
    // out of the dark: the room's light on the body comes up as the car comes close
    const e = t == null ? 0 : S?.reduced ? a : emergeAt(t);
    scene.environmentIntensity = ENV_OFF + (ENV_ON - ENV_OFF) * e;
    rim.intensity = RIM_OFF + (RIM_ON - RIM_OFF) * e;
    edge.strength.value = EDGE_OFF + (EDGE_ON - EDGE_OFF) * e;
    const lit = t == null ? 0 : S?.reduced ? Math.min(1, t / 0.3) : ringFill(t, 0);
    if (S?.colors) spillColor.set(S.colors.tube);
    for (const p of spills) { p.color.copy(spillColor); p.intensity = LAMP_SPILL * lit; }
    if (lamps) {
      car.updateMatrixWorld();
      lamps.lamps.forEach((L, i) => { lampsWorld[i] = { pos: car.localToWorld(L.pos.clone()), dir: L.dir }; });
      front.copy(centre).addScaledVector(fwd, half * 0.8 + moved).setY(min.y);
      floor.update(lampsWorld, front, S?.colors, t == null ? 0 : S?.reduced ? Math.min(1, t / 0.3) : glowAt(t));
    }
    if (rolling === 0 && a > 0) { rolling = 1; S?.emit?.('roll'); }
    if (rolling === 1 && a >= 1) { rolling = 2; S?.emit?.('rolled'); }
    // the camera stays where it stood; it only turns to keep the car where it was on screen as it comes
    pose.pos.set(centre.x, height * 0.42, centre.z).addScaledVector(fwd, d).setY(height * 0.42 + d * Math.tan(0.06));
    pose.target.set(centre.x, height * 0.42, centre.z).addScaledVector(fwd, moved);
    pose.fov = FOV;
    pose.sx = W / 2;
    pose.sy = HOLD_Y * H;
    return pose;
  }

  function render(dt) { composer.render(dt); }
  function setSize(W, H) { composer.setSize(W, H); floor.setSize(W, H); }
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
    floor.dispose();
    if (paint) forgetScene(url);
    paint = null;
  }

  return { ready, update, render, setSize, lampsOnScreen, detach, dispose };
}
