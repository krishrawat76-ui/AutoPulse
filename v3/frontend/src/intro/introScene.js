// The launch intro's 3-D side (TorqueTwin v4, spec 02 §2–4), played inside the persistent stage canvas.
// Beats on one clock (seconds from the dashboard's first frame; the landing's 0.7 s collapse came before):
//   D1 0.00 dark: the camera sits on the car's forward axis, solved so its headlights land on the two dots
//   D2 0.30 headlights: DRL sweep, low beams flood towards the camera, bloom
//   D3 0.90 the garage strip light flickers on; the car rolls 3.5 m to its mark and dips its nose
//   D4 2.30 beauty pass: the camera arcs 25°, the strip light's reflection slides along the paint
//   D5 3.50 the scan: a plane sweeps nose to tail, paint gives way to the x-ray behind it
//   D6 4.80 the stage's camera director takes over and glides into the Cockpit; lights and bloom fade
// The short version (repeat launches): dots, headlights over the x-ray car, cockpit, in 1.8 s.
// At D6 the garage is taken down (v4 bug B7): floor, pool, beams, strip light and the bloom composer go, the black
// background fades to transparent so the page's backdrop comes up behind the car, and only the lamps fade out.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { forgetScene, loadScene } from '../stage/carModel.js';
import { HANDOFF } from '../content/handoff.ts';

export const BEATS = {
  full: { d2: 0.3, d3: 0.9, d4: 2.3, d5: 3.5, d6: 4.8, end: 5.8 },
  short: { d2: 0.15, xray: 0.4, d6: 1.15, end: 1.75 },
};
const ROLL = 3.5;                     // m behind the stop mark
const WARM = new THREE.Color('#FFF6E8');
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const band = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const E3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// the strip light's flicker (spec 02 D3): keyframes over 1 s, held (steps)
const FLICKER = [[0, 0], [0.08, 0.85], [0.12, 0.1], [0.2, 0.9], [0.26, 0.25], [0.34, 1], [0.4, 0.6], [0.48, 1]];
const flicker = (u) => { let v = 0; for (const [at, x] of FLICKER) if (u >= at) v = x; return v; };

