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
import { dropScene, loadScene } from '../../stage/carModel.js';
import { distanceForWidth } from './framing.js';
import { FOV, LAMP_LINE, NEAR_WIDTH, cameraPose, frameOf, heroFrame, orbitPose, orbitSignOf } from './frame.js';
import { createLamps } from './lamps.js';
import { OUTLINE_URL, createImageLamps } from './imageLamps.js';
import { createCut, isZonePart, loadZone, measureZone, zoneMeasures } from './lampZone.js';
import { createSmoke } from './smoke.js';
import { nanoDebug } from './nano/debugView.js';
import { createNano } from './nano/nano.js';
import { preloadNano, takeAtlas } from './nano/preload.js';
import { NANO, patchPaint } from '../../stage/reveal.js';
import { straightenFrontWheels, wheelSpinner } from './wheels.js';
import { WAKE_DONE, approach, approachShort, emergeAt, ringFill } from './wake.js';

/** The intro's car (5D §2): our own sleek coupé, its lamp zone rebuilt for lamp kit v2 (add-on 4). */
export const HERO = 'coupe-hero';
/** The car's width as a share of the viewport: far back in the dark, and where the roll-in stops (the target). */
// (measured on the compares: at 0.46 the car came out 46 % wide against the target's ~39 %; 0.41 matches it: frame.js)
export const HOLD_WIDTH = 0.3;
export { NEAR_WIDTH };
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
/** Dev ?nanodebug=1 (spec 5F add-on 2): the nano plan over the coupé, cubes tinted by role; =2 also hides the paint. */
const NANO_DEBUG = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('nanodebug') : null;
/** Dev ?nanoOrbit=0..1: the camera frozen that far along the nano flip's orbit (front-on -> three-quarter). */
const NANO_ORBIT = import.meta.env?.DEV && typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('nanoOrbit')) || 0 : 0;
/** Dev ?nanoholes=1: a flat magenta background and no smoke, so a hole in the cube skin shows (e2e/nano-frames.mjs). */
const NANO_HOLES = import.meta.env?.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('nanoholes');
/** The layer the coupé is drawn on for its snapshots (nothing else is on it). */
const SNAP_LAYER = 5;
/** The snapshots' width (px); their height follows the frame. */
const SNAP_W = 2048;
/** The room's light on the body: engine off (a trace) -> the car fully in. */
const ENV_OFF = 0.3, ENV_ON = 1;
/** The intro's look (5D §4): ACES at this exposure, this much bloom on the lamps; and the fog's "out of reach". */
const EXPOSURE = 0.9, BLOOM = 0.85;
/** Where in the hand-off look (0..1) the crossfade to the dashboard's own drawing starts. */
const CROSS_FROM = 0.45;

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


