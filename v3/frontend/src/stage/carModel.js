// The persistent stage's car: the same technical-illustration x-ray as components/Car3D.jsx (hidden-line
// transparency, depth fade, fresnel skin, view-dependent silhouette), with every material registered in a
// layer so the camera director can fade the body into an x-ray with one number (spec 01 §3):
//   shell  outline, body / glass / detail lines, lights      lerp(1, 0.14, xray)
//   flow   flow + section lines                               1 - smoothstep(0, 0.6, xray)
//   inner  interior lines                                     lerp(1, 0.08, xray)
//   skins  fresnel skins (uniform k)                          lerp(1, 0.25, xray)
//   hot    zone and tyre lines (not the pulsing ones)         min(1, base * lerp(1, 1.35, xray))
// and one more multiplier on everything: the car's opacity (lights down / up, car-type cross-fade).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cssVar } from '../theme.js';

// ------------------------------------------------------------------ loading: only the car that is paired
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();                     // url -> Promise<THREE.Group>, so re-pairing a previous car is instant

/** The parsed glTF scene for one URL, fetched once per session. */
export function loadScene(url) {
  if (!cache.has(url)) {
    const p = new Promise((resolve, reject) => loader.load(url, (g) => resolve(g.scene), undefined, reject));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return cache.get(url);
}
export const xrayUrl = (type) => `/models/${type}.glb`;

/** Drop a model from the cache and free its GPU resources (the painted car, once the intro is over). */
export function forgetScene(url) {
  const p = cache.get(url);
  cache.delete(url);
  p?.then((root) => root.traverse((o) => {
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

const styles = (c) => ({
  outline: { color: c.ink, vis: [[5, 0.06], [2.2, 1]], hid: [[1.2, 0.16]] },
  tyreOutline: { color: c.ink, vis: [[1.8, 0.92]], hid: [[1, 0.26]] },
  body: { color: c.ink, vis: [[1, 0.5]], hid: [[1, 0.08]] },
  flow: { color: c.ink, vis: [[0.8, 0.12]], hid: [] },
  section: { color: c.ink, vis: [[0.8, 0.16]], hid: [[0.8, 0.04]] },
  glass: { color: c.glass, vis: [[1, 0.6]], hid: [[1, 0.1]] },
  interior: { color: c.interior, vis: [[1.1, 0.72]], hid: [[1, 0.24]] },
  detail: { color: c.part, vis: [[1, 0.62]], hid: [[1, 0.16]] },
  part: { color: c.part, vis: [[1.1, 0.8]], hid: [[1, 0.3]] },
  zone: { color: c.zone, vis: [[1.1, 0.7]], hid: [[1, 0.36]] },
});
const badStyle = (c) => ({ color: c, vis: [[5, 0.25], [1.7, 1]], hid: [[5, 0.2], [1.5, 0.9]] });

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
const LAYER_OF = { body: 'shell', glass: 'shell', detail: 'shell', flow: 'flow', section: 'flow', interior: 'inner', part: 'hot', zone: 'hot' };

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
  return fadeWithDepth(m);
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
const skin = (color, base, rim) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, base: { value: base }, rim: { value: rim }, k: { value: 1 } },
  vertexShader: SKIN_VS, fragmentShader: SKIN_FS, transparent: true, depthWrite: false, clipping: true,
});
const positionsOf = (geo) => (geo.index ? geo.toNonIndexed() : geo).attributes.position.array;

/** View-dependent outline: edges where a face turned towards the camera meets one turned away. */
class Silhouette {
  constructor(meshes, host, style, layer, maxOut = 6000) {
    const parts = meshes.map((m) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', m.geometry.attributes.position.clone());
      if (m.geometry.index) g.setIndex(m.geometry.index.clone());
      return g;
    });
    const g = mergeVertices(parts.length > 1 ? mergeGeometries(parts) : parts[0], 1e-4);
    const P = g.attributes.position.array;
    const I = g.index ? g.index.array : Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
    const nf = I.length / 3;
    this.P = P;
    this.N = new Float32Array(nf * 3);
    this.C = new Float32Array(nf * 3);
    const edges = new Map();
    const ea = [], eb = [], f1 = [], f2 = [];
    const v = (k) => [P[3 * k], P[3 * k + 1], P[3 * k + 2]];
    for (let f = 0; f < nf; f++) {
      const ia = I[3 * f], ib = I[3 * f + 1], ic = I[3 * f + 2];
      const a = v(ia), b = v(ib), c = v(ic);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      this.N.set([uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx], 3 * f);
      this.C.set([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], 3 * f);
      for (const [p, q] of [[ia, ib], [ib, ic], [ic, ia]]) {
        const key = p < q ? p * 4194304 + q : q * 4194304 + p;
        const e = edges.get(key);
        if (e === undefined) { edges.set(key, ea.length); ea.push(p); eb.push(q); f1.push(f); f2.push(-1); }
        else if (f2[e] === -1) f2[e] = f;
      }
    }
    g.dispose();
    parts.forEach((x) => x.dispose());
    Object.assign(this, { ea, eb, f1, f2, nf, facing: new Uint8Array(nf), host, max: maxOut });
    this.geo = new LineSegmentsGeometry().setPositions(new Float32Array(maxOut * 6));
    this.geo.instanceCount = 0;
    this.lines = [];
    for (const [passes, hidden] of [[style.vis, false], [style.hid, true]]) {
      for (const [width, opacity] of passes) {
        const m = lineMat(style.color, width, opacity, hidden);
        layer.push([m, opacity]);
        const l = new LineSegments2(this.geo, m);
        l.renderOrder = hidden ? 2 : 4;
        l.frustumCulled = false;
        this.lines.push(l);
      }
    }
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

/**
 * Build the styled car from a loaded glTF scene and the zone statuses ({ engine: 'warning', … }).
 * Returns { root, layers, pulsing, centers, silhouettes, owned } where owned lists every geometry and
 * material created here (the glTF's own geometry is shared with the cache and never disposed).
 */
export function buildCar(scene, zones, C = palette()) {
  const STYLE = styles(C);
  const root = scene.clone(true);
  const layers = { shell: [], flow: [], inner: [], hot: [], skins: [] };
  const pulsing = [];
  const centers = {};
  const owned = [];
  const box = new THREE.Box3();
  const jobs = [];
  const extra = [];
  const shell = [];
  const tyres = [];
  let engineBox = null;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const zone = zoneOf(o);
    const status = zone ? zones?.[zone] || 'ok' : null;
    const bad = !!status && status !== 'ok';
    const sc = C.status[status] || C.status.ok;
    const group = groupOf(o, zone);
    const style = bad ? badStyle(sc) : STYLE[group];
    const layer = zone ? 'hot' : LAYER_OF[group];

    if (o.isLine) {
      o.visible = false;
      jobs.push([o, positionsOf(o.geometry), style, bad, layer]);
      return;
    }
    if (!o.isMesh) return;
    const mat = (o.material && o.material.name) || '';
    if (zone && (mat === 'Zone' || mat === 'Tyre')) {
      box.setFromObject(o);
      const c = box.getCenter(new THREE.Vector3());
      centers[zone] = mat === 'Tyre' || !centers[zone] ? c : centers[zone].lerp(c, 0.5);
      if (zone === 'engine' && mat === 'Zone') engineBox = engineBox ? engineBox.union(box) : box.clone();
    }
    if (under(o, 'body')) {
      shell.push(o);
      if (mat === 'Glass') {
        o.material = skin(C.glass, 0.012, 0.16);
        o.renderOrder = 1;
        layers.skins.push(o.material);
      } else {
        o.material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
        o.renderOrder = -1;
        const sk = new THREE.Mesh(o.geometry, skin(C.interior, 0.008, 0.13));
        sk.renderOrder = 1;
        layers.skins.push(sk.material);
        extra.push([o, sk]);
      }
      owned.push(o.material);
      return;
    }
    if (mat === 'Zone') {
      o.material = new THREE.MeshBasicMaterial({ color: sc, transparent: true, opacity: 0.08, depthWrite: false, depthTest: false, visible: bad });
      owned.push(o.material);
      if (bad) pulsing.push(o.material);
      jobs.push([o, positionsOf(new THREE.EdgesGeometry(o.geometry, 25)), style, bad, 'hot']);
    } else if (mat === 'Tyre') {
      tyres.push([o, bad ? badStyle(sc) : STYLE.tyreOutline]);
      if (bad) {
        o.material = new THREE.MeshBasicMaterial({ color: sc, transparent: true, opacity: 0.16, depthWrite: false, depthTest: false });
        owned.push(o.material);
        pulsing.push(o.material);
      } else o.visible = false;
    } else if (mat === 'LightFront' || mat === 'LightRear') {
      const col = mat === 'LightFront' ? C.lightFront : C.lightRear;
      o.material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false });
      owned.push(o.material);
      layers.shell.push([o.material, 0.18]);
      jobs.push([o, positionsOf(new THREE.EdgesGeometry(o.geometry, 30)), { color: col, vis: [[3, 0.25], [1, 0.9]], hid: [[1, 0.2]] }, false, 'shell']);
    } else {                                            // mirrors, handles, grille, rails, silencer: outlines only
      o.material = new THREE.MeshBasicMaterial({ visible: false });
      owned.push(o.material);
      jobs.push([o, positionsOf(new THREE.EdgesGeometry(o.geometry, 30)), STYLE.detail, false, 'shell']);
    }
  });
  extra.forEach(([o, sk]) => o.add(sk));
  const silhouettes = [];
  const attach = (meshes, style, layer) => {
    const host = meshes[0];
    const sil = new Silhouette(meshes, host, style, layers[layer]);
    sil.lines.forEach((l) => {
      l.position.copy(host.position); l.quaternion.copy(host.quaternion); l.scale.copy(host.scale);
      host.parent.add(l);
      owned.push(l.material);
    });
    owned.push(sil.geo);
    silhouettes.push(sil);
  };
  if (shell.length) attach(shell, STYLE.outline, 'shell');
  tyres.forEach(([t, style]) => attach([t], style, 'hot'));
  jobs.forEach(([o, pos, style, pulse, layer]) => {
    const geo = new LineSegmentsGeometry().setPositions(pos);
    owned.push(geo);
    for (const [passes, hidden] of [[style.vis, false], [style.hid, true]]) {
      for (const [width, opacity] of passes) {
        const m = lineMat(style.color, width, opacity, hidden);
        owned.push(m);
        const l = new LineSegments2(geo, m);
        l.renderOrder = hidden ? 2 : 3;
        if (o.isMesh) o.add(l);
        else { l.position.copy(o.position); l.quaternion.copy(o.quaternion); l.scale.copy(o.scale); o.parent.add(l); }
        m.userData.base = opacity;
        if (pulse) pulsing.push(m);
        else layers[layer].push([m, opacity]);
      }
    }
  });
  layers.skins.forEach((m) => owned.push(m));
  if (engineBox) centers.engineBox = engineBox;
  return { root, layers, pulsing, centers, silhouettes, owned };
}

