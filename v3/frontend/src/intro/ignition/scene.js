// The ignition intro's 3-D side, played on the persistent stage (spec 01). Spec 5D: the look of Krish's target.
//   - The car is always our painted coupé (Krish's choice, 5D §2), whatever car is paired: its frame (box, forward
//     axis) comes from the model itself once it is in.
//   - Near-black paint read only through sharp highlights from a small studio: one large soft light overhead, two
//     thin vertical strips front-left and front-right (5D §4). Nothing low in front: that is what put sparkle dots
//     on the bonnet and bumper.
//   - The hero coupé (coupe-hero.glb, spec 5D add-on 4): the coupé with its lamp zone rebuilt round lamp kit v2
//     (scripts/build-hero.sh); the opening is cut at load time (lampZone.js), the lamps fill it (imageLamps.js).
//   - The lamps wake (wake.js); the car rolls out of the dark (a gentle start, a long
//     deceleration, the wheels turning with the distance) and stops at the target's framing: 40 % of the width, the
//     lamp line at 57 % of the height (5D §6). The camera stays put, at lamp height + 0.25 m, turning to follow.
//   - It sits on a platform of low fog (smoke.js), softened against the car's depth (a half-resolution depth
//     pre-pass), stirred by the front tyres as it rolls.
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
import { OUTLINE_URL, createImageLamps } from './imageLamps.js';
import { createCut, isZonePart, loadZone, measureZone, zoneMeasures } from './lampZone.js';
import { createSmoke } from './smoke.js';
import { straightenFrontWheels, wheelSpinner } from './wheels.js';
import { approach, emergeAt, ringFill } from './wake.js';

/** The intro's car (5D §2): our own sleek coupé, its lamp zone rebuilt for lamp kit v2 (add-on 4). */
export const HERO = 'coupe-hero';
const FOV = 30;
/** The car's width as a share of the viewport: far back in the dark, and where the roll-in stops (the target). */
// (measured on the compares: at 0.46 the car came out 46 % wide against the target's ~39 %; 0.41 matches it)
export const HOLD_WIDTH = 0.3;
export const NEAR_WIDTH = 0.41;
/**
 * The lamps: lamp kit v2 in the hero's rebuilt lamp zone (imageLamps.js); dev ?lamps=procedural: the drawn ones
 * (lamps.js) on the original coupé.
 */
const LAMPS = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('lamps') : null;
const PROCEDURAL = LAMPS === 'procedural';
/** Dev ?lookdev=zone (add-on 4 §4.1): the opening front-on against the outlines (window.__ignZone). */
const ZONE_TOOL = import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('lookdev') === 'zone';
/** Dev ?lampsOff=1: the lamps stay dark wherever the car is (the housing, rim and glass on their own). */
const LAMPS_OFF = import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('lampsOff');
/** Dev ?orbit=12: the camera turned that many degrees round the car (add-on 4 §4.4's orbit shots). */
const ORBIT = (import.meta.env?.DEV && typeof location !== 'undefined' && Number(new URLSearchParams(location.search).get('orbit'))) || 0;
/** Dev ?smoke=0: no smoke; ?smoke=bed / sprites: only that part (measuring how much the smoke adds to the frame). */
const SMOKE_PART = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('smoke') : null;
/** Where the lamp line sits on screen (fraction of the height from the top), and the camera above it (m). */
const LAMP_LINE = 0.57, CAMERA_ABOVE_LAMPS = 0.25;
/** The room's light on the body: engine off (a trace) -> the car fully in. */
const ENV_OFF = 0.3, ENV_ON = 1;

const PAINT = /car[- ]?(paint|body)/i;
const GLASS = /windshield|window|glass/i;
const LENS = /^(light_front_|headlights?-frame)/;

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
    // (spec 5F: it takes the scan's clipping plane like the rest of the coupé)
    vertexShader: `#include <clipping_planes_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      varying vec2 vUv;
      void main() {
        #include <clipping_planes_fragment>
        vec2 e = (vUv - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.45, 1.0, length(e));
        gl_FragColor = vec4(vec3(0.0), 0.85 * a);
      }`,
    transparent: true, depthWrite: false, clipping: true,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ignition-contact-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = Math.atan2(F.fwd.z, F.fwd.x);
  mesh.position.copy(F.centre).setY(F.min.y + 0.004);
  mesh.renderOrder = 15;
  return mesh;
}