export function createIgnition({ gl, scene, camera, geo, type }) {
  const group = new THREE.Group();
  group.name = 'ignition';
  scene.add(group);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const prev = { background: scene.background, environment: scene.environment, envI: scene.environmentIntensity, fog: scene.fog,
    toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure, clipping: gl.localClippingEnabled };
  gl.localClippingEnabled = true;                     // spec 5F: the scan's planes (the coupé's and the x-ray car's)
  scene.background = null;                            // transparent: the DOM room shows through
  // no fog in the intro (the depth pre-pass draws the coupé on its own, without the scene's fog: one setting for both, or
  // every coupé material switched programs twice a frame); the dashboard's comes back for the assemble swing (setLook,
  // its x-ray shaders compiled with it beforehand: compileDashboard), and prev.fogAt puts its own values back
  const fog = scene.fog;
  prev.fogAt = fog ? [fog.near, fog.far] : null;
  scene.fog = null;
  gl.toneMapping = THREE.NoToneMapping;               // the composer tone-maps (ACES), once
  gl.toneMappingExposure = EXPOSURE;                  // which reads the renderer's exposure (5D §4)

  // until the coupé is in, the paired car's frame places the room
  let F = frameOf(new THREE.Box3(new THREE.Vector3(...geo.box.min), new THREE.Vector3(...geo.box.max)), geo.fwd, geo.side);

  const pmrem = new THREE.PMREMGenerator(gl);
  const room = studio(F.fwd, F.side);
  // (the render target kept, not only its texture: three frees a target's texture only with the target)
  const env = keep(pmrem.fromScene(room, 0.04)).texture;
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
  // the nano flip's cubes (spec 5F add-on 2), over the car: their own depth (only cleared, never the colour), so a gap
  // between turning cubes shows the paint under them; tone-mapped and bloomed with everything else
  const cubePass = new RenderPass(new THREE.Scene(), camera);
  cubePass.clearPass.setClearFlags(false, true, false);
  cubePass.enabled = false;
  composer.addPass(cubePass);
  // (look-dev round 2: 1.2 / 0.6 washed the lamp units grey; the target's rings stay crisp)
  const bloom = new BloomEffect({ luminanceThreshold: 0.9, luminanceSmoothing: 0.1, mipmapBlur: true, intensity: BLOOM, radius: 0.45 });
  const post = new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
  composer.addPass(post);
  // the composer draws offscreen (tone-mapped, linear) and blit() puts it on the canvas, encoded as the composer would
  // have: the same frame, and room under it for the hand-off look (the dashboard's own drawing, crossfaded: setLook)
  composer.autoRenderToScreen = false;
  post.renderToScreen = false;
  const blitMat = keep(new THREE.ShaderMaterial({
    uniforms: { tex: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tex; varying vec2 vUv;
      void main() { vec4 c = texture2D(tex, vUv); gl_FragColor = vec4(c.rgb, clamp(c.a, 0.0, 1.0));
      #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  }));
  const blitQuad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), blitMat);
  blitQuad.frustumCulled = false;
  const blitScene = new THREE.Scene();
  blitScene.add(blitQuad);
  const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let look = 0;                                       // the hand-off look 0..1 (setLook)
  // the car's depth for the smoke's soft fade, at half resolution
  const depthRT = keep(new THREE.WebGLRenderTarget(2, 2, { depthTexture: new THREE.DepthTexture(2, 2), depthBuffer: true }));
  const bufSize = new THREE.Vector2();

  // ---- the painted coupé
  let paint = null;
  let orbitSign = 1;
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
      blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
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
    // the nano flip's orbit turns toward the car's left: its front-left wheel's side
    const fl = paint.getObjectByName('tyre_fl');
    orbitSign = orbitSignOf(F, fl ? fl.getWorldPosition(new THREE.Vector3()).toArray() : F.centre.toArray());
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
    if (NANO_DEBUG && type) {
      nanoDebug(type).then((d) => {
        car.add(d.group);
        keep(d);
        if (NANO_DEBUG === '2') paint.visible = false;
        if (import.meta.env?.DEV) console.info('[ignition] nano plan', type, JSON.stringify(d.header.counts));
      }, (e) => console.warn('nano plan failed to load', e));
    }
    // the smoke: a platform of low fog the car sits and drives on (5D add-on 3 §2)
    const front = F.centre.clone().addScaledVector(F.fwd, F.half).setY(F.min.y);
    smoke = createSmoke({ ground: F.min.y, fwd: F.fwd, right: F.right, front,
      bumperY: F.min.y + 0.4, footprint: [F.half, F.width / 2] });
    smoke.group.visible = SMOKE_PART !== '0';
    if (SMOKE_PART === 'bed' || SMOKE_PART === 'sprites') smoke.group.children.forEach((m) => { m.visible = m.name.startsWith('ignition-fog') === (SMOKE_PART === 'bed'); });
    group.add(smoke.group);
    if (NANO_HOLES) { smoke.group.visible = false; scene.background = new THREE.Color(1, 0, 1); }
    // the coupé on its own layer (its snapshots), and every one of its materials gone at each spot once the cube there
    // has turned (reveal.js; off until the nano flip starts)
    car.traverse((o) => {
      o.layers.enable(SNAP_LAYER);
      if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(patchPaint);
    });
  }).then(() => {
    // the nano flip's plan for this paired car (preloaded since the intro started: preload.js); without one the HUD
    // falls back to the scan line (spec §9)
    if (!type) return;
    return preloadNano(type).plan.then((plan) => {
      nano = createNano(plan, takeAtlas());
      cubePass.mainScene = nano.scene;
      if (import.meta.env?.DEV) console.info('[ignition] nano', type, nano.count, 'cubes', JSON.stringify(plan.header.counts));
    }, (e) => console.warn('nano plan failed to load; the scan line instead', e));
  });

  // ---- the nano flip (spec 5F add-on 2)
  let nano = null;
  let snaps = null;
  let cubesOn = true;                                  // off: the performance fallback (the paint and x-ray grids run on)
  /**
   * The two snapshots at t = 0 (§4 + Krish): the coupé alone, linear (no tone mapping, no bloom: the composer applies
   * them to the cubes as to the paint), from the front-on camera and from the orbit's three-quarter end.
   */
  /** The two snapshots' targets (made ahead by warm(), so the flip's first frame doesn't allocate them). */
  let snapRTs = null;
  const snapTargets = (W, H) => {
    const h = Math.round((SNAP_W * H) / W);
    if (snapRTs && snapRTs[0].height !== h) { snapRTs.forEach((rt) => rt.dispose()); snapRTs = null; }
    snapRTs ??= [0, 1].map(() => new THREE.WebGLRenderTarget(SNAP_W, h, { type: THREE.HalfFloatType, samples: 4 }));
    return snapRTs;
  };
  /**
   * The snapshots, one a frame (two 2048 px renders in one frame were most of the flip's first-frame hitch): `k` 0 the
   * front-on one (the second stands in for it until the next frame; no cube shows before W = 0.02), 1 the three-quarter.
   */
  function takeSnapshots(W, H, k) {
    const ly = lampY ?? F.min.y + 0.55 * F.height;
    const shot = (k) => {
      const p = orbitPose(F, ly, W, H, k, orbitSign);
      const cam = new THREE.PerspectiveCamera(FOV, W / H, camera.near, camera.far);
      cam.setViewOffset(W, H, 0, H / 2 - LAMP_LINE * H, W, H);
      cam.position.copy(p.pos);
      cam.lookAt(p.target);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      cam.layers.set(SNAP_LAYER);
      const rt = snapTargets(W, H)[k];
      const prevRT = gl.getRenderTarget(), bg = scene.background, on = NANO.uNanoOn.value;
      const clear = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
      scene.background = null;
      NANO.uNanoOn.value = 0;
      gl.setRenderTarget(rt);
      gl.setClearColor(0x000000, 0);
      gl.clear(true, true, false);
      gl.render(scene, cam);
      gl.setRenderTarget(prevRT);
      gl.setClearColor(clear, alpha);
      scene.background = bg;
      NANO.uNanoOn.value = on;
      return { rt, texture: rt.texture, viewProj: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), position: cam.position.clone() };
    };
    if (k === 0) { const a = shot(0); snaps = [a, a]; }
    else snaps = [snaps[0], shot(1)];
    nano.setSnapshots(snaps[0], snaps[1]);
  }
  /**
   * The flip on the nano clock (clock.js; null: not running), in the health colour (`tint`) with these zones faulty
   * (`faults`: { zone: true }); `hold` 0..1 and `holdT` (s): the skin holding (for the loading, through the lock-on);
   * `force`: from the dissolve on, the whole x-ray shown and the last of the paint gone.
   */
  function nanoAt(clock, W, H, tint, faults, hold = 0, holdT = 0, force = false) {
    if (!nano) return;
    if (clock == null) { NANO.uNanoOn.value = 0; cubePass.enabled = false; return; }
    if (!snaps) { car.updateMatrixWorld(); nano.attach(car); takeSnapshots(W, H, 0); }
    else if (snaps[1] === snaps[0]) takeSnapshots(W, H, 1);
    nano.sync(car);
    nano.setClock(clock, hold, holdT);
    nano.setColors(tint ?? '#ffffff', faults);
    NANO.uNanoOn.value = 1;
    NANO.uNanoForce.value = force || diagForce ? 1 : 0;
    cubePass.enabled = cubesOn;
  }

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
    // (the short version: the eyes already open, a quick roll-in; reduced motion: the car already where it stops)
    const a = t == null ? 0 : S?.reduced ? (t > 0.3 ? 1 : 0) : S?.short ? approachShort(t) : approach(t);
    const lampT = t == null ? null : S?.short ? t + WAKE_DONE : t;
    const back = (dHold - dNear) * (1 - a);
    car.position.copy(F.fwd).multiplyScalar(-back);
    wheels?.spin((dHold - dNear) * a);
    // out of the dark: the room's light on the body comes up as the car comes in
    const e = t == null ? 0 : S?.reduced || S?.short ? a : emergeAt(t);
    scene.environmentIntensity = ENV_OFF + (ENV_ON - ENV_OFF) * e;
    lamps?.update(LAMPS_OFF ? null : lampT, S?.colors, S?.reduced, e);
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
      const lit = t == null ? 0 : S?.reduced ? Math.min(1, t / 0.3) : ringFill(lampT, 0);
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
    const k = S?.orbitK ?? NANO_ORBIT;
    // the nano flip's orbit (the car has stopped by then), else the roll-in's pose
    if (k > 0 && back === 0) orbitPose(F, ly, W, H, k, orbitSign, pose);
    else cameraPose(F, ly, W, H, { back, orbitDeg: ORBIT }, pose);
    // holding for the loading (the flip done before the car is): the camera drifts slowly, a few degrees to and fro
    // (S.driftK eases in and out, so the camera never jumps when the hold starts or ends)
    // and through the lock-on it drifts a little further round, the orbit's way (S.lockDrift, radians: hud.js)
    const ang = (S?.driftK > 0 ? (3 * Math.PI / 180) * Math.sin(S.drift * 0.35) * S.driftK : 0) + orbitSign * (S?.lockDrift ?? 0);
    if (ang) pose.pos.sub(pose.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).add(pose.target);
    pose.fov = FOV;
    pose.sx = W / 2;
    pose.sy = LAMP_LINE * H;
    return pose;
  }

  // dev ?nanoholes=1: window.__nanoMask(true) draws the car's silhouette instead (the painted coupé and the paired x-ray
  // car's body, solid white on black, straight to the screen), for the no-holes check (spec §12.1)
  let maskMode = false, maskXray = null, diagForce = false;
  const maskMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
  if (NANO_HOLES && typeof window !== 'undefined') window.__nanoMask = (on) => { maskMode = !!on; };
  // dev: the parts of the flip's last frame one at a time (which of them draws a dark patch over the x-ray)
  if (import.meta.env?.DEV && typeof window !== 'undefined') {
    window.__nanoDiag = {
      cubes: (on) => { if (nano) nano.root.visible = !!on; },
      paint: (on) => { if (paint) paint.visible = !!on; },
      force: (on) => { diagForce = !!on; },
      nano: () => nano,
    };
  }
  function renderMask() {
    const hidden = [];
    const hide = (o) => { if (o && o.visible) { hidden.push(o); o.visible = false; } };
    scene.children.forEach((c) => { if (c !== group && c !== maskXray) hide(c); });
    hide(smoke?.group); hide(sheet); glows.forEach(hide);
    hide(car.getObjectByName('ignition-contact-shadow'));   // the ground under the car is not the car
    maskXray?.traverse((o) => { if (o.isLine || o.isLineSegments2 || o.isPoints || o.isSprite) hide(o); });
    const bg = scene.background, om = scene.overrideMaterial;
    scene.background = new THREE.Color(0, 0, 0);
    scene.overrideMaterial = maskMat;
    gl.setRenderTarget(null);
    gl.render(scene, camera);
    scene.background = bg;
    scene.overrideMaterial = om;
    hidden.forEach((o) => { o.visible = true; });
  }

  function render(dt) {
    if (maskMode) { renderMask(); return; }
    if (smoke && paint) {
      // the car's depth first (the smoke's soft fade), then the frame. Drawn through the scene with everything else off
      // (not as the bare car group: three gives that no environment and no fog, so every coupé material switched
      // programs twice a frame between this pass and the composer's)
      const prevRT = gl.getRenderTarget();
      gl.setRenderTarget(depthRT);
      gl.clear(true, true, false);
      const off = [];
      const only = (parent, keep) => parent.children.forEach((o) => { if (o !== keep && o.visible) { o.visible = false; off.push(o); } });
      only(scene, group);
      only(group, car);
      gl.render(scene, camera);
      off.forEach((o) => { o.visible = true; });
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
    gl.setRenderTarget(null);
    if (look > 0) {
      // the hand-off: the dashboard's own frame (its tone mapping and exposure, nothing of the intro's), then the
      // intro's over it at 1 - look; at look = 1 the canvas is the dashboard's drawing, exactly
      const tm = gl.toneMapping, ex = gl.toneMappingExposure, vis = group.visible;
      gl.toneMapping = prev.toneMapping;
      gl.toneMappingExposure = prev.exposure;
      group.visible = false;
      gl.render(scene, camera);
      group.visible = vis;
      gl.toneMapping = tm;
      gl.toneMappingExposure = ex;
    }
    blitMat.uniforms.tex.value = composer.outputBuffer.texture;
    blitMat.blending = look > 0 ? THREE.CustomBlending : THREE.NoBlending;
    blitMat.blendSrc = blitMat.blendSrcAlpha = THREE.ConstantAlphaFactor;
    blitMat.blendDst = blitMat.blendDstAlpha = THREE.OneMinusConstantAlphaFactor;
    blitMat.blendAlpha = 1 - look;
    const auto = gl.autoClear;
    gl.autoClear = look <= 0;
    gl.render(blitScene, blitCam);
    gl.autoClear = auto;
  }
  /**
   * Spec 5M step 4: the lamp glows start hidden, so the scene's compile skipped them and their program compiled on their
   * first light (a 70 ms stall mid-run). Compiled here as they draw: shown, into the composer's target.
   */
  function compileGlows() {
    const rt = gl.getRenderTarget(), vis = glows.map((g) => g.visible), gv = group.visible;
    glows.forEach((g) => { g.visible = true; });
    group.visible = true;
    gl.setRenderTarget(composer.inputBuffer);
    const p = gl.compileAsync ? gl.compileAsync(glows[0], camera, scene) : (gl.compile(glows[0], camera, scene), Promise.resolve());
    gl.setRenderTarget(rt);
    glows.forEach((g, i) => { g.visible = vis[i]; });
    group.visible = gv;
    return p;
  }
  /**
   * The x-ray car's shaders as the dashboard draws it (its tone mapping), compiled now, before the clock starts: the
   * hand-off look draws it that way from the swing on, and the dashboard from the hand-off.
   */
  function compileDashboard() {
    const tm = gl.toneMapping, vis = group.visible, rt = gl.getRenderTarget();
    const compile = () => (gl.compileAsync ? gl.compileAsync(scene, camera) : gl.compile(scene, camera));
    group.visible = false;
    scene.fog = fog;
    // the swing's two passes, with the fog: the composer's (offscreen, no tone mapping in the materials) and the
    // dashboard's own (on screen, its tone mapping), which goes on after the hand-off
    gl.setRenderTarget(composer.inputBuffer);
    const a = compile();
    gl.setRenderTarget(null);
    gl.toneMapping = prev.toneMapping;
    const b = compile();
    gl.setRenderTarget(rt);
    gl.toneMapping = tm;
    scene.fog = null;
    group.visible = vis;
    return Promise.all([a, b]);
  }
  /**
   * Everything the run draws for the first time, drawn once now (loading), into one pixel of the canvas (the next frame
   * covers it): three checks a program on its first real draw, and uploads a texture or a target on its first use; all
   * of that landed on the flip's first frame and the swing's (single frames of 100-150 ms). `show(on)`: the x-ray car and
   * the dashboard's floor, which wait hidden until then. Passes: the composer's (offscreen, no tone mapping) without and
   * with the fog, the dashboard's own (on screen, its tone mapping, the fog), the cubes'.
   */
  function warm(W, H, show) {
    if (nano) nano.textures().forEach((t) => gl.initTexture?.(t));
    if (nano) snapTargets(W, H).forEach((rt) => gl.initRenderTarget?.(rt));
    const rt = gl.getRenderTarget(), tm = gl.toneMapping, vis = group.visible;
    const vp = gl.getViewport(new THREE.Vector4()), sc = gl.getScissor(new THREE.Vector4()), test = gl.getScissorTest();
    const one = (target) => { gl.setRenderTarget(target); gl.setViewport(0, 0, 1, 1); gl.setScissor(0, 0, 1, 1); gl.setScissorTest(true); };
    show(true);
    one(composer.inputBuffer);
    gl.render(scene, camera);                          // the intro's pass, the x-ray in it (no fog)
    if (nano) gl.render(nano.scene, camera);           // the cubes (none drawn yet: their programs, their textures)
    group.visible = false;
    scene.fog = fog;
    gl.render(scene, camera);                          // the swing's: the fog in
    one(null);
    gl.toneMapping = prev.toneMapping;
    gl.render(scene, camera);                          // the dashboard's own drawing
    gl.toneMapping = tm;
    scene.fog = null;
    group.visible = vis;
    show(false);
    gl.setRenderTarget(rt);
    gl.setViewport(vp);
    gl.setScissor(sc);
    gl.setScissorTest(test);
  }
  /** The coupé off once the dissolve has it all discarded (no draws, and no fog variants needed for it in the swing). */
  function hidePaint(off) { car.visible = !off; }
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

  /**
   * The hand-off look (Krish): at k = 0 the intro's (ACES at EXPOSURE, bloom, no depth fog), at k = 1 the dashboard's
   * (its exposure, no bloom, its depth fog at `fogNear`..`fogFar`), so the x-ray car arrives looking as the dashboard
   * draws it. The fog comes in from out of reach.
   */
  function setLook(k, fogNear, fogFar) {
    // the dashboard's own drawing comes in over the swing's second half only (both drawn is the swing's cost: the x-ray's
    // materials switch programs between the two every frame); by then bloom, exposure and fog have done most of it
    const c = Math.min(1, Math.max(0, (k - CROSS_FROM) / (1 - CROSS_FROM)));
    look = c * c * (3 - 2 * c);
    bloom.intensity = BLOOM * (1 - k);
    gl.toneMappingExposure = EXPOSURE + ((prev.exposure ?? 1) - EXPOSURE) * k;
    if (!fog) return;
    if (k <= 0 || fogNear == null) { scene.fog = null; return; }
    // from just past the car (no effect on it) to the dashboard's own, the span kept: the fade grows evenly
    scene.fog = fog;
    const span = fogFar - fogNear, n0 = fogFar + 1;
    fog.near = n0 + (fogNear - n0) * k;
    fog.far = fog.near + span;
  }

  let detached = false;
  // the coupé's model out of the cache as the intro leaves (a re-entry loads its own: this one's materials carry this
  // intro's patches), freed with the rest in dispose()
  let freeModel = null;
  function detach() {
    if (detached) return;
    detached = true;
    freeModel = dropScene(url);
    nano?.detach();
    scene.remove(group);
    scene.background = prev.background;
    scene.environment = prev.environment;
    scene.environmentIntensity = prev.envI ?? 1;
    scene.fog = prev.fog;
    if (prev.fog && prev.fogAt) [prev.fog.near, prev.fog.far] = prev.fogAt;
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
    nano?.dispose();
    nano = null;
    snapRTs?.forEach((rt) => rt.dispose());
    snapRTs = null;
    snaps = null;
    if (NANO_HOLES && typeof window !== 'undefined') delete window.__nanoMask;
    // three's one shared sprite geometry (the lamp glows uploaded it; nothing on the dashboard draws a sprite)
    glows[0]?.geometry.dispose();
    freeModel?.();
    freeModel = null;
    paint = null;
  }

  const ctl = {
    ready, update, render, setSize, lampsOnScreen, frame, scan, scanSpan, setGlows, rolled: () => rolling === 2, detach, dispose,
    hasNano: () => !!nano, nanoAt, setLook, hidePaint, nanoCubes: (on) => { cubesOn = on; }, nanoDissolve: (at, len) => nano?.setDissolve(at, len), nanoHideAt: (p) => nano?.hideAt(p) ?? null, nanoPlan: () => nano?.plan.header ?? null,
    /** The designed transform's end on the wave clock: the lock-on (the last landing + 0.1 s, between 1.6 and 2.2 s). */
    nanoHoldAt: () => (nano ? Math.min(2.2, Math.max(1.6, nano.plan.header.lastLanding + 0.1)) : 1.6),
    /** The cubes' shaders, compiled before the clock starts (they are drawn by their own pass, outside the scene). */
    compileDashboard, compileGlows, warm,
    compileNano: () => (nano ? (gl.compileAsync ? gl.compileAsync(nano.scene, camera) : gl.compile(nano.scene, camera)) : null),
    setMaskXray: (root) => { maskXray = root; },
  };
  // dev: what of each intro is still alive after it (the re-entry memory check, e2e/nano-reenter.mjs)
  if (import.meta.env?.DEV && typeof window !== 'undefined' && typeof WeakRef !== 'undefined') {
    const refs = (window.__ignRefs ??= []);
    refs.push({ ctl: new WeakRef(ctl), group: new WeakRef(group), car: new WeakRef(car), composer: new WeakRef(composer) });
    ready.then(() => { refs[refs.length - 1].paint = paint && new WeakRef(paint); refs[refs.length - 1].nano = nano && new WeakRef(nano); }, () => {});
  }
  return ctl;
}
