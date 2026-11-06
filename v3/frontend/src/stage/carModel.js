// The persistent stage's car: the same technical-illustration x-ray as components/Car3D.jsx (hidden-line
// transparency, depth fade, fresnel skin, view-dependent silhouette), with every material registered in a
// layer so the camera director can fade the body into an x-ray with one number (spec 01 §3):
//   shell  outline, body / glass / detail lines, lights      lerp(1, 0.14, xray)
//   flow   flow + section lines                               1 - smoothstep(0, 0.6, xray)
//   inner  interior lines                                     lerp(1, 0.08, xray)
//   skins  fresnel skins (uniform k)                          lerp(1, 0.25, xray)
//   hot    zone and tyre lines (not the pulsing ones)         min(1, base * lerp(1, 1.35, xray))
// and one more multiplier on everything: the car's opacity (lights down / up, car-type cross-fade).
// v4 bug B6: the car is built once per type. Zone statuses and the theme only re-style it (styleCar), and the
// heavy geometry (feature edges, silhouette adjacency) is computed in a Web Worker: the design lines show at
// once, the outlines and part edges fade in over 0.2 s when the worker is done.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { dequantize } from '../lib/dequantize.js';
import { lampPair } from './carGeometry.js';
import { sideOfBox } from './straighten.js';
import { patchXray } from './reveal.js';
import { straightenFront } from './straightenScene.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { cssVar } from '../theme.js';

// ------------------------------------------------------------------ loading: only the car that is paired
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();                     // url -> Promise<THREE.Group>, so re-pairing a previous car is instant
const aborts = new Map();                    // url -> AbortController while its download runs

/** The parsed glTF scene for one URL, fetched once per session. onStage(name): timing marks. */
export function loadScene(url, { onStage } = {}) {
  if (!cache.has(url)) {
    onStage?.('glbStart');
    const ctl = new AbortController();
    aborts.set(url, ctl);
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const p = fetch(url, { credentials: 'same-origin', signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((buf) => { onStage?.('glbFetched'); return loader.parseAsync(buf, base); })
      .then((g) => { onStage?.('glbParsed'); aborts.delete(url); return dequantize(g.scene); });
    p.catch(() => { cache.delete(url); aborts.delete(url); });
    cache.set(url, p);
  }
  return cache.get(url);
}

/** Stop a download that is no longer wanted (the live link reports a different car than the one preloaded). */
export function abortScene(url) {
  aborts.get(url)?.abort();
  aborts.delete(url);
  cache.delete(url);
  document.querySelector(`link[rel="preload"][href="${url}"]`)?.remove();
}
export const xrayUrl = (type) => `/models/${type}.glb`;

/** Drop a model from the cache and free its GPU resources (the painted car, once the intro is over). */
export function forgetScene(url) {
  dropScene(url)();
}
/**
 * Out of the cache now (the next loadScene fetches a fresh copy: nothing of this one is shared with it); the returned
 * function frees this copy's geometry, materials and textures, whenever its user is done with it.
 */
export function dropScene(url) {
  const p = cache.get(url);
  cache.delete(url);
  return () => p?.then((root) => root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) m[k]?.dispose();
      m.dispose();
    }
  }), () => {});
}

// ------------------------------------------------------------------ styling (from Car3D.jsx)
export const palette = () => ({
  status: { ok: cssVar('--text-2'), info: cssVar('--p4'), warning: cssVar('--p2'), critical: cssVar('--p1') },
  ink: cssVar('--car-ink'), glass: cssVar('--car-glass'), part: cssVar('--car-part'), zone: cssVar('--car-zone'),
  interior: cssVar('--car-interior'), dots: cssVar('--car-dots'), fog: cssVar('--car-fog'),
  lightFront: cssVar('--car-light-front'), lightRear: cssVar('--car-light-rear'),
});