/**
 * The HUD's scan line (spec 5F §2): where the plane across the car meets a surface the line is bright. The sheet is a
 * quad across the car at the plane; each fragment compares its own depth with the coupé's depth buffer (the half-res
 * pre-pass the smoke uses), so only the places where the sheet touches the coupé light up, about a pixel wide whatever
 * the surface's slope (the depth difference divided by the depth's slope per pixel), plus a soft glow.
 */
function scanSheet(F) {
  const g = new THREE.PlaneGeometry(F.width * 1.5, F.height * 1.6);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 100 },
      uColor: { value: new THREE.Color('#EEEAE3') }, uAlpha: { value: 1 },
    },
    vertexShader: `varying float vViewZ;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `#include <packing>
      uniform sampler2D uDepth; uniform vec2 uRes; uniform float uNear, uFar, uAlpha; uniform vec3 uColor;
      varying float vViewZ;
      float zAt(vec2 uv) {
        float d = texture2D(uDepth, uv).x;
        return d >= 1.0 ? 1e4 : -perspectiveDepthToViewZ(d, uNear, uFar);
      }
      void main() {
        vec2 uv = gl_FragCoord.xy / uRes;
        vec2 e = 2.0 / uRes;                         // one depth texel (the pre-pass is half resolution)
        float z = zAt(uv);
        if (z > 1e3) discard;
        float zl = zAt(uv - vec2(e.x, 0.0)), zr = zAt(uv + vec2(e.x, 0.0)), zu = zAt(uv + vec2(0.0, e.y)), zd = zAt(uv - vec2(0.0, e.y));
        // a silhouette edge is not a surface meeting the sheet
        if (max(max(abs(zl - z), abs(zr - z)), max(abs(zu - z), abs(zd - z))) > 0.25) discard;
        float raw = length(vec2(zr - zl, zu - zd)) * 0.25;             // depth change per screen pixel
        float px = abs(z - vViewZ) / (raw + 0.002);
        float core = 1.0 - smoothstep(0.6, 1.4, px);
        float glow = exp(-px / 7.0) * 0.8;
        // a surface facing the sheet squarely (a flat panel parallel to it) has no line to draw, only a flash: no glow there
        float crossing = smoothstep(0.0015, 0.005, raw);
        gl_FragColor = vec4(uColor * 2.2, (core + glow) * uAlpha * crossing);
      }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ignition-scan-sheet';
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  mesh.visible = false;
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), F.fwd);   // its normal runs along the car
  return mesh;
}

