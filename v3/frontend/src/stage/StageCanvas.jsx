// The one WebGL canvas of the dashboard (TorqueTwin v4, spec 01). Fixed behind the page panels, created once
// per session, never remounted: tab switches move the camera instead of replacing the canvas. Lazy chunk.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cssVar } from '../theme.js';
import { Director, poseFor } from './director.js';
import { applyLayers, buildCar, disposeCar, geometryOf, loadScene, makeFloor, palette, xrayUrl } from './carModel.js';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SHOT_KEY = (s) => `${s.shot}:${s.zone ?? ''}`;

/** The transition to play when a shot changes without a tab switch (pairing, a Health check selection…). */
function inferred(prev, next) {
  const away = (s) => s.shot === 'away';
  if (away(prev) && !away(next)) return next.shot === 'engine-dive' ? { kind: 'lightsUp', dur: 1800, dive: true, sweep: 0.6 * Math.PI } : { kind: 'lightsUp', dur: 900 };
  if (!away(prev) && away(next)) return { kind: 'lightsDown', dur: 700 };
  if (prev.shot === next.shot && prev.zone === next.zone) return { kind: 'reframe', dur: 300 };
  if (['inspect', 'focus'].includes(prev.shot) && ['inspect', 'focus'].includes(next.shot)) return { kind: 'focus', dur: 900 };
  return { kind: 'glide', dur: 1200 };
}

