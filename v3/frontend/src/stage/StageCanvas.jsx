// The one WebGL canvas of the dashboard (TorqueTwin v4, spec 01). Fixed behind the page panels, created once
// per session, never remounted: tab switches move the camera instead of replacing the canvas. Lazy chunk.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cssVar } from '../theme.js';
import { Director, homeAz, poseFor } from './director.js';
import { abortScene, applyLayers, buildCar, carLength, clipCar, disposeCar, geometryOf, loadScene, makeFloor, palette, setLineScale, styleCar, xrayUrl } from './carModel.js';
import { createIntro } from '../intro/introScene.js';
import { createIgnition } from '../intro/ignition/scene.js';
import { applyMatch, matchFootprint, poseInCar, poseInWorld } from '../intro/ignition/footprint.js';
import { DISSOLVE, HUD, HUD_MIDDLE, HUD_SHORT, SHORT_RATE, assembleAt, fogLevel, holdAt as lockHold, hudH, hudW, lampGlow, lockAtOf,
  lockDrift, orbitAt, scanU, swingAt } from '../intro/ignition/hud.js';
import { clearPreload } from '../intro/ignition/nano/preload.js';
import { BASE_RATE, createClock, targetRate } from '../intro/ignition/nano/clock.js';
import { DEBUG } from '../lib/debugFlags.js';
import { MAX_DPR } from '../lib/engine.js';
import { mark } from '../lib/timing.js';
import { registerRenderer } from '../lib/perfOverlay.js';
import { KILL } from '../lib/killSwitch.js';
import { createFrost } from './frost.js';
import { createFrostRects } from './frostRects.js';
import { DPR as TIER_DPR, quality } from '../lib/qualityApp.js';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// a direct load of a tab without the car downloads nothing early (dashboard.html skips its preload too)
const NO_CAR_START = /[?&]page=(drive|insights|evidence)(&|$)/.test(location.search);
const SHOT_KEY = (s) => `${s.shot}:${s.zone ?? ''}`;
/** The HUD's parts' size (m, the x-ray model's scale): its brackets fit round them (spec 5F §2). */
/**
 * Add-on 2 §9, the performance fallback: an average frame over this (ms) for a whole second of the transform drops the
 * cubes for the rest of the run (the scan line finishes the swap). Dev ?nanoFallbackAt=0.6 forces it at that wave time.
 */
const SLOW_FRAME = 22, CAP_FRAME = 50;
const FALLBACK_AT = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('nanoFallbackAt')) || null : null;
/** The cross-fades into the cockpit (spec 5F §3): Skip 0.25 s, reduced motion 0.3 s. */
const FADE_SKIP = 250, FADE_REDUCED = 300;
/** How much further round the assemble swing takes the camera than the lock-on left it (rad, the turntable's way). */
const SWING_TURN = 0.25;
const ZONE_R = { engine: 0.42, cooling: 0.3, fuel: 0.24, battery: 0.2, tyre: 0.36 };
/**
 * Spec 5M, render on demand: the canvas draws only when something asks. 'fast' (every display frame) while a transition,
 * the intro, a drag or a fade runs; 'slow' (SLOW_MS apart, ~30 fps) while the idle motion turns the car or a faulty part
 * pulses; otherwise nothing until store.wake(), an input, or the layout watch sees the car's slot or a pin's chip move.
 */
const SLOW_MS = 20;                     // a timeout this long lands on the second display frame at 60 Hz: ~30 fps
const WATCH_MS = 250;
/** The camera sweeps that draw at pixel ratio 1 (the full-screen orbits, where the motion hides it). */
const SWEEPS = new Set(['dive', 'pullout']);
/** The pixel ratio the look was drawn at (before 5M the canvas used min(devicePixelRatio, 2)): line widths scale from it. */
const LOOK_DPR = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
// spec 5M §1f: the quality level caps it further (High 1.5, Balanced 1.25, Low 1)
const restDpr = () => Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, MAX_DPR, TIER_DPR[quality.tier] ?? MAX_DPR);
/**
 * Spec 5M step 3c: the cards over the car are frosted by the stage itself (stage/frost.js): a blurred copy of the scene
 * inside their rounded rects, drawn only when the stage draws anyway. Off with ?nofrost and for reduced transparency
 * (solid cards there). While it is on, html.frost-stage gives the cards their light tint (glass.css); it fades in and out
 * over FROST_FADE ms (instant with reduced motion).
 */
const FROST_ON = !KILL.frost && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-transparency: reduce)').matches);
const FROST_FADE = 300;
let frostAnimTimer = 0;
function setFrostClass(on) {
  const html = document.documentElement.classList;
  if (html.contains('frost-stage') === on) return;
  html.add('frost-anim');                              // the tint's transition, only while it fades (glass.css)
  html.toggle('frost-stage', on);
  clearTimeout(frostAnimTimer);
  frostAnimTimer = setTimeout(() => html.remove('frost-anim'), FROST_FADE + 60);
}

/**
 * Spec 5M: after the intro, release the shader programs the dashboard's materials compiled under the intro's renderer
 * state (tone mapping, clipping, no fog): three keeps every variant a material ever used until that material is disposed,
 * so a dashboard after the intro held 27 programs against 6 without it. Each material keeps only the program it draws
 * with now. (WebGLPrograms.releaseProgram, which three runs on dispose, does the same: drop it from the program list at
 * zero users and destroy it.) Returns how many references were dropped.
 */
function pruneStalePrograms(gl, scene) {
  const programs = gl.info.programs;
  let n = 0;
  scene.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      const p = gl.properties.get(m);
      if (!p?.programs || !p.currentProgram) continue;
      for (const [key, prog] of p.programs) {
        if (prog === p.currentProgram) continue;
        p.programs.delete(key);
        n++;
        if (--prog.usedTimes === 0) {
          const i = programs.indexOf(prog);
          if (i >= 0) { programs[i] = programs[programs.length - 1]; programs.pop(); }
          prog.destroy();
        }
      }
    }
  });
  return n;
}

/** The transition to play when a shot changes without a tab switch (pairing, a Health check selection…). */
function inferred(prev, next) {
  const away = (s) => s.shot === 'away';
  if (away(prev) && !away(next)) return next.shot === 'engine-dive' ? { kind: 'lightsUp', dur: 1800, dive: true, sweep: 0.6 * Math.PI } : { kind: 'lightsUp', dur: 900 };
  if (!away(prev) && away(next)) return { kind: 'lightsDown', dur: 700 };
  if (prev.shot === next.shot && prev.zone === next.zone) return { kind: 'reframe', dur: 300 };
  if (['inspect', 'focus'].includes(prev.shot) && ['inspect', 'focus'].includes(next.shot)) return { kind: 'focus', dur: 900 };
  return { kind: 'glide', dur: 1200 };
}