/** A soft round glow (a canvas gradient) for the two lamp glows the scan hands the headlights to. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
    toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure, clipping: gl.localClippingEnabled };
  gl.localClippingEnabled = true;                     // spec 5F: the scan's planes (the coupé's and the x-ray car's)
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
  let cut = null;
  // the scan (spec 5F): the coupé is kept ahead of this plane (fwd . p <= constant); at first it keeps everything
  const KEEP_ALL = 1e4;
  const scanPlane = new THREE.Plane(new THREE.Vector3(), KEEP_ALL);
  let sheet = null;
  const glowTex = keep(glowTexture());
  const glows = [0, 1].map(() => {
    const m = keep(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, opacity: 0 }));
    const s = new THREE.Sprite(m);
    s.name = 'ignition-lamp-glow';
    s.visible = false;
    s.renderOrder = 31;
    group.add(s);
    return s;
  });
  const url = `/models/paint/${PROCEDURAL ? 'coupe' : HERO}.glb`;
  const zoneData = PROCEDURAL ? Promise.resolve(null) : Promise.all([loadZone(), fetch(OUTLINE_URL).then((r) => r.json())]);
  const ready = Promise.all([loadScene(url), zoneData]).then(([gltf, z]) => {
    paint = gltf.clone(true);
    F = heroFrame(paint);
    // 5D §4: near-black paint, a clear coat for the sharp highlights; dark tinted glass with faint reflections
    const body = new THREE.MeshPhysicalMaterial({ color: '#07080a', metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.8 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#050608', metalness: 0, roughness: 0.06, envMapIntensity: 0.5 });
    const rim = body.clone();
    mats.push(body, glass, rim);
    paint.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.name || '', parent = o.parent?.name ?? '';
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      // the rebuilt lamp zone's own parts: imageLamps.js dresses them; the rim is body paint, never cut
      if (isZonePart(o)) { if (/^lamp_rim_/.test(name)) o.material = rim; return; }
      // (the original coupé, ?lamps=procedural) the model's lamps become body panel, the drawn lamps stand in them
      if (LENS.test(name) || LENS.test(parent)) o.material = body;
      else if (GLASS.test(name) || GLASS.test(parent)) o.material = glass;
      else if (m && PAINT.test(m.name)) o.material = body;
    });
    const turned = straightenFrontWheels(paint, F.side);
    if (import.meta.env?.DEV) console.info('[ignition] coupe; front wheels straightened (deg):', JSON.stringify(turned));
    wheels = wheelSpinner(paint, F.fwd);
    // (the lower body no longer fades out: it was see-through but still hid the fog behind it, a black band under
    // the bumper; the fog now covers the tyres' bottom itself, add-on 3 §2a)
    // The lamps are fitted in the model's own frame, before it joins the car group: the car may already be standing
    // back for the hold, and findLamps measures in the world (round 8 lost every lamp mesh that way in the real flow,
    // and placed the lamps on its fallback box)
    paint.updateMatrixWorld(true);
    if (PROCEDURAL) lamps = createLamps({ paint, centre: F.centre, fwd: F.fwd, width: F.width, height: F.height, length: F.length });
    else {
      const [zone, outline] = z;
      lamps = createImageLamps({ paint, outline });
      // the openings: every car material except the zone's own parts discards inside the outlines (add-on 4 §2)
      cut = createCut(zone);
      paint.traverse((o) => {
        if (!o.isMesh || isZonePart(o) || /^ignition-/.test(o.name)) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(cut.patch);
      });
      if (ZONE_TOOL) lamps.texturesReady.then(() => { window.__ignZone = { ...measureZone(gl, paint, cut, lamps.faces), measures: zoneMeasures(zone) }; });
    }
    car.add(paint);
    car.add(lamps.group);
    lampY = lamps.lamps.reduce((s, L) => s + L.pos.y, 0) / lamps.lamps.length;
    const shadow = contactShadow(F);
    keep(shadow.geometry); keep(shadow.material);
    car.add(shadow);
    // every coupé material takes the scan's plane from the start (so no shader is rebuilt when the scan begins)
    scanPlane.normal.copy(F.fwd).negate();
    car.traverse((o) => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m) m.clippingPlanes = [scanPlane]; });
    });
    sheet = scanSheet(F);
    group.add(sheet);
    keep(sheet.geometry); keep(sheet.material);
    // the smoke: a platform of low fog the car sits and drives on (5D add-on 3 §2)
    const front = F.centre.clone().addScaledVector(F.fwd, F.half).setY(F.min.y);
    smoke = createSmoke({ ground: F.min.y, fwd: F.fwd, right: F.right, front,
      bumperY: F.min.y + 0.4, footprint: [F.half, F.width / 2] });
    smoke.group.visible = SMOKE_PART !== '0';
    if (SMOKE_PART === 'bed' || SMOKE_PART === 'sprites') smoke.group.children.forEach((m) => { m.visible = m.name.startsWith('ignition-fog') === (SMOKE_PART === 'bed'); });
    group.add(smoke.group);
  });

  const pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: FOV, sx: 0, sy: 0 };
  const lampsWorld = [];
  const wheelsWorld = [new THREE.Vector3(), new THREE.Vector3()];
  const carGround = new THREE.Vector3();
  let rolling = 0;                                   // 0 still, 1 rolling ('roll' sent), 2 stopped ('rolled' sent)
  // the smoke's clock runs from the intro's start (not the page's), and the fog's stir from the car's speed
  let t0 = null, last = null, lastDist = 0, wake = 0;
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
    lamps?.update(LAMPS_OFF ? null : t, S?.colors, S?.reduced, e);
    // the fog stirs with the car's speed (~1 m/s at its fastest) and settles within ~2 s of it stopping
    const dist = (dHold - dNear) * a;
    const dt = last == null ? 0 : Math.min(0.1, (now - last) / 1000);
    const speed = dt > 0 ? Math.abs(dist - lastDist) / dt : 0;
    wake = Math.max(Math.min(1, speed), wake * Math.exp(-dt / 0.5));
    last = now; lastDist = dist;
    t0 ??= now;
    if (lamps && smoke) {
      car.updateMatrixWorld();
      cut?.setCar(car.matrixWorld);
      lamps.lamps.forEach((L, i) => { lampsWorld[i] = { pos: car.localToWorld(L.pos.clone()), dir: L.dir }; });
      wheels?.front.forEach((w, i) => car.localToWorld(wheelsWorld[i].copy(w)));
      const lit = t == null ? 0 : S?.reduced ? Math.min(1, t / 0.3) : ringFill(t, 0);
      carGround.copy(F.centre).add(car.position).setY(F.min.y);
      smoke.update({ time: S?.smokeT ?? (now - t0) / 1000, lamps: lampsWorld, lit, tint: S?.colors?.tube,
        car: carGround, wheels: wheels?.front.length === 2 ? wheelsWorld : null, wake: S?.reduced ? 0 : wake, fade: S?.fog ?? 1,
        // the frame's height at the car's front where the roll-in stops (the camera stands dNear from its widest part)
        frameH: 2 * Math.tan((FOV / 2) * (Math.PI / 180)) * (dNear - 0.55 * F.half) });
    }
    if (rolling === 0 && a > 0) { rolling = 1; S?.emit?.('roll'); }
    if (rolling === 1 && a >= 1) { rolling = 2; S?.emit?.('rolled'); }
    // 5D §6: the camera at lamp height + 0.25 m, front-on at the near framing, aimed at the grille; it stays where it
    // stood and turns to keep the lamp line at 57 % of the height as the car comes
    const ly = lampY ?? F.min.y + 0.55 * F.height;
    const widest = F.centre.clone().addScaledVector(F.fwd, F.half * 0.45);
    pose.pos.copy(widest).addScaledVector(F.fwd, dNear).setY(ly + CAMERA_ABOVE_LAMPS);
    pose.target.copy(F.centre).addScaledVector(F.fwd, F.half - back).setY(ly - 0.04);
    if (ORBIT) {
      const pivot = F.centre.clone().addScaledVector(F.fwd, -back);
      pose.pos.sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), (ORBIT * Math.PI) / 180).add(pivot);
    }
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
      if (sheet?.visible) {
        const u = sheet.material.uniforms;
        u.uDepth.value = depthRT.depthTexture;
        u.uRes.value.copy(bufSize);
        u.uNear.value = camera.near;
        u.uFar.value = camera.far;
      }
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

  /** The coupé's frame as plain numbers (spec 5F §1: the footprint the paired car's x-ray model is placed in). */
  function frame() {
    return { fwd: [F.fwd.x, F.fwd.z], side: [F.side.x, F.side.z], centre: F.centre.toArray(), minY: F.min.y, width: F.width, length: F.length,
      half: F.half, height: F.height };
  }
  /** Where along the car's forward axis the scan line is for u 0..1 (bonnet to just past the rear), and the two ends. */
  function scanSpan(half = 0) {
    const c = F.centre.dot(F.fwd), h = Math.max(F.half, half);
    return { front: c + h + 0.05, rear: c - h - 0.05, centre: c };
  }
  /**
   * The HUD's scan (spec 5F §2) at u 0..1 (null: none; the coupé whole). Behind the plane (toward the rear) the coupé is
   * gone; the line is where the plane meets what is left. Returns the plane's position along the forward axis.
   */
  function scan(u, half = 0) {
    if (u == null || !sheet) { scanPlane.constant = KEEP_ALL; if (sheet) sheet.visible = false; return null; }
    const { front, rear, centre } = scanSpan(half);
    const pos = front + (rear - front) * u;
    scanPlane.constant = pos;
    sheet.visible = u > 0 && u < 1;
    sheet.position.copy(F.centre).addScaledVector(F.fwd, pos - centre).setY(F.min.y + F.height * 0.55);
    sheet.material.uniforms.uAlpha.value = Math.min(1, u * 40) * Math.min(1, (1 - u) * 40);
    return pos;
  }
  /** The two lamp glows at the x-ray model's lamps: [{ pos: [x, y, z], k: 0..1 }], tinted in the health colour. */
  function setGlows(list, tint) {
    glows.forEach((s, i) => {
      const g = list?.[i];
      s.visible = !!g && g.k > 0.002;
      if (!s.visible) return;
      s.position.set(...g.pos);
      s.scale.setScalar(g.size ?? 0.3);
      s.material.opacity = g.k;
      if (tint) s.material.color.set(tint);
    });
  }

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
    gl.localClippingEnabled = prev.clipping;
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
    cut?.dispose();
    cut = null;
    if (paint) forgetScene(url);
    paint = null;
  }

  return { ready, update, render, setSize, lampsOnScreen, frame, scan, scanSpan, setGlows, rolled: () => rolling === 2, detach, dispose };
}