function Scene({ store, type, zonesKey, theme, want, setLoop }) {
  const { scene, camera, size } = useThree();
  const director = useMemo(() => new Director(), []);
  const cars = useRef([]);             // [{ built, geo, type, alpha, target }]: the current car last
  const floor = useRef(null);
  const ctl = useRef({ controls: null, el: null, idle: 0 });
  const shotSeen = useRef({ shot: 'away' });
  const camWorld = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const loopOn = useRef(true);
  const clock = useRef(0);

  // fog fades lines with depth (alpha, not tint); the floor follows the theme
  useEffect(() => {
    scene.fog = new THREE.Fog(cssVar('--car-fog') || '#000', 6, 14);
    const f = makeFloor(palette());
    scene.add(f.group);
    floor.current = f;
    return () => { scene.remove(f.group); f.dispose(); scene.fog = null; };
  }, [scene, theme]);

  // the car: only the paired type, only once a page wants it; zone or theme changes rebuild it in place,
  // a different type cross-fades (out 0.4 s, in 0.6 s)
  useEffect(() => {
    if (!type || !want) return undefined;
    let dead = false;
    loadScene(xrayUrl(type)).then((gltf) => {
      if (dead) return;
      const built = buildCar(gltf, JSON.parse(zonesKey), palette());
      scene.add(built.root);
      const list = cars.current;
      const cur = list[list.length - 1];
      const entry = { built, geo: geometryOf(built), type, alpha: 1, target: 1 };
      if (cur && cur.type === type) {              // same car, new styling: swap in place
        disposeCar(cur.built);
        list[list.length - 1] = entry;
      } else {
        if (cur) { cur.target = 0; entry.alpha = 0; }
        list.push(entry);
      }
      store.wake();
    }, (e) => console.warn('car model failed to load', e));
    return () => { dead = true; };
  }, [type, zonesKey, theme, want, scene, store]);

  useEffect(() => () => cars.current.forEach((c) => disposeCar(c.built)), []);

  useFrame((state, dtRaw) => {
    const now = performance.now();
    const dt = Math.min(0.05, dtRaw);
    clock.current += dt;
    const W = size.width, H = size.height;
    const list = cars.current;
    const cur = list[list.length - 1];
    const ctx = { geo: cur?.geo ?? null, W, H };

    // a new shot (tab switch, slot, selection): start its transition from wherever the camera is now
    if (store.dirty && ctx.geo) {
      const spec = { ...store.spec, rect: store.spec.measure?.() ?? null };
      let t = store.pending ?? inferred(shotSeen.current, spec);
      if (reducedMotion() && t.kind !== 'slide') t = { ...t, kind: 'fade', dur: 250 };
      if (!director.state && spec.shot !== 'away') {                 // first car on screen: fade it in
        director.state = { ...poseFor(spec, ctx), opacity: 0 };
        if (t.kind === 'slide' || t.kind === 'lightsDown' || t.kind === 'reframe') t = { kind: 'lightsUp', dur: 900 };
      }
      if (SHOT_KEY(spec) !== SHOT_KEY(shotSeen.current) || store.pending) {
        director.set(spec, t, ctx, now);
        store.seq = (store.seq ?? 0) + 1;
        store.log.push({ seq: store.seq, at: Math.round(now), kind: t.named ?? t.kind, dur: t.dur, from: t.from, to: t.to, shot: spec.shot });
        if (store.log.length > 60) store.log.shift();
        document.documentElement.dataset.stage = t.named ?? t.kind;
      } else director.spec = spec;
      shotSeen.current = spec;
      store.pending = null;
      store.dirty = false;
    } else if (store.dirty && !ctx.geo) {
      // no car yet: keep the shot pending (it is applied, fading in, the frame the model is ready);
      // a tab transition chosen meanwhile no longer applies
      store.pending = null;
      if (store.spec.shot === 'away') { shotSeen.current = { ...store.spec }; store.dirty = false; }   // nothing to wait for
    }
    if (director.spec?.measure && director.spec.shot !== 'away') {
      const r = director.spec.measure();
      if (r && r.w > 0) director.spec.rect = r;
    }

    // Health check: drag to rotate, on the slot element only
    syncControls(ctl.current, director, camera, now, ctx);

    const s = director.update(now, dt, ctx);
    if (s) {
      const ce = Math.cos(s.el);
      camera.position.set(s.tx + s.dist * ce * Math.sin(s.az), s.ty + s.dist * Math.sin(s.el), s.tz + s.dist * ce * Math.cos(s.az));
      camera.fov = s.fov;
      camera.setViewOffset(W, H, W / 2 - s.sx, H / 2 - s.sy, W, H);
      camera.lookAt(s.tx, s.ty, s.tz);
      camera.updateProjectionMatrix();
      if (scene.fog) { scene.fog.near = Math.max(0.1, s.dist - 2.2); scene.fog.far = s.dist + 4.2; }
    }

    // cars: cross-fade, silhouettes, layers
    camera.getWorldPosition(camWorld);
    const pulse = 0.5 + 0.5 * Math.sin(clock.current * 4);
    let fading = false;
    for (const c of list) {
      const rate = c.target > c.alpha ? dt / 0.6 : dt / 0.4;
      if (c.alpha !== c.target) { c.alpha = c.target > c.alpha ? Math.min(c.target, c.alpha + rate) : Math.max(c.target, c.alpha - rate); fading = true; }
      const op = (s?.opacity ?? 0) * c.alpha;
      if (op > 0.002) c.built.silhouettes.forEach((sil) => sil.update(camWorld));
      applyLayers(c.built, s?.xray ?? 0, op, pulse);
    }
    for (let i = list.length - 2; i >= 0; i--) {
      if (list[i].alpha <= 0) { disposeCar(list[i].built); list.splice(i, 1); }
    }
    if (floor.current) floor.current.set((s ? (1 - 0.75 * s.xray) * s.opacity : 0) * (cur?.alpha ?? 0));

    writePins(store, cur, s, camera, tmp, W, H);
    writeBackdrop(store, director, ctx);

    // nothing moving and nothing visible: stop rendering until the next shot (spec 01 §7)
    const busy = director.active || fading || store.dirty;
    if (busy !== loopOn.current) { loopOn.current = busy; setLoop(busy); }
    if (s) {
      window.__stageState = s;
    }
    attachControls(ctl.current, director, camera);
  });

  // the frame loop restarts whenever the store has something new
  useEffect(() => {
    const wake = () => { if (!loopOn.current) { loopOn.current = true; setLoop(true); } };
    store.wakers.add(wake);
    return () => store.wakers.delete(wake);
  }, [store, setLoop]);

  useEffect(() => () => ctl.current.controls?.dispose(), []);
  return null;
}

/** The garage light follows where the car is going to stand (the CSS eases it there), and dims without it. */
function writeBackdrop(store, director, ctx) {
  const el = store.backdrop;
  const spec = director.spec;
  const on = !!(ctx.geo && spec && spec.shot !== 'away');
  const root = document.documentElement;
  if ((root.dataset.car === 'on') !== on) root.dataset.car = on ? 'on' : 'off';
  if (!el || !on || !spec.rect) return;
  const x = Math.round(spec.rect.x + spec.rect.w * (spec.anchor ?? 0.5));
  const y = Math.round(spec.rect.y + spec.rect.h * 0.62);
  if (x !== store.carX || y !== store.carY) {
    store.carX = x; store.carY = y;
    el.style.setProperty('--car-x', `${x}px`);
    el.style.setProperty('--car-y', `${y}px`);
  }
}