// [width px, opacity] per pass. v / gv: the line and its glow where the body does not hide it; h / gh: where
// it does. A zone that is not OK draws every zone and tyre line with the alarm passes (BAD) in its colour.
const NORMAL = {
  outline: { gv: [5, 0.06], v: [2.2, 1], h: [1.2, 0.16] },
  tyreOutline: { v: [1.8, 0.92], h: [1, 0.26] },
  body: { v: [1, 0.5], h: [1, 0.08] },
  flow: { v: [0.8, 0.12] },
  section: { v: [0.8, 0.16], h: [0.8, 0.04] },
  glass: { v: [1, 0.6], h: [1, 0.1] },
  interior: { v: [1.1, 0.72], h: [1, 0.24] },
  detail: { v: [1, 0.62], h: [1, 0.16] },
  part: { v: [1.1, 0.8], h: [1, 0.3] },
  zone: { v: [1.1, 0.7], h: [1, 0.36] },
  lightFront: { gv: [3, 0.25], v: [1, 0.9], h: [1, 0.2] },
  lightRear: { gv: [3, 0.25], v: [1, 0.9], h: [1, 0.2] },
};
const BAD = { gv: [5, 0.25], v: [1.7, 1], gh: [5, 0.2], h: [1.5, 0.9] };
const STATUSFUL = new Set(['zone', 'part', 'tyreOutline']);     // these follow their zone's status
const INK = { outline: 'ink', tyreOutline: 'ink', body: 'ink', flow: 'ink', section: 'ink', glass: 'glass', interior: 'interior',
  detail: 'part', part: 'part', zone: 'zone', lightFront: 'lightFront', lightRear: 'lightRear' };
const LAYER = { outline: 'shell', body: 'shell', glass: 'shell', detail: 'shell', lightFront: 'shell', lightRear: 'shell',
  flow: 'flow', section: 'flow', interior: 'inner', zone: 'hot', part: 'hot', tyreOutline: 'hot' };
const SLOTS = ['gv', 'v', 'gh', 'h'];

function zoneOf(obj) {
  for (let o = obj; o; o = o.parent) {
    const n = o.name || '';
    if (n.startsWith('zone_engine')) return 'engine';
    if (n.startsWith('zone_battery')) return 'battery';
    if (n.startsWith('zone_cooling')) return 'cooling';
    if (n.startsWith('zone_fuel')) return 'fuel';
    const m = n.match(/^tyre_(fl|fr|rl|rr)/);
    if (m) return `tyre_${m[1]}`;
  }
  return null;
}
const under = (obj, prefix) => { for (let o = obj; o; o = o.parent) if ((o.name || '').startsWith(prefix)) return true; return false; };
function groupOf(o, zone) {
  if (under(o, 'wire_body')) return 'body';
  if (under(o, 'wire_flow')) return 'flow';
  if (under(o, 'wire_section')) return 'section';
  if (under(o, 'wire_glass')) return 'glass';
  if (under(o, 'interior')) return 'interior';
  if (zone) return zone.startsWith('tyre') ? 'part' : 'zone';
  return 'detail';
}

/** Linear fog, but fading alpha instead of tinting: lines dissolve into whatever is behind the canvas. */
function fadeWithDepth(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
        gl_FragColor.a *= 1.0 - 0.8 * fogFactor;
      #endif`);
  };
  return material;
}
function lineMat(color, width, opacity, hidden) {
  const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, worldUnits: false, fog: true });
  if (hidden) m.depthFunc = THREE.GreaterDepth;
  // (spec 5F add-on 2: the launch intro's nano flip reveals the x-ray where its cubes have landed; off on the dashboard)
  return patchXray(fadeWithDepth(m), true);
}