/** A soft round glow texture (flares, the floor pool). */
function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([at, col]) => g.addColorStop(at, col));
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The haze of a low beam: an open cone, brightest at the lamp, soft at the rim (fresnel), additive. */
function beamMesh() {
  const g = new THREE.ConeGeometry(2.2, 9, 32, 1, true);
  g.translate(0, -4.5, 0);                            // apex at the origin, opening along -y
  g.rotateZ(Math.PI / 2);                             // ... along +x, the car's forward axis
  const m = new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uColor: { value: WARM.clone() } },
    vertexShader: `varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() { vAlong = clamp(position.x / 9.0, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uAlpha; uniform vec3 uColor; varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        gl_FragColor = vec4(uColor, 0.05 * (1.0 - vAlong) * f * uAlpha); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(g, m);
}

/**
 * opts: { gl, scene, camera, W, H, type, geo, mode: 'full' | 'short', cream, engineBad, emit(name, data) }
 * Returns { ready: Promise, update(t, dt) -> camera state | null, finish(), dispose() }.
 */
export function createIntro(opts) {
  const { gl, scene, mode } = opts;
  const B = BEATS[mode];
  const group = new THREE.Group();
  group.name = 'intro';
  scene.add(group);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const fwd = new THREE.Vector3(opts.geo.fwd[0], 0, opts.geo.fwd[1]);
  const side = new THREE.Vector3(opts.geo.side[0], 0, opts.geo.side[1]);
  const prev = { background: scene.background, environment: scene.environment, envI: scene.environmentIntensity, fog: scene.fog };
  scene.fog = null;
  scene.background = new THREE.Color(0, 0, 0);
  const prevClip = gl.localClippingEnabled;
  gl.localClippingEnabled = true;

  // ---- garage: floor, overhead strip (RectAreaLight + its tube), the light pool, environment for the paint
  RectAreaLightUniformsLib.init();
  const floorFade = keep(glowTexture([[0, '#ffffff'], [0.45, '#bdbdbd'], [0.8, '#2a2a2a'], [1, '#000000']]));
  floorFade.colorSpace = THREE.NoColorSpace;
  const floorMat = keep(new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: 0.7, metalness: 0, alphaMap: floorFade, transparent: true, depthWrite: false }));
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(24, 24)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const strip = new THREE.RectAreaLight(WARM, 0, 2.2, 0.15);
  strip.position.set(0, 3.2, 0);
  strip.lookAt(0, 0, 0);
  if (Math.abs(fwd.z) > 0.5) strip.rotateZ(Math.PI / 2);   // the strip runs along the car
  group.add(strip);
  const tubeMat = keep(new THREE.MeshBasicMaterial({ color: WARM.clone(), toneMapped: false }));
  const tube = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 0.03, 0.12)), tubeMat);
  tube.position.copy(strip.position);
  if (Math.abs(fwd.z) > 0.5) tube.rotation.y = Math.PI / 2;
  group.add(tube);
  const poolTex = keep(glowTexture([[0, 'rgba(255,238,212,0.55)'], [0.5, 'rgba(255,238,212,0.16)'], [1, 'rgba(255,238,212,0)']]));
  const poolMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending }));
  const pool = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.004;
  pool.scale.set(7.5, 4.6, 1);
  group.add(pool);
  const pmrem = new THREE.PMREMGenerator(gl);
  // 5M: the render target kept, not only its texture (three frees a target's texture only with the target), and the
  // room freed now (scene.js had the same fix)
  const room = new RoomEnvironment();
  const env = keep(pmrem.fromScene(room, 0.04)).texture;
  pmrem.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = env;
  scene.environmentIntensity = 0;

  // ---- post: bloom only while the intro runs (until D6). Its targets are full size x pixel ratio, with 4x MSAA:
  //      without it the render pass has no antialiasing at all (B7's stair-stepped edges)
  const dpr = gl.getPixelRatio();
  const composer = new EffectComposer(gl, new THREE.WebGLRenderTarget(opts.W * dpr, opts.H * dpr, { type: THREE.HalfFloatType, samples: 4 }));
  composer.setPixelRatio(dpr);
  composer.setSize(opts.W, opts.H);
  composer.addPass(new RenderPass(scene, opts.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(opts.W, opts.H), 1.2, 0.6, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- the car: painted (full intro only), on a rig that rolls and pitches; lamps and beams ride with it
  const rig = new THREE.Group();
  const pitch = new THREE.Group();                    // nose dip: pitch about the rear axle line
  rig.add(pitch);
  group.add(rig);
  const lamps = [];                                    // [{ pos (rig space), mats: [], spot, beam, flare }]
  const lampMats = [];
  const wheels = [];
  const paintMats = [];
  const paintPlane = new THREE.Plane(fwd.clone().negate(), 0);
  const xrayPlane = new THREE.Plane(fwd.clone(), 0);      // one plane object: materials keep their programs
  let paint = null;
  let wheelR = 0.33;

  function addLamp(pos, mats) {
    const spot = new THREE.SpotLight(WARM, 0, 30, 0.42, 0.65, 1.4);
    spot.position.copy(pos);
    spot.target.position.copy(pos).addScaledVector(fwd, 12).add(new THREE.Vector3(0, -0.6, 0));
    const beam = beamMesh();
    keep(beam.geometry); keep(beam.material);
    beam.position.copy(pos);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), fwd);
    const flareMat = keep(new THREE.SpriteMaterial({ map: flareTex, color: WARM, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    const flare = new THREE.Sprite(flareMat);
    flare.position.copy(pos).addScaledVector(fwd, 0.03);
    flare.scale.setScalar(0);
    pitch.add(spot, spot.target, beam, flare);
    lamps.push({ pos, mats, spot, beam, flare, flareMat });
  }
  const flareTex = keep(glowTexture([[0, 'rgba(255,250,240,1)'], [0.18, 'rgba(255,240,214,0.55)'], [1, 'rgba(255,236,206,0)']]));

  /** Lamps from named meshes, else a glowing pair at the car's front corners (models without lamp meshes). */
  function setupLamps(root, bb) {
    const named = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isMesh && /^light_front_/.test(o.name)) named.push(o); });
    const sides = { l: [], r: [] };
    for (const o of named) sides[/^light_front_l/.test(o.name) ? 'l' : 'r'].push(o);
    for (const k of ['l', 'r']) {
      if (sides[k].length) {
        const box = new THREE.Box3();
        sides[k].forEach((o) => box.expandByObject(o));
        const pos = box.getCenter(new THREE.Vector3());
        pitch.worldToLocal(pos);
        const mats = [];
        sides[k].forEach((o) => {
          const m = o.material.clone();
          m.emissive = WARM.clone();
          m.emissiveIntensity = 0;
          m.toneMapped = false;
          o.material = m;
          mats.push(m);
          lampMats.push(m);
        });
        addLamp(pos, mats);
      }
    }
    if (!lamps.length) {
      const size = bb.getSize(new THREE.Vector3());
      const front = fwd.x !== 0 ? (fwd.x > 0 ? bb.max.x : bb.min.x) : (fwd.z > 0 ? bb.max.z : bb.min.z);
      for (const s of [1, -1]) {
        const pos = new THREE.Vector3().addScaledVector(fwd, front - 0.04 * Math.sign(front || 1));
        pos.addScaledVector(side, s * 0.33 * (fwd.x !== 0 ? size.z : size.x));
        pos.y = bb.min.y + 0.52 * size.y;
        const m = keep(new THREE.MeshBasicMaterial({ color: WARM.clone(), transparent: true, opacity: 0, toneMapped: false }));
        const disc = new THREE.Mesh(keep(new THREE.SphereGeometry(0.07, 16, 12)), m);
        disc.scale.set(0.5, 1, 1.6);
        disc.position.copy(pos);
        pitch.add(disc);
        lampMats.push(m);
        addLamp(pos, [m]);
      }
    }
  }

  // which side is which on screen: the camera looks back at the car from its front, so its right is the
  // car's left; sort the two lamps by their screen x when solving
  const ready = (async () => {
    if (mode === 'full') {
      const gltf = await loadScene(`/models/paint/${opts.type}.glb`);
      paint = gltf.clone(true);
      paint.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const cl = mats.map((m) => { const c = m.clone(); c.clippingPlanes = [paintPlane]; c.clipShadows = true; paintMats.push(c); return c; });
        o.material = Array.isArray(o.material) ? cl : cl[0];
      });
      for (const k of ['fl', 'fr', 'rl', 'rr']) {
        const hub = paint.getObjectByName(`tyre_${k}`);
        if (hub) wheels.push(hub);
      }
      if (wheels.length) {
        const b = new THREE.Box3().setFromObject(wheels[0]);
        wheelR = Math.max(0.2, (b.max.y - b.min.y) / 2);
      }
      pitch.add(paint);
      setupLamps(paint, new THREE.Box3().setFromObject(paint));
    } else {
      const bb = new THREE.Box3(new THREE.Vector3(...opts.geo.box.min), new THREE.Vector3(...opts.geo.box.max));
      setupLamps(new THREE.Group(), bb);
    }
    // pitch about the rear axle line, so the nose dips
    const back = new THREE.Box3().setFromObject(pitch);
    const pivot = fwd.x !== 0 ? (fwd.x > 0 ? back.min.x : back.max.x) * 0.55 : 0;
    pitch.position.addScaledVector(fwd, pivot);
    pitch.children.forEach((c) => c.position.addScaledVector(fwd, -pivot));
    lamps.forEach((l) => l.pos.addScaledVector(fwd, -pivot));
  })();

  // ---- the scan plane: one translucent sheet across the car (perpendicular to its length), soft at the edges,
  //      brightest at the floor, and its line on the floor
  const scanMat = keep(new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uColor: { value: new THREE.Color(opts.cream ? '#C4501E' : '#FFF1DC') } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uAlpha; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float a = edge * (0.10 + 0.25 * (1.0 - vUv.y)) * smoothstep(1.0, 0.75, vUv.y);
        gl_FragColor = vec4(uColor, a * uAlpha); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  const bbX = opts.geo.box;
  const width = Math.abs(fwd.x) > 0.5 ? bbX.max[2] - bbX.min[2] : bbX.max[0] - bbX.min[0];
  const sheetH = Math.min(1.75, bbX.max[1] + 0.2);
  const scan = new THREE.Mesh(keep(new THREE.PlaneGeometry(width + 0.5, sheetH)), scanMat);
  scan.position.y = sheetH / 2;
  scan.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd);    // the sheet's normal runs along the car
  const lineMat = keep(new THREE.MeshBasicMaterial({ color: opts.cream ? '#C4501E' : '#FFF1DC', transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const scanLine = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.04, width + 0.8)), lineMat);
  scanLine.rotation.x = -Math.PI / 2;
  if (Math.abs(fwd.z) > 0.5) scanLine.rotation.z = Math.PI / 2;
  scanLine.position.y = 0.006;
  const scanWide = new THREE.Group();
  scanWide.add(scan, scanLine);
  scanWide.visible = false;
  group.add(scanWide);
  const front = Math.abs(fwd.x) > 0.5 ? (fwd.x > 0 ? bbX.max[0] : -bbX.min[0]) : (fwd.z > 0 ? bbX.max[2] : -bbX.min[2]);
  const rear = Math.abs(fwd.x) > 0.5 ? (fwd.x > 0 ? bbX.min[0] : -bbX.max[0]) : (fwd.z > 0 ? bbX.min[2] : -bbX.max[2]);

  // ---- camera: D1 solved on the lamps; everything after in spherical terms around the moving car
  const v = new THREE.Vector3();
  let solved = null;
  function solve(W, H) {
    const L = lamps[0]?.pos, R = lamps[1]?.pos ?? lamps[0]?.pos;
    if (!L) return null;
    const mid = L.clone().add(R).multiplyScalar(0.5);
    const sep = Math.max(0.4, Math.abs(v.copy(L).sub(R).dot(side)));
    const fov = 30;
    const want = 2 * HANDOFF.dx * W;                  // px between the dots
    const dist = (sep * H) / (2 * Math.tan((fov * Math.PI) / 360) * want);
    return { mid, dist, fov };
  }

  let flashed = false;
  let t0 = null;
  const state = { az: Math.atan2(fwd.x, fwd.z), el: 0, dist: 10, fov: 30, tx: 0, ty: 0.68, tz: 0, xray: 0, opacity: 1, sx: opts.W / 2, sy: HANDOFF.y * opts.H };

  /**
   * Advance to t seconds; returns the camera state and the x-ray reveal ({ xray: 0..1 opacity, plane: Plane|null }).
   * Emits: 'lamps' (first frame the headlights are lit: the CSS veil can go), 'catch', 'caption', 'scan', 'd6'.
   */
  function update(t, W, H, dt) {
    if (t0 == null) t0 = t;
    const full = mode === 'full';
    if (!solved) {
      solved = solve(W, H);
      // short: the x-ray car's lines fade with depth from the real camera distance (the stage's 6-14 m fog would
      // dissolve a car seen from ~10 m almost entirely)
      if (!full && solved && prev.fog) scene.fog = new THREE.Fog(prev.fog.color, solved.dist, solved.dist + 8);
    }
    const s = solved;
    // the garage's beats exist only in the full version (B.d3 is undefined in the short one: these must be 0, not
    // NaN, or the NaN runs through the bloom chain as black blocks: B7's "slab")
    const garage = (a, b) => (full ? band(t, B.d3 + a, B.d3 + b) : 0);
    // where the car is: 3.5 m back until D3, then rolls to the mark (easeOutCubic over 1.4 s)
    const roll = full ? easeOutCubic(band(t, B.d3, B.d3 + 1.4)) : 1;
    const offset = full ? -ROLL * (1 - roll) : 0;
    rig.position.copy(fwd).multiplyScalar(offset);
    const travelled = ROLL * roll;
    wheels.forEach((w) => { w.rotation.z = -travelled / wheelR * Math.sign(fwd.x || 1); });
    // nose dip at the stop: -1.2° then a damped spring back (ω 18, ζ 0.35)
    const ts = t - (B.d3 + 1.4);
    const dip = full && ts > 0 ? -1.2 * Math.exp(-0.35 * 18 * ts) * Math.cos(18 * Math.sqrt(1 - 0.35 * 0.35) * ts) : 0;
    pitch.rotation.set(0, 0, 0);
    pitch.rotateOnAxis(side, THREE.MathUtils.degToRad(dip) * (fwd.x >= 0 ? 1 : -1));

    // lamps: DRL sweep then low beam (D2); the short version only lights them
    const d2 = band(t, B.d2, B.d2 + (full ? 0.35 : 0.2));
    const beamOn = full ? easeOutCubic(band(t, B.d2 + 0.3, B.d2 + 0.9)) : easeOutCubic(band(t, B.d2, B.d2 + 0.5));
    const lampsOut = full ? 1 - band(t, B.d5, B.d5 + 0.9) : 1 - band(t, B.d6, B.d6 + 0.4);
    // cream: daylight fills the garage (full: from 34 % of the flicker; short: as the x-ray car fades in, whose ink
    // lines would not show on black)
    const daylight = !opts.cream ? 0 : full ? garage(0.34, 1.14) : band(t, B.xray, B.xray + 0.5);
    for (const l of lamps) {
      l.beam.visible = full;                         // short: the camera sits inside the cones, they would haze it all
      l.spot.intensity = 16 * beamOn * lampsOut;
      l.beam.material.uniforms.uAlpha.value = beamOn * lampsOut * (1 - 0.7 * daylight) * 2.2;
      const fl = beamOn < 1 ? lerp(0, 1, beamOn) : lerp(1, 0.6, band(t, B.d2 + 0.9, B.d2 + 1.3));
      l.flare.scale.setScalar(0.55 * fl * lampsOut);
      l.flareMat.opacity = fl * lampsOut;
    }
    for (const m of lampMats) {
      if (m.isMeshBasicMaterial) m.opacity = d2 * lampsOut;
      else m.emissiveIntensity = 3 * d2 * lampsOut;
    }
    if (d2 > 0.05 && !opts.lit) { opts.lit = true; opts.emit('lamps'); }
    if (full && t >= B.d2 + 0.25 && !opts.caught) { opts.caught = true; opts.emit('catch'); }

    // the garage light (D3) and the paint's environment
    const fk = full ? flicker(band(t, B.d3, B.d3 + 1)) : 0;
    const fadeOut = 1 - band(t, B.d6, B.d6 + 0.8);
    strip.intensity = 4.5 * fk * fadeOut;
    tubeMat.color.copy(WARM).multiplyScalar(0.2 + 2.2 * fk * fadeOut);
    tube.visible = full && fk > 0;
    scene.environmentIntensity = 0.45 * garage(0.34, 0.8) * fadeOut;
    poolMat.opacity = 0.6 * garage(0.34, 0.9) * fadeOut;
    pool.visible = full;
    // the beauty pass: the reflection slides 1.6 m along the paint
    const slide = full ? easeInOutSine(band(t, B.d4, B.d5)) : 0;
    strip.position.copy(fwd).multiplyScalar(lerp(0.8, -0.8, slide)).setY(3.2);
    tube.position.copy(strip.position);
    // cream: the garage fills with daylight from 34 % of the flicker
    if (opts.cream && !handed) {
      scene.background.set('#000000').lerp(new THREE.Color('#F3EEE4'), daylight);
      floorMat.color.set('#0d0d0e').lerp(new THREE.Color('#e9e2d4'), daylight);
    }
    floor.visible = full;
    floorMat.opacity = fadeOut;
    bloom.strength = full ? lerp(0.9, 0.45, band(t, B.d5, B.d6)) : 0.8 * (1 - band(t, B.d6, B.end));
    bloom.strength *= 1 - 0.85 * daylight;           // cream: daylight needs no glow, and bloom would haze the paper

    // the scan (D5): paint on the unscanned side of the plane, x-ray on the scanned side
    let xray = 0;
    let plane = null;
    if (full) {
      const u = band(t, B.d5, B.d6);
      const pos = lerp(front + 0.05, rear - 0.05, easeInOutQuad(u));
      paintPlane.normal.copy(fwd).negate();
      paintPlane.constant = pos;                      // keep where fwd·p <= pos
      scanWide.visible = u > 0 && u < 1;
      scanWide.position.copy(fwd).multiplyScalar(pos);
      scanMat.uniforms.uAlpha.value = Math.min(1, Math.sin(Math.PI * u) * 2.5);
      lineMat.opacity = Math.min(1, Math.sin(Math.PI * u) * 2.5) * 0.9;
      if (u > 0) {
        xray = 1;
        xrayPlane.constant = -pos;                    // keep where fwd·p >= pos
        plane = u < 1 ? xrayPlane : null;
        if (!opts.scanning) { opts.scanning = true; opts.emit('scan'); }
      }
      if (paint) paint.visible = u < 1;
      const eng = opts.geo.engine;
      const engAlong = eng[0] * fwd.x + eng[2] * fwd.z;
      if (!flashed && u > 0 && pos <= engAlong) { flashed = true; opts.emit('engine'); }
      if (t >= B.d4 && !opts.captioned) { opts.captioned = true; opts.emit('caption'); }
    } else {
      xray = easeOutCubic(band(t, B.xray, B.xray + 0.5));
    }

    // camera
    const az0 = Math.atan2(fwd.x, fwd.z);
    if (full) {
      const k3 = E3(band(t, B.d3, B.d3 + 1.4));
      const arc = easeInOutSine(band(t, B.d4, B.d5));
      state.az = az0 + THREE.MathUtils.degToRad(35) * k3 + THREE.MathUtils.degToRad(25) * arc;
      state.el = lerp(0, lerp(0.08, 0.22, k3), k3);
      state.dist = lerp(s.dist, 9.0, k3) - 0.6 * arc;
      const carMid = v.copy(s.mid).addScaledVector(fwd, offset);
      state.tx = lerp(carMid.x, 0, k3);
      state.ty = lerp(s.mid.y, 0.62, k3);
      state.tz = lerp(carMid.z, 0, k3);
    } else {
      state.az = az0; state.el = 0; state.dist = s.dist;
      state.tx = s.mid.x; state.ty = s.mid.y; state.tz = s.mid.z;
    }
    state.fov = s.fov;
    state.sx = W / 2;
    state.sy = HANDOFF.y * H;
    // a tiny shake while idling, gone by the scan
    if (full && t > B.d2 + 0.3 && t < B.d5) {
      const amp = 0.0004 * (1 - band(t, B.d4, B.d5));
      state.az += amp * Math.sin(t * 47.0);
      state.el += amp * Math.sin(t * 61.0 + 1.3);
    }
    if (t >= B.d6 && !handed) handoff();
    if (handed) gl.setClearColor(clearAtD6, 1 - band(t, B.d6, B.d6 + 0.5));   // the black (or daylight) fades out
    if (t >= B.d6 && !opts.handed) { opts.handed = true; opts.emit('d6'); }
    return { cam: state, xray, plane };
  }

  /** D6: take the garage down (not just fade it): no floor, pool, beams, strip or scan; no composer from here. */
  let handed = false;
  const clearAtD6 = new THREE.Color();
  function handoff() {
    handed = true;
    clearAtD6.copy(scene.background?.isColor ? scene.background : new THREE.Color(0, 0, 0));
    group.remove(floor, pool, strip, tube, scanWide);
    for (const l of lamps) l.beam.removeFromParent();
    scene.background = prev.background;
    scene.environment = prev.environment;
    scene.environmentIntensity = prev.envI ?? 1;
    scene.fog = prev.fog;
  }

  /** The intro's frame: through the bloom composer until D6, then the plain renderer (its clear colour fades). */
  function render(dt) {
    if (handed) gl.render(scene, opts.camera);
    else composer.render(dt);
  }

  function setSize(W, H) {
    composer.setSize(W, H);
    bloom.resolution.set(W, H);
    solved = null;
  }

  /** Out of the scene, the scene's state given back (once). GPU resources stay until dispose(). */
  let detached = false;
  function detach() {
    if (detached) return;
    detached = true;
    scene.remove(group);
    gl.setClearColor(0x000000, 0);                    // the stage's own: transparent over the page
    scene.background = prev.background;
    scene.environment = prev.environment;
    scene.environmentIntensity = prev.envI ?? 1;
    scene.fog = prev.fog;
    gl.localClippingEnabled = prevClip;
  }

  /** Detach, then free the GPU side. Not while gl.compileAsync is checking these materials (the caller waits). */
  function dispose() {
    detach();
    paintMats.forEach((m) => m.dispose());
    lampMats.forEach((m) => m.dispose?.());
    disposables.forEach((d) => d.dispose?.());
    composer.dispose();
    bloom.dispose();
    if (paint) forgetScene(`/models/paint/${opts.type}.glb`);   // the painted car is not needed again this session
    paint = null;
  }

  return { ready, update, render, setSize, detach, dispose, beats: B, get handed() { return handed; } };
}