const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Fade the layers for an x-ray amount and an overall opacity; pulse the faulty zones. k = pulse phase 0..1. */
export function applyLayers(built, xray, opacity, k) {
  const shellK = lerp(1, 0.14, xray) * opacity;
  const flowK = (1 - smoothstep(0, 0.6, xray)) * opacity;
  const innerK = lerp(1, 0.08, xray) * opacity;
  const hotK = lerp(1, 1.35, xray);
  for (const [m, o] of built.layers.shell) m.opacity = o * shellK;
  for (const [m, o] of built.layers.flow) m.opacity = o * flowK;
  for (const [m, o] of built.layers.inner) m.opacity = o * innerK;
  for (const [m, o] of built.layers.hot) m.opacity = Math.min(1, o * hotK) * opacity;
  for (const m of built.layers.skins) m.uniforms.k.value = lerp(1, 0.25, xray) * opacity;
  for (const m of built.pulsing) {
    if (m.isLineMaterial) m.opacity = m.userData.base * (0.45 + 0.55 * k) * opacity;
    else m.opacity = (0.03 + 0.08 * k + 0.08 * xray) * opacity;       // the faulty engine glows harder in the dive
  }
  built.root.visible = opacity > 0.002;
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
  };
}

/** Clip every material of the built car to these planes (null: none). Used by the launch intro's scan. */
export function clipCar(built, planes) {
  for (const m of built.owned) {
    if (!m.isMaterial) continue;
    m.clippingPlanes = planes;
    m.needsUpdate = true;
  }
}