// the skin takes clipping planes too (the launch intro's scan reveals the x-ray behind a moving plane)
const SKIN_VS = `
  #include <clipping_planes_pars_vertex>
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const SKIN_FS = `
  #include <clipping_planes_pars_fragment>
  uniform vec3 color; uniform float base; uniform float rim; uniform float k;
  varying vec3 vN; varying vec3 vV;
  void main() {
    #include <clipping_planes_fragment>
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
    gl_FragColor = vec4(color, (base + rim * f) * k);
  }`;
const skin = (color, base, rim) => patchXray(new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, base: { value: base }, rim: { value: rim }, k: { value: 1 } },
  vertexShader: SKIN_VS, fragmentShader: SKIN_FS, transparent: true, depthWrite: false, clipping: true,
}));
/** xyz as a fresh Float32Array (copies; works for indexed, interleaved and quantized attributes). */
function floatPositions(attr) {
  const f = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) { f[3 * i] = attr.getX(i); f[3 * i + 1] = attr.getY(i); f[3 * i + 2] = attr.getZ(i); }
  return f;
}
/** Segment positions of a line object (LINES primitive, indexed or not). */
function linePositions(geo) {
  const p = geo.attributes.position;
  if (!geo.index) return floatPositions(p);
  const idx = geo.index.array;
  const out = new Float32Array(idx.length * 3);
  for (let i = 0; i < idx.length; i++) { out[3 * i] = p.getX(idx[i]); out[3 * i + 1] = p.getY(idx[i]); out[3 * i + 2] = p.getZ(idx[i]); }
  return out;
}
const meshArrays = (g) => ({ pos: floatPositions(g.attributes.position), index: g.index ? Uint32Array.from(g.index.array) : null });

// ------------------------------------------------------------------ the worker (one per session)
let worker = null;
let seq = 0;
const pending = new Map();
/** Run the heavy geometry jobs in the worker, or inline where workers are unavailable. */
function runJobs(jobs) {
  if (typeof Worker === 'undefined') return import('./carGeometry.js').then((m) => m.computeCar(jobs));
  if (!worker) {
    worker = new Worker(new URL('./carWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { pending.get(e.data.id)?.(e.data.r); pending.delete(e.data.id); };
  }
  const id = ++seq;
  const transfer = [];
  for (const j of jobs.edges) { transfer.push(j.pos.buffer); if (j.index) transfer.push(j.index.buffer); }
  for (const j of jobs.sils) for (const pt of j.parts) { transfer.push(pt.pos.buffer); if (pt.index) transfer.push(pt.index.buffer); }
  return new Promise((resolve) => { pending.set(id, resolve); worker.postMessage({ id, jobs }, transfer); });
}

/** View-dependent outline: edges where a face turned towards the camera meets one turned away. The adjacency
 *  comes precomputed (carGeometry.silhouetteData); each frame only the facing test runs. */
class Silhouette {
  constructor(data, host, maxOut = 6000) {
    Object.assign(this, data, { facing: new Uint8Array(data.nf), host, max: maxOut });
    this.geo = new LineSegmentsGeometry().setPositions(new Float32Array(maxOut * 6));
    this.geo.instanceCount = 0;
    this.cam = new THREE.Vector3();
    this.last = new THREE.Vector3(Infinity, 0, 0);
  }

  update(cameraWorld) {
    this.cam.copy(cameraWorld);
    this.host.worldToLocal(this.cam);
    if (this.cam.distanceToSquared(this.last) < 1e-6) return;   // rebuilt only when the camera moved
    this.last.copy(this.cam);
    const { N, C, P, facing, ea, eb, f1, f2 } = this;
    const cx = this.cam.x, cy = this.cam.y, cz = this.cam.z;
    for (let f = 0, k = 0; f < this.nf; f++, k += 3) {
      facing[f] = N[k] * (cx - C[k]) + N[k + 1] * (cy - C[k + 1]) + N[k + 2] * (cz - C[k + 2]) > 0 ? 1 : 0;
    }
    const out = this.geo.attributes.instanceStart.data.array;
    let n = 0;
    for (let e = 0; e < ea.length && n < this.max; e++) {
      if (f2[e] < 0 || facing[f1[e]] === facing[f2[e]]) continue;
      const p = 3 * ea[e], q = 3 * eb[e], o = 6 * n++;
      out[o] = P[p]; out[o + 1] = P[p + 1]; out[o + 2] = P[p + 2];
      out[o + 3] = P[q]; out[o + 4] = P[q + 1]; out[o + 5] = P[q + 2];
    }
    this.geo.attributes.instanceStart.data.needsUpdate = true;
    this.geo.instanceCount = n;
  }
}

/** One line set's passes as LineSegments2 objects, registered for styling and fading. */
function addLines(built, o, geo, role, zone, { child = true, phase2 = false, order = 3 } = {}) {
  const slots = STATUSFUL.has(role) ? SLOTS : SLOTS.filter((k) => NORMAL[role][k]);
  for (const slot of slots) {
    const hidden = slot === 'h' || slot === 'gh';
    const m = lineMat('#ffffff', 1, 0, hidden);
    if (built.clip) m.clippingPlanes = built.clip;
    const l = new LineSegments2(geo, m);
    l.renderOrder = hidden ? 2 : order;
    l.frustumCulled = false;
    if (child) o.add(l);
    else { l.position.copy(o.position); l.quaternion.copy(o.quaternion); l.scale.copy(o.scale); o.parent.add(l); }
    built.owned.push(m);
    built.lines.push({ m, obj: l, role, slot, zone, layer: LAYER[role], base: 0, bad: false, phase2 });
  }
}

/**
 * Colour the car for these zone statuses and this palette: line widths, opacities and colours, which passes
 * show, the alarm fills, the skins. Cheap: nothing is rebuilt (zone changes and theme switches call it).
 */
/**
 * Spec 5M: line widths are in device pixels (worldUnits: false), and the look was drawn at the pixel ratio the canvas
 * used to get (min(devicePixelRatio, 2)). The stage now draws at a lower ratio (1.5 on Retina, 1 while the camera
 * sweeps), so widths are scaled by ratio / that, and the lines keep their weight on screen.
 */
let lineScale = 1;
export function setLineScale(k) { lineScale = k; }

export function styleCar(built, zones, C = palette()) {
  built.zones = zones; built.C = C;
  const statusOf = (z) => (z ? zones?.[z] || 'ok' : 'ok');
  for (const e of built.lines) {
    const status = statusOf(e.zone);
    const bad = STATUSFUL.has(e.role) && status !== 'ok';
    const st = bad ? BAD[e.slot] : NORMAL[e.role][e.slot];
    e.obj.visible = !!st;
    e.bad = bad;
    if (!st) continue;
    e.m.linewidth = st[0] * lineScale;
    e.base = st[1];
    e.m.color.set(bad ? C.status[status] || C.status.warning : C[INK[e.role]]);
  }
  for (const f of built.fills) {
    const status = statusOf(f.zone);
    f.bad = status !== 'ok';
    f.mesh.visible = f.bad;
    f.m.color.set(C.status[status] || C.status.ok);
  }
  for (const f of built.lightFills) f.m.color.set(C[f.role]);
  for (const sk of built.skins) sk.m.uniforms.color.value.set(C[sk.role]);
  // spec 5M: the faulty parts pulse (applyLayers), so the stage keeps drawing (at its slow rate) while any are shown
  built.pulsing = built.lines.some((e) => e.bad && e.obj.visible) || built.fills.some((f) => f.bad);
}

/**
 * Build the car from a loaded glTF scene. Returns at once with the cheap parts (skins, fills, design lines);
 * built.ready resolves when the worker's part edges and outlines have been added (they fade in over 0.2 s).
 * built: { root, lines, fills, lightFills, skins, centers, silhouettes, owned, ready }. owned lists every
 * geometry and material created here (the glTF's own geometry is shared with the cache and never disposed).
 */
export function buildCar(scene, zones, C = palette()) {
  const root = scene.clone(true);
  // the front wheels straight (spec 5F add-on 1: the sedan's are modelled steered 26.5 deg), before any line copies a
  // part's transform; the clone owns its node transforms, the cached glTF is untouched
  const bb0 = new THREE.Box3().setFromObject(root);
  straightenFront(root, sideOfBox(bb0.min.toArray(), bb0.max.toArray()));
  const built = { root, lines: [], fills: [], lightFills: [], skins: [], centers: {}, silhouettes: [], owned: [], clip: null, phase2At: 0,
    frontLamps: [] };
  const box = new THREE.Box3();
  const extra = [];
  const shell = [];
  const tyres = [];
  const edgeJobs = [];
  let engineBox = null;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const zone = zoneOf(o);
    const group = groupOf(o, zone);
    if (o.isLine) {                                   // design lines from Blender: drawn at once
      o.visible = false;
      const geo = new LineSegmentsGeometry().setPositions(linePositions(o.geometry));
      built.owned.push(geo);
      addLines(built, o, geo, group, zone, { child: false });
      return;
    }
    if (!o.isMesh) return;
    const mat = (o.material && o.material.name) || '';
    if (zone && (mat === 'Zone' || mat === 'Tyre')) {
      box.setFromObject(o);
      const c = box.getCenter(new THREE.Vector3());
      built.centers[zone] = mat === 'Tyre' || !built.centers[zone] ? c : built.centers[zone].lerp(c, 0.5);
      if (zone === 'engine' && mat === 'Zone') engineBox = engineBox ? engineBox.union(box) : box.clone();
    }
    if (under(o, 'body')) {
      shell.push(o);
      if (mat === 'Glass') {
        o.material = skin(C.glass, 0.012, 0.16);
        o.renderOrder = 1;
        built.skins.push({ m: o.material, role: 'glass' });
      } else {
        o.material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
        o.renderOrder = -1;
        const sk = new THREE.Mesh(o.geometry, skin(C.interior, 0.008, 0.13));
        sk.renderOrder = 1;
        built.skins.push({ m: sk.material, role: 'interior' });
        extra.push([o, sk]);
      }
      built.owned.push(o.material);
      return;
    }
    if (mat === 'Zone') {
      o.material = patchXray(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.08, depthWrite: false, depthTest: false }));
      built.owned.push(o.material);
      built.fills.push({ mesh: o, m: o.material, zone });
      edgeJobs.push({ o, angle: 25, role: 'zone', zone });
    } else if (mat === 'Tyre') {
      tyres.push([o, zone]);
      o.material = patchXray(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false, depthTest: false }));
      built.owned.push(o.material);
      built.fills.push({ mesh: o, m: o.material, zone });
    } else if (mat === 'LightFront' || mat === 'LightRear') {
      if (mat === 'LightFront') lampVertices(o, built.frontLamps);   // (spec 5F: the intro's lamp glows)
      const role = mat === 'LightFront' ? 'lightFront' : 'lightRear';
      o.material = patchXray(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.18, depthWrite: false }));
      built.owned.push(o.material);
      built.lightFills.push({ m: o.material, role, base: 0.18 });
      edgeJobs.push({ o, angle: 30, role, zone: null });
    } else {                                            // mirrors, handles, grille, rails, silencer: outlines only
      o.material = new THREE.MeshBasicMaterial({ visible: false });
      built.owned.push(o.material);
      edgeJobs.push({ o, angle: 30, role: 'detail', zone: null });
    }
  });
  extra.forEach(([o, sk]) => o.add(sk));
  built.skins.forEach((sk) => built.owned.push(sk.m));
  if (engineBox) built.centers.engineBox = engineBox;
  styleCar(built, zones, C);

  // the heavy half, off the main thread: part edges and the outlines (body shell, each tyre)
  const sils = [];
  if (shell.length) sils.push({ id: 'shell', parts: shell.map((m) => meshArrays(m.geometry)), host: shell[0], role: 'outline', zone: null, order: 4 });
  tyres.forEach(([t, zone], i) => sils.push({ id: `tyre${i}`, parts: [meshArrays(t.geometry)], host: t, role: 'tyreOutline', zone, order: 4 }));
  const jobs = {
    edges: edgeJobs.map((j, i) => ({ id: i, ...meshArrays(j.o.geometry), angle: j.angle })),
    sils: sils.map(({ id, parts }) => ({ id, parts })),
  };
  built.ready = runJobs(jobs).then((res) => {
    if (built.disposed) return built;
    res.edges.forEach(({ id, seg }) => {
      const j = edgeJobs[id];
      const geo = new LineSegmentsGeometry().setPositions(seg);
      built.owned.push(geo);
      addLines(built, j.o, geo, j.role, j.zone, { phase2: true });
    });
    res.sils.forEach((d) => {
      const s = sils.find((x) => x.id === d.id);
      const sil = new Silhouette(d, s.host);
      built.owned.push(sil.geo);
      addLines(built, s.host, sil.geo, s.role, s.zone, { child: false, phase2: true, order: s.order });
      built.silhouettes.push(sil);
    });
    styleCar(built, built.zones, built.C);
    built.phase2At = performance.now();
    return built;
  });
  return built;
}

const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Fade the layers for an x-ray amount and an overall opacity; pulse the faulty zones (k = pulse phase 0..1).
 * Returns true while the worker's lines are still fading in.
 */
export function applyLayers(built, xray, opacity, k) {
  const f = { shell: lerp(1, 0.14, xray), flow: 1 - smoothstep(0, 0.6, xray), inner: lerp(1, 0.08, xray) };
  const hotK = lerp(1, 1.35, xray);
  const p2 = built.phase2At ? Math.min(1, (performance.now() - built.phase2At) / 200) : 0;
  for (const e of built.lines) {
    if (!e.obj.visible) continue;
    let o;
    if (e.bad) o = e.base * (0.45 + 0.55 * k);
    else if (e.layer === 'hot') o = Math.min(1, e.base * hotK);
    else o = e.base * f[e.layer];
    e.m.opacity = o * opacity * (e.phase2 ? p2 : 1);
  }
  for (const fl of built.fills) if (fl.bad) fl.m.opacity = (0.03 + 0.08 * k + 0.08 * xray) * opacity;   // the faulty engine glows harder in the dive
  for (const lf of built.lightFills) lf.m.opacity = lf.base * f.shell * opacity;
  for (const sk of built.skins) sk.m.uniforms.k.value = lerp(1, 0.25, xray) * opacity;
  built.root.visible = opacity > 0.002;
  return built.phase2At > 0 && p2 < 1;
}

/** Plain-array geometry for the director: front axis, engine centre, zone centres, bounding radius. */
export function geometryOf(built) {
  const bb = new THREE.Box3().setFromObject(built.root);
  const centre = bb.getCenter(new THREE.Vector3());
  const size = bb.getSize(new THREE.Vector3());
  const e = built.centers.engine || new THREE.Vector3(centre.x + size.x * 0.3, 0.7, centre.z);
  const along = size.x >= size.z ? 'x' : 'z';
  const sign = Math.sign(e[along] - centre[along]) || 1;
  const fwd = along === 'x' ? [sign, 0] : [0, sign];
  const side = along === 'x' ? [0, 1] : [1, 0];
  const zones = {};
  for (const [z, c] of Object.entries(built.centers)) if (c.isVector3) zones[z] = [c.x, c.y, c.z];
  return {
    fwd, side, engine: [e.x, e.y, e.z], zones, centerY: 0.7,
    radius: Math.max(1.5, 0.5 * Math.hypot(size.x, size.y, size.z)),
    box: { min: bb.min.toArray(), max: bb.max.toArray() },
    lamps: lampPair(built.frontLamps, centre.toArray(), size.toArray(), fwd, side),
  };
}

/** A LightFront mesh's vertices in the car's coordinates (at most ~400 of them), onto `out` (flat xyz). */
function lampVertices(o, out) {
  const pos = o.geometry?.attributes?.position;
  if (!pos) return;
  const v = new THREE.Vector3();
  const step = Math.max(1, Math.floor(pos.count / 400));
  for (let i = 0; i < pos.count; i += step) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    out.push(v.x, v.y, v.z);
  }
}

/** Clip every material of the built car to these planes (null: none). Used by the launch intro's scan. */
export function clipCar(built, planes) {
  if (!planes && !built.clip) return;                  // nothing to undo: no material is touched (no program re-resolved)
  built.clip = planes;
  for (const m of built.owned) {
    if (!m.isMaterial) continue;
    m.clippingPlanes = planes;
    m.needsUpdate = true;
  }
}

/** Free everything buildCar created (not the cached glTF geometry). */
export function disposeCar(built) {
  built.disposed = true;
  built.root.removeFromParent();
  for (const x of built.owned) x.dispose?.();
}

/**
 * The floor under the car, drawn before the shell so it shows through the x-ray (5I). Part of the 3-D scene, so it moves with the
 * camera. Everything is drawn in car lengths (1 = the car's length) inside `fit`, which `fit(length)` scales to the paired car:
 *   a faint perspective grid   1 px lines, 5 % at the car, fading to nothing by 1.5 car lengths out
 *   a floor pool               a soft elliptical pool under the car, low opacity, tinted by the car's health (`mood`): neutral
 *                              when healthy, amber on a warning, red on critical, easing over about 600 ms. In the dark theme
 *                              it is light (a glow on the floor); in the light theme it is a soft shadow, same tints.
 *   the contact shadow         the tight dark pool the car stands in (unchanged)
 * Health colour lives here and on status elements only, never as page decoration.
 */
export const FLOOR_MOODS = {
  dark: { ok: { colour: 'ink', strength: 0.12 }, warning: { colour: 'warning', strength: 0.5 }, critical: { colour: 'critical', strength: 0.5 } },
  light: { ok: { colour: 'ink', strength: 0.16 }, warning: { colour: 'warning', strength: 0.3 }, critical: { colour: 'critical', strength: 0.34 } },
};
export const GRID = { alpha: 0.05, reach: 1.5, cell: 0.1, seg: 0.05 };   // peak alpha, car lengths to nothing, cell size and line segment length
export const MOOD_MS = 600;

export function makeFloor(C = palette(), theme = 'dark') {
  const group = new THREE.Group();
  const fit = new THREE.Group();
  group.add(fit);
  const moods = FLOOR_MOODS[theme === 'light' ? 'light' : 'dark'];
  const colours = { ink: new THREE.Color(C.ink || '#EEEAE3'), warning: new THREE.Color(C.status.warning || '#E9B35A'), critical: new THREE.Color(C.status.critical || '#FF6A3D') };

  // ---- the grid: lines along x and z, cut into short segments so each end can carry its own fade
  const R = GRID.reach, pos = [], col = [];
  const ink = new THREE.Color(C.part || '#a5afbc');
  const fade = (x, z) => Math.pow(Math.max(0, 1 - Math.hypot(x, z) / R), 1.4);
  const seg = (x0, z0, x1, z1) => {
    pos.push(x0, 0.002, z0, x1, 0.002, z1);
    col.push(ink.r, ink.g, ink.b, GRID.alpha * fade(x0, z0), ink.r, ink.g, ink.b, GRID.alpha * fade(x1, z1));
  };
  const n = Math.round(R / GRID.cell);
  for (let i = -n; i <= n; i++) {
    const t = i * GRID.cell;
    for (let j = -Math.round(R / GRID.seg); j < Math.round(R / GRID.seg); j++) {
      const a = j * GRID.seg, b = a + GRID.seg;
      if (Math.min(fade(a, t), fade(b, t)) <= 0 && Math.hypot(a, t) > R && Math.hypot(b, t) > R) continue;
      seg(a, t, b, t);      // along x
      seg(t, a, t, b);      // along z
    }
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const gridMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
  const grid = new THREE.LineSegments(gg, gridMat);
  grid.renderOrder = -2;

  // ---- the pool and the contact shadow: soft radial textures on the floor
  const radial = (stops) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, a]) => g.addColorStop(o, a));
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  };
  const poolTex = radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.62)'], [0.7, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: colours.ink, transparent: true, opacity: 0, depthWrite: false, fog: false,
    blending: theme === 'light' ? THREE.NormalBlending : THREE.AdditiveBlending });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.0015;
  pool.scale.set(1.4, 0.8, 1);                  // about the car's footprint and a little more, so it is seen under the car, not past it
  pool.renderOrder = -3;

  const shadowTex = radial([[0, 'rgba(0,0,0,0.55)'], [0.55, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']]);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, fog: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  shadow.scale.set(1.22, 0.63, 1);
  shadow.renderOrder = -3;
  fit.add(pool, shadow, grid);

  // ---- state: the overall level (the stage's fade), and the pool's tint and strength, eased toward the mood
  let level = 0, current = null, target = null;
  const tint = new THREE.Color();
  const apply = () => {
    if (current) { tint.copy(current.colour); poolMat.color.copy(tint); }
    poolMat.opacity = level * (current?.strength ?? 0);
    gridMat.opacity = level;
    shadowMat.opacity = level;
    group.visible = level > 0.002;
  };
  const of = (m) => { const d = moods[m] ?? moods.ok; return { colour: colours[d.colour], strength: d.strength }; };
  return {
    group,
    /** The overall level 0..1 (the stage's own fade in and out). */
    set(o) { level = o; apply(); },
    /** The car's health: 'ok' | 'warning' | 'critical'. The first call sets it at once; later ones ease over MOOD_MS. */
    mood(m) {
      const t = of(m);
      if (!current) { current = { colour: t.colour.clone(), strength: t.strength }; target = t; apply(); return; }
      if (target && target.colour === t.colour && target.strength === t.strength) return;
      target = t;
    },
    /** Advance the easing by dt seconds; true while it is still moving (the stage keeps rendering). */
    tick(dt) {
      if (!current || !target) return false;
      const k = 1 - Math.exp(-dt / (MOOD_MS / 1000 / 3));        // ~95 % there after MOOD_MS
      const dS = target.strength - current.strength;
      const moving = Math.abs(dS) > 0.0015 || Math.abs(current.colour.r - target.colour.r) + Math.abs(current.colour.g - target.colour.g) + Math.abs(current.colour.b - target.colour.b) > 0.006;
      if (!moving) { current.colour.copy(target.colour); current.strength = target.strength; apply(); return false; }
      current.colour.lerp(target.colour, k);
      current.strength += dS * k;
      apply();
      return true;
    },
    /** Scale the floor to the paired car: its length in the scene's units. */
    fitTo(length) { fit.scale.setScalar(Math.max(1, length)); },
    dispose() { gg.dispose(); gridMat.dispose(); poolTex.dispose(); poolMat.dispose(); shadowTex.dispose(); shadowMat.dispose(); pool.geometry.dispose(); shadow.geometry.dispose(); },
  };
}

/** The car's length on the ground (the longer of its two horizontal sides), from geometryOf(built).box. */
export const carLength = (geo) => (geo?.box ? Math.max(geo.box.max[0] - geo.box.min[0], geo.box.max[2] - geo.box.min[2]) : 4.5);