/** Move each registered pin to its zone's projected centre and draw its leader from the chip. */
function writePins(store, cur, s, camera, v, W, H) {
  if (!store.pins.size) return;
  const show = cur && s ? Math.max(0, Math.min(1, (s.opacity - 0.5) * 2)) * cur.alpha : 0;
  for (const p of store.pins) {
    if (!p.pin || !p.path) continue;
    const c = cur?.geo.zones[p.zone];
    const chip = p.chip?.current?.getBoundingClientRect();
    if (!c || !chip || show <= 0.01) { p.pin.style.opacity = '0'; p.path.style.opacity = '0'; continue; }
    v.set(c[0], c[1], c[2]);
    if (p.at) {                                   // a point near the zone: [forward, up, side] in metres
      const { fwd, side } = cur.geo;
      v.x += fwd[0] * p.at[0] + side[0] * p.at[2];
      v.y += p.at[1];
      v.z += fwd[1] * p.at[0] + side[1] * p.at[2];
    }
    v.project(camera);
    const x = (v.x * 0.5 + 0.5) * W;
    const y = (-v.y * 0.5 + 0.5) * H;
    const vis = v.z < 1 ? show : 0;
    p.pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    p.pin.style.opacity = String(vis);
    const ax = chip.left + chip.width / 2;
    const ay = y > chip.bottom ? chip.bottom : chip.top;
    p.path.setAttribute('d', `M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${ax.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`);
    p.path.style.opacity = String(0.4 * vis);
  }
}

/** OrbitControls on the Health check slot: created when a shot asks for drag, dropped when it doesn't. */
function attachControls(c, director, camera) {
  const spec = director.spec;
  const el = spec?.drag ? spec.slot?.() : null;
  if (el === c.el) return;
  c.controls?.dispose();
  c.controls = null;
  c.el = el;
  if (!el) return;
  const oc = new OrbitControls(camera, el);
  Object.assign(oc, { enablePan: false, enableDamping: true, minDistance: 4.5, maxDistance: 16, maxPolarAngle: 1.48, rotateSpeed: 0.7 });
  oc.addEventListener('start', () => {
    const s = director.state;
    if (!s) return;
    oc.target.set(s.tx, s.ty, s.tz);
    oc.maxDistance = Math.max(16, s.dist * 1.3);
    director.anim = null;
    director.user = true;
  });
  oc.addEventListener('end', () => { c.idle = performance.now(); });
  c.controls = oc;
  el.style.cursor = 'grab';
  el.style.touchAction = 'none';
}

function syncControls(c, director, camera, now, ctx) {
  const oc = c.controls;
  if (!oc || !director.user || !director.state) return;
  oc.update();
  const s = director.state;
  const off = camera.position.clone().sub(oc.target);
  s.dist = off.length();
  s.el = Math.asin(Math.max(-1, Math.min(1, off.y / s.dist)));
  s.az = Math.atan2(off.x, off.z);
  // three seconds after letting go of the car with nothing selected, it eases back into its turntable
  if (c.idle && now - c.idle > 3000 && director.spec.shot === 'inspect') {
    c.idle = 0;
    director.user = false;
    director.set(director.spec, { kind: 'focus', dur: 900 }, ctx, now);
  }
}

export default function StageCanvas({ store, type, zonesKey, theme }) {
  const [loop, setLoopState] = useState('always');
  const [want, setWant] = useState(false);
  const setLoop = (on) => setLoopState(on ? 'always' : 'demand');
  // the model is fetched only once a page with the car asks for it (?page=evidence fetches nothing)
  useEffect(() => {
    const check = () => { if (store.spec.shot !== 'away') setWant(true); };
    check();
    store.wakers.add(check);
    return () => store.wakers.delete(check);
  }, [store]);
  return (
    <Canvas className="car-stage" frameloop={loop} dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: 30, near: 0.05, far: 100, position: [10, 3, 10] }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.setAttribute('role', 'img');
        gl.domElement.setAttribute('aria-label', 'The paired car, drawn as a see-through technical illustration');
      }}
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
      <Scene store={store} type={type} zonesKey={zonesKey} theme={theme} want={want} setLoop={setLoop} />
    </Canvas>
  );
}