/** Free everything buildCar created (not the cached glTF geometry). */
export function disposeCar(built) {
  built.root.removeFromParent();
  for (const x of built.owned) x.dispose?.();
}

/** The dotted floor and a soft contact shadow, drawn before the shell so they show through the x-ray. */
export function makeFloor(C = palette()) {
  const group = new THREE.Group();
  const ink = new THREE.Color(C.part || '#a5afbc');
  const pos = [], col = [], R = 4.6, step = 0.16;
  for (let x = -R; x <= R + 1e-6; x += step) for (let z = -R; z <= R + 1e-6; z += step) {
    const r = Math.hypot(x / 1.25, z) / (R / 1.25);
    if (r >= 1) continue;
    pos.push(x, 0.002, z);
    col.push(ink.r, ink.g, ink.b, 0.42 * Math.pow(1 - r, 1.7));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const dotsMat = new THREE.PointsMaterial({ vertexColors: true, transparent: true, size: 0.026, sizeAttenuation: true, depthWrite: false, fog: false });
  const dots = new THREE.Points(g, dotsMat);
  dots.renderOrder = -2;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = grad;
  x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const shadowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  shadow.scale.set(5.6, 2.9, 1);
  shadow.renderOrder = -3;
  group.add(shadow, dots);
  const set = (o) => { dotsMat.opacity = o; shadowMat.opacity = o; group.visible = o > 0.002; };
  const dispose = () => { g.dispose(); dotsMat.dispose(); tex.dispose(); shadowMat.dispose(); shadow.geometry.dispose(); };
  return { group, set, dispose };
}