function Scene({ store, type, hint, zonesKey, theme, want }) {
  const { scene, camera, size, gl, invalidate, setDpr } = useThree();
  const intro = useRef(null);          // the launch intro while it plays: { ctl, mode, start, handed }
  const [introOn, setIntroOn] = useState(false);
  const director = useMemo(() => new Director(), []);
  const cars = useRef([]);             // [{ built, geo, type, alpha, target }]: the current car last
  const floor = useRef(null);
  const ctl = useRef({ controls: null, el: null, idle: 0 });
  const shotSeen = useRef({ shot: 'away' });
  const camWorld = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const xrayPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(1, 0, 0), -1e4), []);   // the HUD scan's, on the x-ray car
  const shown = useRef(true);          // 5M: the canvas is visible (hidden while nothing is on it, B15)
  const timer = useRef(0);             // 5M: the next slow frame
  const dprNow = useRef(0);            // 0: the first frame applies the rest ratio (the Canvas starts at its own 1.5)
  const pruneIn = useRef(0);           // 5M: frames until the intro's stale programs are released
  const lastFrame = useRef({ t: 0, expected: 1000 / 60 });   // 5M §1f: frame times for the quality level
  const frost = useRef({ target: 0, mix: 0 });   // 5M 3c: the stage's frost, fading 0..1
  const frostRects = useRef(null);     // 5M 3c: the cards it frosts (stage/frostRects.js)
  // 5M step 4: the frost pass lives as long as the stage and compiles at once, in the background: created on its first
  // frame (after the intro) its three programs stalled the dashboard's first frames
  const frostPass = useMemo(() => (FROST_ON ? createFrost(gl) : null), [gl]);
  useEffect(() => {
    if (!frostPass) return undefined;
    frostPass.prepare().then(() => invalidate(), () => {});
    return () => frostPass.dispose();
  }, [frostPass, invalidate]);
  const clock = useRef(0);

  // fog fades lines with depth (alpha, not tint); the floor follows the theme
  useEffect(() => {
    scene.fog = new THREE.Fog(cssVar('--car-fog') || '#000', 6, 14);
    const f = makeFloor(palette(), theme);
    const here = cars.current[cars.current.length - 1];
    if (here) f.fitTo(carLength(here.geo));            // the theme changed under a car: the new floor is fitted to it at once
    f.mood(store.mood ?? 'ok');
    scene.add(f.group);
    floor.current = f;
    return () => { scene.remove(f.group); f.dispose(); scene.fog = null; };
  }, [scene, theme]);

  /** The faulty parts' pulse 0..1 (dev / e2e: store.debugPulse pins it, so two frames compare). */
  const pulseNow = () => store.debugPulse ?? 0.5 + 0.5 * Math.sin(clock.current * 4);

  const zonesRef = useRef(zonesKey);
  zonesRef.current = zonesKey;

  // B6: start the download as soon as any type is known: the last paired car (dashboard.html already preloads
  // it) before the live link says which car this is. If the link reports another car, that download stops.
  const early = useRef(null);
  useEffect(() => {
    if (type || !hint || NO_CAR_START) return;
    early.current = hint;
    loadScene(xrayUrl(hint), { onStage: mark }).catch(() => {});
  }, [hint, type]);
  useEffect(() => {
    if (type && early.current && early.current !== type) abortScene(xrayUrl(early.current));
    if (type) early.current = null;
  }, [type]);

  // the car: built once per type, only once a page wants it (zones and theme only re-style it, below);
  // a different type cross-fades (out 0.4 s, in 0.6 s)
  useEffect(() => {
    if (!type || !want) return undefined;
    let dead = false;
    loadScene(xrayUrl(type), { onStage: mark }).then((gltf) => {
      if (dead) return;
      const built = buildCar(gltf, JSON.parse(zonesRef.current), palette());
      mark('built');
      scene.add(built.root);
      const list = cars.current;
      const cur = list[list.length - 1];
      const entry = { built, geo: geometryOf(built), type, alpha: 1, target: 1 };
      floor.current?.fitTo(carLength(entry.geo));      // the grid and the pool are sized in car lengths
      store.carGeo = entry.geo;                         // debug / e2e: the paired car's box, forward and side
      if (cur && cur.type === type) {              // the same car again (should not happen): swap in place
        disposeCar(cur.built);
        list[list.length - 1] = entry;
      } else {
        if (cur) { cur.target = 0; entry.alpha = 0; }
        list.push(entry);
      }
      built.ready.then(() => {
        mark('outlines');
        // the launch intro waits for the x-ray car (its readiness, Krish's adaptive timing)
        store.xrayAt = performance.now();
        store.intro?.readiness?.mark('xray', store.xrayAt);
        store.wake();
      });
      store.wake();
    }, (e) => { if (e?.name !== 'AbortError') console.warn('car model failed to load', e); });
    return () => { dead = true; };
  }, [type, want, scene, store]);

  // zone statuses and the theme re-colour the car in place: no rebuild, no hitch
  useEffect(() => {
    const C = palette();
    const zones = JSON.parse(zonesKey);
    cars.current.forEach((c) => styleCar(c.built, zones, C));
    store.wake();
  }, [zonesKey, theme, store]);

  useEffect(() => () => cars.current.forEach((c) => disposeCar(c.built)), []);
  // dev / e2e: the camera and the current x-ray car, to compare the intro's x-ray car with the dashboard's at one camera
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    store.debug = { camera, car: () => cars.current[cars.current.length - 1] ?? null };
    return () => { store.debug = null; };
  }, [store, camera]);

  useFrame((state, dtRaw) => {
    const now = performance.now();
    const dt = Math.min(0.05, dtRaw);
    clock.current += dt;
    const W = size.width, H = size.height;
    const list = cars.current;
    const cur = list[list.length - 1];
    const ctx = { geo: cur?.geo ?? null, W, H };

    // the launch intro plays first, in this same canvas, and owns the camera until it hands over:
    // spec 5A's ignition intro (store.intro.kind === 'ignition'), or spec 02's
    if (store.intro && !store.intro.finished) {
      if (store.intro.kind === 'ignition' ? ignitionFrame(now, W, H, cur, ctx) : introFrame(now, dt, W, H, cur, ctx)) { schedule('fast'); return; }
    }

    // a new shot (tab switch, slot, selection): start its transition from wherever the camera is now
    if (store.dirty && ctx.geo) {
      const spec = { ...store.spec, rect: store.spec.measure?.() ?? null };
      let t = store.pending ?? inferred(shotSeen.current, spec);
      if (reducedMotion() && t.kind !== 'slide') t = { ...t, kind: 'fade', dur: 250 };
      if (!director.state && spec.shot !== 'away') {                 // first car on screen: fade it in
        director.state = { ...poseFor(spec, ctx), opacity: 0 };
        if (t.kind === 'slide' || t.kind === 'lightsDown' || t.kind === 'reframe') t = { kind: 'lightsUp', dur: 500 };   // B6: 0.5 s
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
    if (s && store.debugPose) Object.assign(s, store.debugPose);    // debug / e2e: pin the camera for comparable frames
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
    const pulse = pulseNow();
    let fading = false;
    for (const c of list) {
      const rate = c.target > c.alpha ? dt / 0.6 : dt / 0.4;
      if (c.alpha !== c.target) { c.alpha = c.target > c.alpha ? Math.min(c.target, c.alpha + rate) : Math.max(c.target, c.alpha - rate); fading = true; }
      const op = (s?.opacity ?? 0) * c.alpha;
      if (op > 0.02) mark('visible');
      if (op > 0.99 && !window.__apTiming?.full) { mark('full'); store.log.push({ kind: 'timing', ...window.__apTiming }); }
      if (op > 0.002) c.built.silhouettes.forEach((sil) => sil.update(camWorld));
      if (applyLayers(c.built, s?.xray ?? 0, op, pulse)) fading = true;          // the outlines fading in
    }
    for (let i = list.length - 2; i >= 0; i--) {
      if (list[i].alpha <= 0) { disposeCar(list[i].built); list.splice(i, 1); }
    }
    if (floor.current) {
      floor.current.mood(store.mood ?? 'ok');            // the car's health tints the floor pool (eases over ~600 ms)
      if (floor.current.tick(dt)) fading = true;
      floor.current.set((s ? (1 - 0.75 * s.xray) * s.opacity : 0) * (cur?.alpha ?? 0));
    }

    writePins(store, cur, s, camera, tmp, W, H);
    writeBackdrop(store, director, ctx);

    // 5M: what the next frame needs. Before, a visible car kept the loop at every display frame; now a car standing
    // still draws nothing, the idle motion and the fault pulse draw at ~30 fps, and only real motion at full rate.
    const visible = !!s && s.opacity > 0.001;
    const introOn = !!store.intro && !store.intro.finished;
    if (director.spec?.rect && director.spec.shot !== 'away') {      // the car scrolled out of view: nobody's looking
      const r = director.spec.rect;
      scrolledAway.current = r.y + r.h < 0 || r.y > H;
    }
    // 5M §1f: the turntable's idle spin is High only (Balanced and Low: ambient motion off)
    director.hold = hidden.current || scrolledAway.current || quality.tier !== 'high';
    // 5M: two frames after the intro is done, the dashboard has drawn with its own state: drop the intro's variants
    if (pruneIn.current > 0 && --pruneIn.current === 0) {
      const n = pruneStalePrograms(gl, scene);
      if (import.meta.env.DEV) console.info(`[stage] released ${n} intro program references; ${gl.info.programs.length} programs left`);
    }
    // 5M 3c: the frost (and the cards' light tint) while the car is on screen and no intro owns the canvas
    const frostWant = FROST_ON && quality.tier !== 'low' && visible && !introOn ? 1 : 0;   // Low: solid glass, no frost
    if (FROST_ON) { frost.current.target = frostWant; setFrostClass(frostWant === 1); }
    const frostFading = frost.current.mix !== frost.current.target;
    const fast = introOn || !!director.anim || director.user || fading || frostFading || store.dirty || pruneIn.current > 0;
    const slow = visible && (director.idleMoving || (!!cur?.built.pulsing && quality.tier !== 'low'));   // Low: no pulse
    schedule(fast ? 'fast' : slow ? 'slow' : 'off');
    // 5M §1f: this frame's time for the quality level (the interval it was scheduled for: a display frame, or the slow slot)
    if (!introOn) {
      const lf = lastFrame.current;
      if (lf.t) quality.frame(now, now - lf.t, lf.expected);
      lf.t = now;
      lf.expected = fast ? 1000 / 60 : slow ? 2000 / 60 : Infinity;
    }
    // the full-screen sweeps draw at pixel ratio 1, everything else at the rest ratio (never during the intro: its
    // composer is sized to the canvas)
    const dpr = !introOn && director.anim && SWEEPS.has(director.anim.kind) ? 1 : restDpr();
    if (dpr !== dprNow.current) applyDpr(dpr);
    // B15: a canvas with nothing on it is hidden, so the compositor never shows a stale or cleared frame under the glass
    const show = visible || fast;
    if (show !== shown.current) { shown.current = show; gl.domElement.style.visibility = show ? '' : 'hidden'; }
    if (s) {
      window.__stageState = s;
    }
    attachControls(ctl.current, director, camera);
  });

  /** 5M: ask for the next frame: now ('fast'), in SLOW_MS ('slow'), or not at all ('off': wait for a wake). */
  function schedule(mode) {
    clearTimeout(timer.current);
    if (DEBUG.always) return;                            // ?always: the loop draws every frame anyway (5B bisect)
    if (mode === 'fast') invalidate();
    else if (mode === 'slow') timer.current = setTimeout(() => invalidate(), SLOW_MS);
  }

  /** 5M: a new pixel ratio, with the line widths scaled so the lines keep their weight on screen. */
  function applyDpr(dpr) {
    dprNow.current = dpr;
    setDpr(dpr);
    setLineScale(dpr / LOOK_DPR);
    for (const c of cars.current) if (c.built.zones) styleCar(c.built, c.built.zones, c.built.C);
  }
  useEffect(() => { setLineScale(restDpr() / LOOK_DPR); }, []);

  // 5M §1f: a new quality level: draw (the pixel ratio, the spin and the frost follow it in the frame)
  useEffect(() => quality.subscribe(() => invalidate()), [invalidate]);

  // the store has something new (a shot, a style, the model): draw
  useEffect(() => {
    const wake = () => { shown.current = true; gl.domElement.style.visibility = ''; invalidate(); };
    store.wakers.add(wake);
    return () => store.wakers.delete(wake);
  }, [store, gl, invalidate]);

  // 5M: any input restarts the idle motion (and draws, if the stage was resting); a hidden tab or a blurred window stops
  // it at once (Chrome already stops drawing a hidden tab; this also stops it for a window in the background)
  const hidden = useRef(typeof document !== 'undefined' && (document.hidden || !document.hasFocus()));
  const scrolledAway = useRef(false);
  useEffect(() => {
    const poke = () => {
      const resting = !director.idleMoving || director.motion < 1;
      director.poke(performance.now());
      if (resting) invalidate();
    };
    const look = () => { hidden.current = document.hidden || !document.hasFocus(); if (!hidden.current) poke(); else invalidate(); };
    const opts = { passive: true, capture: true };
    const evs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, poke, opts));
    window.addEventListener('focus', look);
    window.addEventListener('blur', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, poke, opts));
      window.removeEventListener('focus', look);
      window.removeEventListener('blur', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, [director, invalidate]);

  // 5M: while the stage rests, a cheap watch (4 Hz) on what the pins and the garage light follow: the car's slot and the
  // pins' chips. A card above growing moves them without a scroll or a resize; then one frame puts everything back.
  useEffect(() => {
    let last = '';
    const id = setInterval(() => {
      if (document.hidden) return;
      const r = director.spec?.shot !== 'away' ? director.spec?.measure?.() : null;
      let key = r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}` : '-';
      for (const p of store.pins) {
        const c = p.chip?.current?.getBoundingClientRect();
        if (c) key += `|${Math.round(c.left)},${Math.round(c.top)}`;
      }
      if (key !== last) { last = key; invalidate(); }
      frostRects.current?.check();                     // 3c: a card moved by something that isn't a card (a banner above)
    }, WATCH_MS);
    return () => clearInterval(id);
  }, [director, store, invalidate]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // 5M 3c: the cards the frost is drawn under; a frame only when one of them really moved
  useEffect(() => {
    if (!FROST_ON) return undefined;
    const fr = createFrostRects({
      slot: () => (director.spec && director.spec.shot !== 'away' ? director.spec.rect ?? null : null),
      onChange: () => { if (frost.current.mix > 0 || frost.current.target > 0) invalidate(); },
    });
    frostRects.current = fr;
    store.frost = fr;                                   // debug / e2e (window.__stage.frost)
    return () => { fr.dispose(); frostRects.current = null; store.frost = null; setFrostClass(false); };
  }, [director, store, invalidate]);

  useEffect(() => () => ctl.current.controls?.dispose(), []);
  useEffect(() => { intro.current?.ctl?.setSize(size.width, size.height); }, [size.width, size.height]);

  /** One intro frame. Returns true when the intro owns the frame (the normal stage path is skipped). */
  function introFrame(now, dt, W, H, cur, ctx) {
    const S = store.intro;
    const make = (mode) => {
      const ctlr = createIntro({ gl, scene, camera, W, H, type: cur.type, geo: cur.geo, mode, cream: S.cream, emit: S.emit });
      const I = { ctl: ctlr, mode, start: null, ready: false, failed: false, handed: false };
      // compile every intro shader (paint, lamps, bloom, clipping) before the clock starts, so no beat stalls
      I.compiled = ctlr.ready
        .then(() => (gl.compileAsync ? gl.compileAsync(scene, camera) : gl.compile(scene, camera)))
        .then(() => { I.ready = true; }, (e) => { console.warn('intro model failed to load', e); I.failed = true; });
      return I;
    };
    if (S.skip && !S.skipped) { S.skipped = true; finishIntro(now, ctx, cur, true); return false; }
    if (!cur) {                                        // the x-ray car is not here yet: the veil holds the dots
      if (now - S.t0 > 6000) finishIntro(now, ctx, cur, true);
      return true;
    }
    let I = intro.current;
    if (!I) I = intro.current = make(S.mode);
    if (I.start == null) {
      if (I.ready) {
        // spec 02: 6.5 s from the click to a usable cockpit. Loading ate into that: play a little faster, or,
        // past 1.6x, switch to the short version.
        const since = S.clickAt ? (Date.now() - S.clickAt) / 1000 : 0.7 + (now - S.t0) / 1000;
        const speed = Math.max(1, I.ctl.beats.end / Math.max(0.1, 6.4 - since));
        if (I.mode === 'full' && speed > 1.6) {
          releaseIntro(I);
          I = intro.current = make('short');
          S.emit('short');
          return true;
        }
        I.speed = Math.min(speed, 1.6);
        I.start = now;
        setIntroOn(true);
        S.emit('start');
      }
      else if (I.mode === 'full' && (I.failed || now - S.t0 > 2500)) {   // the painted car is late: short version
        releaseIntro(I);
        I = intro.current = make('short');
        S.emit('short');
        return true;
      } else return true;
    }
    const t = S.debugT ?? ((now - I.start) / 1000) * (I.speed ?? 1);   // debugT: a fixed time, to check a beat's frame
    const r = I.ctl.update(t, W, H, dt);
    if (!I.handed && t >= I.ctl.beats.d6) {
      // D6: the director glides from the intro's camera into the Cockpit's turntable
      const spec = { ...store.spec, rect: store.spec.measure?.() ?? null };
      director.state = { ...r.cam, xray: 0, opacity: 1 };
      director.set(spec, { kind: 'glide', dur: 1000 }, ctx, now);
      shotSeen.current = spec;
      store.dirty = false;
      store.pending = null;
      clipCar(cur.built, null);
      I.handed = true;
    }
    if (I.handed) {
      if (t >= I.ctl.beats.end) finishIntro(now, ctx, cur, false);
      return false;                                   // the director drives; the intro only fades its lights
    }
    const c = r.cam;
    const ce = Math.cos(c.el);
    camera.position.set(c.tx + c.dist * ce * Math.sin(c.az), c.ty + c.dist * Math.sin(c.el), c.tz + c.dist * ce * Math.cos(c.az));
    camera.fov = c.fov;
    camera.setViewOffset(W, H, W / 2 - c.sx, H / 2 - c.sy, W, H);
    camera.lookAt(c.tx, c.ty, c.tz);
    camera.updateProjectionMatrix();
    // the x-ray car: hidden, then revealed behind the scan plane (full) or faded in under the headlights (short)
    if ((r.plane != null) !== (I.clipped === true)) { clipCar(cur.built, r.plane ? [r.plane] : null); I.clipped = r.plane != null; }
    camera.getWorldPosition(camWorld);
    if (r.xray > 0) cur.built.silhouettes.forEach((sil) => sil.update(camWorld));
    applyLayers(cur.built, 0, r.xray, 0.5 + 0.5 * Math.sin(clock.current * 4));
    floor.current?.set(0);
    return true;
  }

  /**
   * Spec 5F §1: put the paired car's x-ray model in the coupé's footprint (same ground position, width and heading),
   * clipped away entirely until the scan reaches it. Idempotent per car; undone by unplaceXray.
   */
  function placeXray(I, cur) {
    if (I.xray?.built === cur.built) return;
    const F = I.ctl.frame();
    const m = matchFootprint(F, cur.geo);
    const root = cur.built.root;
    root.position.set(...m.position);
    root.quaternion.set(...m.quat);
    root.scale.setScalar(m.scale);
    root.updateMatrixWorld(true);
    // the dashboard's floor stands under the car where the intro put it (it comes in during the assemble swing)
    if (floor.current) { const g = floor.current.group; g.position.copy(root.position); g.quaternion.copy(root.quaternion); g.scale.copy(root.scale); }
    xrayPlane.normal.set(F.fwd[0], 0, F.fwd[1]);
    xrayPlane.constant = -1e4;                          // keeps fwd . p >= 1e4: nothing, until the scan moves it
    // with a nano plan the x-ray is never clipped (the reveal grid shows it), so it is compiled now as it will be drawn
    // (unclipping it when the flip starts recompiled every one of its materials mid-flip)
    clipCar(cur.built, I.ctl.hasNano() ? null : [xrayPlane]);
    // half its length along the car's axis, in the world (the scan has to start ahead of the longer of the two cars)
    const { min, max } = cur.geo.box;
    const len = Math.abs(cur.geo.fwd[0]) * (max[0] - min[0]) + Math.abs(cur.geo.fwd[1]) * (max[2] - min[2]);
    I.xray = { built: cur.built, geo: cur.geo, match: m, half: (len * m.scale) / 2 };
  }
  function unplaceXray(cur) {
    if (!cur) return;
    const root = cur.built.root;
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.scale.setScalar(1);
    root.updateMatrixWorld(true);
  }
  /**
   * The nano clock (clock.js, Krish's adaptive timing), from the moment the roll-in stops; null before. Its rate eases
   * toward the designed time left / the loading time left (readiness.js); loaded: 1. The wave clock W drives everything
   * time-based; it stops at the designed end (`holdAt`) while loading isn't done: the car holds, the camera drifts, and
   * after 8 s 'waiting' is sent (the page says it's connecting). S.hudT pins it (dev, e2e), at S.nanoRate if set.
   */
  function tickClock(I, S, now) {
    if (S.noHud) return null;
    // look-dev ?state=lock|dissolve|assemble|verdict: the middle of that beat, once the plan says where the lock-on starts
    if (S.hudBeat && S.hudT == null) S.hudT = hudW(HUD_MIDDLE[S.hudBeat], I.lockAt, I.base) / I.base;
    if (S.hudT != null) {
      I.clock ??= createClock({ base: I.base });
      return I.clock.seek(S.hudT, S.nanoRate ?? 1);
    }
    if (!S.hud) return null;
    const holdAt = I.holdAt;
    let left = S.readiness ? S.readiness.left(now) : 0;
    let ready = S.readiness ? S.readiness.ready() : true;
    // dev ?nanoSlow=ms: pretend the loading finishes that long after the roll-in stops (look-dev of the stretch and hold)
    if (S.nanoSlow) {
      const rest = (S.hud.t0 + S.nanoSlow - now) / 1000;
      if (rest > 0) { ready = false; left = Math.max(left, rest); }
    }
    // (the designed time left is on the wave clock; at the run's pace it takes 1 / I.base as long in real seconds)
    if (!I.clock) {
      I.clock = createClock({ base: I.base, r: S.nanoRate ?? targetRate(holdAt / I.base, ready ? 0 : left) });
      I.clockLast = now;
    }
    const c = I.clock;
    const dt = Math.min(0.1, Math.max(0, (now - I.clockLast) / 1000));
    I.clockLast = now;
    c.step(dt, S.nanoRate ?? targetRate((holdAt - c.W) / I.base, ready ? 0 : left), ready ? null : holdAt);
    // the hold: its time, and how far it has eased in (out again once loading is done)
    if (c.holding) S.holdSince ??= now; else S.holdSince = null;
    S.drift = S.holdSince != null ? (now - S.holdSince) / 1000 : S.drift ?? 0;
    S.driftK = (S.driftK ?? 0) + ((c.holding ? 1 : 0) - (S.driftK ?? 0)) * (1 - Math.exp(-dt / (c.holding ? 0.8 : 0.4)));
    if (c.holding && S.drift > 8 && !S.waiting) { S.waiting = true; S.emit?.('waiting'); }
    if (!c.holding && S.waiting) { S.waiting = false; S.emit?.('resumed'); }
    S.clockState = { W: c.W, R: c.R, r: c.r, holding: c.holding, left, ready };
    return c;
  }

  /** The zones the dashboard shows as faulty now ({ zone: true }): their cubes glow brighter. */
  const faultyZones = () => {
    const out = {};
    try { for (const [z, s] of Object.entries(JSON.parse(zonesRef.current || '{}'))) if (s && s !== 'ok') out[z] = true; } catch { /* none */ }
    return out;
  };

  /**
   * One HUD frame (spec 5F): the nano flip (add-on 2), or the scan line without a plan; the lamp glows; then the lock-on
   * on the cube skin (it holds, circuits pulsing under the glass) and the assemble: the cubes dissolve nose -> tail over
   * the fully revealed x-ray. `h`: the HUD's time after the transform (hud.js; null before the clock runs).
   */
  function hudFrame(I, S, cur, clk, W, H, h) {
    const built = cur.built;
    const ht = clk ? clk.W : null;
    if (!I.ready || !I.xray || ht == null) {
      applyLayers(built, 0, 0, 0);                      // the x-ray car waits, hidden
      I.ctl.scan(null);
      I.ctl.setGlows(null);
      I.ctl.nanoAt(null);
      return;
    }
    const A = assembleAt(I.lockAt, I.base, I.T);
    if (I.ctl.hasNano()) {
      // the cubes turn, the paint goes under them, the x-ray shows through their glass as they land (reveal.js); from the
      // assemble on they dissolve and the whole x-ray shows (force). The performance fallback (S.scanFallback) drops the
      // cubes: the paint still goes and the x-ray still shows on the plan's times, and the scan line sweeps the rest of the
      // car from about where the wave was, taking whatever paint is left behind it
      if (!I.nanoOn) { clipCar(built, null); I.ctl.setMaskXray(built.root); I.nanoOn = true; }
      const fb = S.scanFallback;
      I.ctl.scan(fb ? fb.u0 + (1 - fb.u0) * scanU(ht - fb.at) : null, I.xray.half);
      I.ctl.nanoCubes(!fb);
      const hold = fb ? 0 : Math.max(S.driftK ?? 0, h != null ? lockHold(h) : 0);
      I.ctl.nanoDissolve(A, DISSOLVE);
      I.ctl.nanoAt(clk, W, H, S.colors?.tube, faultyZones(), hold, (S.drift ?? 0) + Math.max(0, h ?? 0), ht >= A);
      I.ctl.hidePaint(ht >= A);
      camera.getWorldPosition(camWorld);
      built.silhouettes.forEach((sil) => sil.update(camWorld));
      applyLayers(built, 0, 1, pulseNow());
      // the lamps turn away with their cubes; glows at the x-ray model's lamps take over from that moment (a model
      // without lamp meshes on a side: no glow there, never a guess)
      const glows = (cur.geo.lamps ?? []).map((l) => {
        if (!l) return null;
        const p = applyMatch(I.xray.match, l);
        const at = I.ctl.nanoHideAt(p) ?? 0.3;
        return { pos: p, k: lampGlow(ht, ht >= at, A), size: 0.3 * I.xray.match.scale };
      });
      I.ctl.setGlows(glows, S.colors?.tube);
      return;
    }
    const u = scanU(ht);
    const pos = I.ctl.scan(u, I.xray.half);
    xrayPlane.constant = -pos;                          // the x-ray car is shown where the line has been: fwd . p >= pos
    camera.getWorldPosition(camWorld);
    built.silhouettes.forEach((sil) => sil.update(camWorld));
    applyLayers(built, 0, 1, pulseNow());
    // the lamps hand off to two glows at the x-ray model's lamps once the line has passed them
    const F = I.ctl.frame();
    const glows = (cur.geo.lamps ?? []).map((l) => {
      if (!l) return null;
      const p = applyMatch(I.xray.match, l);
      const along = p[0] * F.fwd[0] + p[2] * F.fwd[1];
      return { pos: p, k: lampGlow(ht, along >= pos, A), size: 0.3 * I.xray.match.scale };
    });
    I.ctl.setGlows(glows, S.colors?.tube);
  }

  /**
   * The cockpit's turntable shot now (the director's state in the car's own frame) at azimuth `az`. The turntable turns
   * on from wherever it starts, so the hand-off keeps the side the intro's orbit showed (the car's left: the front-left
   * tyre, the puncture case) instead of panning back across the nose to the dashboard's usual opening (homeAz).
   */
  function cockpitPose(ctx, az = homeAz(ctx.geo)) {
    const spec = { ...store.spec, rect: store.spec.measure?.() ?? null };
    return { spec, pose: { ...poseFor(spec, ctx, { az }), xray: 0, opacity: 1 } };
  }
  /** The swing's start: the intro's camera now, in the car's own frame (it only changes while the camera is free). */
  function swingStart(I, S, W, H) {
    camera.updateMatrixWorld();
    const aim = camera.position.clone().add(camera.getWorldDirection(tmp).multiplyScalar(6));
    const from = { ...poseInCar(I.xray.match, camera.position.toArray(), aim.toArray()), fov: camera.fov, sx: S.swingSx ?? W / 2, sy: S.swingSy ?? H / 2 };
    // the turntable's way (+az, director SPIN), a little further on than the camera stood
    return { ...from, toAz: from.az + SWING_TURN };
  }

  /**
   * The assemble swing (spec 5F §2): from the camera where the lock-on left it to the cockpit's turntable framing, on the
   * spec's curve, worked out in the x-ray model's own frame (as the director would) and drawn through the footprint
   * match; the look (fog, bloom, exposure) and the dashboard's floor come in on the same curve. At u = 1 the picture is
   * the dashboard's own first frame.
   */
  function swingFrame(I, S, ctx, W, H, u) {
    const m = I.xray.match;
    I.swing ??= swingStart(I, S, W, H);
    const from = I.swing;
    const { pose: to } = cockpitPose(ctx, from.toAz);
    const s = {};
    for (const f of ['az', 'el', 'dist', 'fov', 'tx', 'ty', 'tz', 'sx', 'sy']) s[f] = from[f] + (to[f] - from[f]) * u;
    const w = poseInWorld(m, s);
    camera.position.set(...w.pos);
    camera.fov = s.fov;
    camera.setViewOffset(W, H, W / 2 - s.sx, H / 2 - s.sy, W, H);
    camera.lookAt(...w.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // the dashboard's fog (its near / far for this distance, at the world's scale) and look, and its floor
    I.ctl.setLook(u, Math.max(0.1, s.dist - 2.2) * m.scale, (s.dist + 4.2) * m.scale);
    floor.current?.set(u);
  }

  /** Where the HUD's parts are on screen now (CSS px) and how big: the overlay's brackets follow them (Hud.jsx). */
  function writeAnchors(S, cur, match, W, H) {
    const out = (S.anchors ??= {});
    camera.updateMatrixWorld();
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const v = new THREE.Vector3(), e = new THREE.Vector3();
    for (const [z, c] of Object.entries(cur.geo.zones)) {
      if (!Array.isArray(c)) continue;
      const p = match ? applyMatch(match, c) : c;
      const r = (ZONE_R[z.startsWith('tyre') ? 'tyre' : z] ?? 0.3) * (match?.scale ?? 1);
      v.set(...p);
      e.copy(v).addScaledVector(up, r).project(camera);
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
      out[z] = { x, y, r: Math.hypot((e.x * 0.5 + 0.5) * W - x, (-e.y * 0.5 + 0.5) * H - y), on: v.z < 1 };
    }
  }

  /** The dashboard's floor back at the origin (the intro moved it under the placed x-ray car). */
  function resetFloor() {
    const g = floor.current?.group;
    if (!g) return;
    g.position.set(0, 0, 0);
    g.quaternion.identity();
    g.scale.setScalar(1);
  }

  /**
   * The hand-off (spec 5F §2, at the swing's end): the dashboard takes the camera exactly where the swing left it (the
   * same pose in the car's own frame, the x-ray car back at the origin), the intro's 3-D side goes (composer, coupé,
   * cubes, grids), and the stage draws the dashboard as always from this frame on; the turntable starts. The HUD's clock
   * runs on for the verdict, then 'done'.
   */
  function handIgnition(I, S, cur, ctx, now, W, H) {
    I.swing ??= swingStart(I, S, W, H);                 // (a seek straight past the swing: from where the camera is)
    const { spec, pose } = cockpitPose(ctx, I.swing.toAz);
    S.handPose = { ...pose };                           // (e2e: the hand-off check pins both frames to it)
    director.state = { ...pose };
    director.set(spec, null, ctx, now);
    shotSeen.current = spec;
    store.dirty = false;
    store.pending = null;
    I.handed = true;
    releaseIntro(I);
    clipCar(cur.built, null);
    unplaceXray(cur);
    resetFloor();
    clearPreload();
    setIntroOn(false);
    S.emit?.('handed');
  }

  /** One frame of spec 5A's ignition intro. Returns true while it owns the frame. */
  function ignitionFrame(now, W, H, cur, ctx) {
    const S = store.intro;
    // Skip (spec 5F §3): a 0.25 s cross-fade from the frame on screen to the cockpit (straight away once handed over)
    if (S.skip && !S.skipped && (intro.current?.handed || !intro.current || fadeOut(S, FADE_SKIP))) {
      S.skipped = true; finishIntro(now, ctx, cur, true); return false;
    }
    floor.current?.set(0);
    if (!cur) return true;                             // no car known yet (or none paired): the room alone
    let I = intro.current;
    if (!I) {
      // spec 5D: the intro always shows our coupé; the paired car's geometry only frames the room until it's in
      const ctlr = createIgnition({ gl, scene, camera, geo: cur.geo, type: cur.type });
      // the short version (a second visit in the tab, spec 5F §3): the plan at 2x its designed pace, the lock-on and a
      // quick assemble; else the default pace (Krish's calmer 4 s) and the whole HUD
      I = intro.current = { ctl: ctlr, mode: 'ignition', start: now, ready: false,
        base: S.short ? SHORT_RATE : BASE_RATE, T: S.short ? HUD_SHORT : HUD };
      S.hudPlan = I.T;
      I.compiled = ctlr.ready
        .then(() => {
          // spec 5F: the x-ray car is placed in the coupé's footprint (clipped away) and compiled now, with its clipping
          // planes, so the scan starts without a stall
          const c = cars.current[cars.current.length - 1];
          if (c) { placeXray(I, c); c.built.root.visible = true; }
        })
        .then(() => (gl.compileAsync ? gl.compileAsync(scene, camera) : gl.compile(scene, camera)))
        .then(() => ctlr.compileNano())
        .then(() => ctlr.compileDashboard())
        .then(() => ctlr.compileGlows?.())
        .then(() => {
          // first draws and uploads now, not on the flip's first frame or the swing's (scene.js warm)
          const c = cars.current[cars.current.length - 1];
          const size = gl.getSize(new THREE.Vector2());
          ctlr.warm(size.x, size.y, (on) => {
            if (c) { c.built.root.visible = on; if (on) applyLayers(c.built, 0, 1, 0.5); }
            floor.current?.set(on ? 1 : 0);
          });
        })
        .then(() => frostPass?.prepared)
        .then(() => {
          // 5M step 4: three runs a program's first use (its uniforms and attributes, a wait on the GPU process) on its
          // first draw; for the variants first drawn at the hand-off and the end that was 60-110 ms in the middle of the
          // run. Do it for every program now, behind the veil.
          for (const p of gl.info.programs) { p.getUniforms(); p.getAttributes(); }
        })
        .then(() => { I.ready = true; S.emit?.('ready'); }, (e) => { console.warn('ignition model failed to load', e); I.failed = true; });
      ctlr.setSize(W, H);
      setIntroOn(true);
    }
    // after the hand-off the dashboard draws; the HUD's clock runs on for the verdict, then the intro is done
    if (I.handed) {
      const clk = tickClock(I, S, now);
      S.hudH = clk ? hudH(clk.W, I.lockAt, I.base) : I.T.end;
      writeAnchors(S, cur, null, W, H);
      S.hudTick?.();
      if (S.hudH >= I.T.end) finishIntro(now, ctx, cur, false);
      return false;
    }
    // reduced motion (spec 5F §3): the eyes fade on where the car stands, then a 0.3 s cross-fade to the cockpit; no
    // cubes, no camera travel, no HUD
    if (S.reduced && I.ready && I.ctl.rolled()) {
      S.reducedAt ??= now;
      if (now - S.reducedAt > 300 && fadeOut(S, FADE_REDUCED)) { finishIntro(now, ctx, cur, false); return false; }
    }
    // the HUD starts the moment the roll-in stops; from then on one clock (the nano clock's W) times everything
    if (!S.noHud && !S.reduced && S.hud == null && S.hudT == null && I.ctl.rolled()) { S.hud = { t0: now }; S.emit?.('hud'); }
    const nano = I.ctl.hasNano();
    I.holdAt = I.ctl.nanoHoldAt?.() ?? 1.6;
    I.lockAt = lockAtOf(I.holdAt, nano);                 // the lock-on: after the landings (else after the scan line)
    const clk = I.ready ? tickClock(I, S, now) : null;
    const ht0 = clk ? clk.W : null;
    if (nano && ht0 != null && ht0 < I.lockAt) watchFrames(I, S, now, ht0);
    const h = ht0 == null ? null : hudH(ht0, I.lockAt, I.base);
    S.hudH = h;                                          // the overlay's clock (Hud.jsx)
    S.fog = ht0 == null ? 1 : fogLevel(ht0);            // the fog platform fades away as the flip goes (0 by 1.4 s)
    // the nano flip's orbit: front-on -> three-quarter over 0.10-1.80 s (add-on 2 §8), ease-in-out; through the lock-on
    // a little further round
    S.orbitK = ht0 != null && nano ? orbitAt(ht0) : undefined;
    S.lockDrift = h != null && nano ? lockDrift(h, I.T) : 0;
    if (h != null && h >= I.T.verdict[0] && I.xray) {
      handIgnition(I, S, cur, ctx, now, W, H);
      return false;
    }
    const r = I.ctl.update(now, W, H, S);
    S.swingSx = r.sx; S.swingSy = r.sy;
    const u = h != null && I.xray ? swingAt(h, I.T) : 0;
    if (u > 0) swingFrame(I, S, ctx, W, H, u);
    else {
      camera.position.copy(r.pos);
      camera.fov = r.fov;
      camera.setViewOffset(W, H, W / 2 - r.sx, H / 2 - r.sy, W, H);
      camera.lookAt(r.target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      I.swing = null;
      I.ctl.setLook(0);
      if (I.xray) floor.current?.set(0);
    }
    hudFrame(I, S, cur, clk, W, H, h);
    if (I.xray) writeAnchors(S, cur, I.xray.match, W, H);
    S.hudTick?.();                                       // the HUD overlay, in this same frame (Hud.jsx)
    S.screen = I.ctl.lampsOnScreen(W, H);               // the lamps on screen (e2e frames and the HUD's anchors)
    return true;
  }

  /**
   * The performance fallback's watch (add-on 2 §9): the frame times over the last second of the transform; their average
   * over SLOW_FRAME ms drops the cubes for the rest of the run (look-dev seeks never trigger it).
   */
  function watchFrames(I, S, now, W) {
    if (S.scanFallback) return;
    const fall = () => {
      // the scan picks up about where the wave had got to (nose -> tail), so the rest of the swap still sweeps
      S.scanFallback = { at: W, u0: Math.min(0.9, Math.max(0, (W - 0.05) / 1.1)) };
      S.emit?.('fallback');
      if (import.meta.env.DEV) console.info('[ignition] slow frames: the scan line finishes the swap', JSON.stringify(S.scanFallback));
    };
    if (FALLBACK_AT != null) { if (W >= FALLBACK_AT) fall(); return; }
    if (S.hudT != null) return;
    const f = (I.frames ??= { last: now, list: [] });
    const dt = now - f.last;
    f.last = now;
    if (dt <= 0 || dt > 1000) return;                  // a tab that was hidden is not a slow frame
    // one long frame (the snapshots at the start, a compile, a GC) counts as at most CAP_FRAME: the fallback is for a
    // device that is slow all through a second, not for a single stall
    f.list.push([now, Math.min(dt, CAP_FRAME)]);
    while (f.list.length && now - f.list[0][0] > 1000) f.list.shift();
    const span = f.list.length ? now - f.list[0][0] + f.list[0][1] : 0;
    if (span < 1000) return;
    const avg = f.list.reduce((a, x) => a + x[1], 0) / f.list.length;
    if (avg > SLOW_FRAME) fall();
  }

  /**
   * A cross-fade into the cockpit (spec 5F §3): asks the intro's renderer for a picture of the frame it draws next
   * (IntroRender); returns true once it has one on screen, fading out over `ms` above everything while the cockpit is cut
   * in underneath. Without an intro drawing (nothing to fade from) it's true at once.
   */
  function fadeOut(S, ms) {
    const I = intro.current;
    if (!I || I.disposed || I.start == null) return true;
    if (S.faded) return true;
    S.fadeWanted = ms;
    return false;
  }

  /** An intro out of the scene now; its materials are freed once gl.compileAsync is done with them (disposing them
   *  mid-compile throws inside three: "reading 'isReady'"). I.compiled also settles if the model fails to load. */
  function releaseIntro(I) {
    I.disposed = true;
    I.ctl.detach();
    // freed when the page is idle (a frame of its own at the hand-off otherwise), within a second at the latest
    const free = () => I.ctl.dispose();
    I.compiled.finally(() => (window.requestIdleCallback ? requestIdleCallback(free, { timeout: 1000 }) : setTimeout(free, 0)));
  }

  function finishIntro(now, ctx, cur, skipped) {
    const S = store.intro;
    const I = intro.current;
    if (I && !I.disposed) releaseIntro(I);
    if (cur) { clipCar(cur.built, null); unplaceXray(cur); }
    resetFloor();
    clearPreload();                                     // the plan and an unused atlas go with the intro
    intro.current = null;
    setIntroOn(false);
    if ((!I || !I.handed) && ctx.geo) {               // skipped (or never started): cut straight to the Cockpit
      const spec = { ...store.spec, rect: store.spec.measure?.() ?? null };
      director.state = null;
      director.set(spec, null, ctx, now);
      shotSeen.current = spec;
      store.dirty = false;
      store.pending = null;
    }
    S.finished = true;
    pruneIn.current = 3;                                // 5M: see pruneStalePrograms
    invalidate();
    S.emit(skipped ? 'skipped' : 'done');
  }

  if (introOn) return <IntroRender intro={intro} store={store} />;
  return frostPass ? <FrostRender pass={frostPass} frost={frost} rects={frostRects} theme={theme} /> : null;
}

/**
 * 5M 3c: outside the intro, the stage's own render (a priority above 0 replaces r3f's): the scene, then the frost inside
 * the cards' rects (stage/frost.js). The fade advances here, a frame at a time (the frame loop keeps drawing while it runs).
 */
function FrostRender({ pass, frost, rects, theme }) {
  useFrame((state, dt) => {
    state.gl.render(state.scene, state.camera);
    const f = frost.current;
    if (f.mix !== f.target) {
      const step = reducedMotion() ? 1 : Math.min(0.05, dt) / (FROST_FADE / 1000);
      f.mix = f.target > f.mix ? Math.min(f.target, f.mix + step) : Math.max(f.target, f.mix - step);
    }
    const fr = rects.current;
    if (!fr || f.mix <= 0) return;
    if (fr.dirty) fr.measure();                        // a scroll: measured in this frame, so the frost stays under the card
    if (fr.n) pass.render(fr.list, fr.n, f.mix * f.mix * (3 - 2 * f.mix), state.size.width, state.size.height, theme === 'light' ? 'light' : 'dark');
  }, 1);
  return null;
}

/** While the intro plays, it renders through its own composer (bloom). A priority above 0 replaces r3f's render. */
function IntroRender({ intro, store }) {
  useFrame((state, dt) => {
    const I = intro.current;
    if (I && !I.disposed && I.start != null) {
      I.ctl.render(dt);
      // a cross-fade asked for (fadeOut): the frame just drawn, as a picture over everything, fading out
      const S = store.intro;
      if (S?.fadeWanted && !S.faded) { fadePicture(state.gl.domElement, S.fadeWanted); S.faded = true; }
    } else state.gl.render(state.scene, state.camera);
  }, 1);
  return null;
}

/**
 * The cross-fade's picture: the canvas as it is right now (read in the same task it was drawn in), on the intro room's
 * black, fixed over the whole page, fading to nothing over `ms`, then gone.
 */
function fadePicture(canvas, ms) {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const x = c.getContext('2d');
  x.fillStyle = '#020203';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(canvas, 0, 0);
  c.setAttribute('aria-hidden', 'true');
  c.className = 'ign-fade';
  Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '9600', pointerEvents: 'none',
    transition: `opacity ${ms}ms ease`, opacity: '1' });
  document.body.appendChild(c);
  requestAnimationFrame(() => requestAnimationFrame(() => { c.style.opacity = '0'; }));
  setTimeout(() => c.remove(), ms + 120);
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
  // the strip light, its cone and the pool under the car hang from the top of the page as one piece: they scroll away
  // with it (--page-scroll), so the lamp only shows at the top. The pool's place is measured from the unscrolled page.
  const scrolled = Math.round(document.querySelector('.main')?.scrollTop ?? 0);
  const y = Math.round(spec.rect.y + spec.rect.h * 0.62 + scrolled);
  if (scrolled !== store.pageScroll) { store.pageScroll = scrolled; el.style.setProperty('--page-scroll', scrolled); }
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

export default function StageCanvas({ store, type, hint, zonesKey, theme }) {
  const [want, setWant] = useState(false);
  // the model is fetched only once a page with the car asks for it (?page=evidence fetches nothing)
  useEffect(() => {
    const check = () => { if (store.spec.shot !== 'away') setWant(true); };
    check();
    store.wakers.add(check);
    return () => store.wakers.delete(check);
  }, [store]);
  return (
    <Canvas className="car-stage" frameloop={DEBUG.always ? 'always' : 'demand'} dpr={[1, MAX_DPR]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: 30, near: 0.05, far: 100, position: [10, 3, 10] }}
      onCreated={({ gl, scene }) => {
        gl.setClearColor(0x000000, 0);
        store.renderer = gl;                         // debug / e2e: renderer.info.memory
        store.scene = scene;                         // debug / e2e: what is drawn
        registerRenderer(gl);                        // spec 5M: the ?perf=1 overlay's WebGL numbers
        gl.domElement.setAttribute('role', 'img');
        gl.domElement.setAttribute('aria-label', 'The paired car, drawn as a see-through technical illustration');
      }}
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
      <Scene store={store} type={type} hint={hint} zonesKey={zonesKey} theme={theme} want={want} />
    </Canvas>
  );
}
