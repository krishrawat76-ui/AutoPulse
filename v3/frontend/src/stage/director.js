// The camera director for the persistent car stage (TorqueTwin v4, spec 01 §4 and §9). Pure maths, no
// three.js: the stage feeds it the car's geometry and the page's slot, and reads back one camera state
//   { az, el, dist, fov, tx, ty, tz, xray, opacity, sx, sy }
// in spherical terms around a target, plus the screen point (sx, sy) where the target is drawn (the
// view offset that puts the car inside a page region of one full-screen canvas).
//
// Shots:    turntable (Cockpit) · inspect / focus (Health check) · engine-dive (Signature lab) · away
// Kinds:    dive · pullout · glide · lightsDown · lightsUp · slide · focus · reframe · fade (reduced motion)

export const RAIL = ['overview', 'check', 'drive', 'signatures', 'insights', 'evidence'];
export const CAR_TABS = new Set(['overview', 'check', 'signatures']);
export const SHOT_OF = { overview: 'turntable', check: 'inspect', signatures: 'engine-dive' };

const PI = Math.PI;
const TAU = 2 * PI;
export const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const band = (u, a, b) => clamp01((u - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeInCubic = (t) => t * t * t;
export const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const E = easeInOutCubic;

export const SPIN = 0.08;               // rad/s, Cockpit turntable (5M: slower than v4's 0.11)
/** Spec 5M: the idle motion (turntable, inspect spin, the dive's sway) eases to a stop after this long without input
 *  (ms), and starts again on any input; while it's stopped the stage draws nothing. */
export const IDLE_STOP = 30000;
const MOTION_TAU = 0.8;                 // s: how quickly the idle motion eases out (and back in)
export const REF = { H: 900 };          // design reference viewport height
// Fit: the car's bounding sphere spans this share of the slot (width, height), whichever is tighter.
export const FIT = { kw: 0.8, kh: 1.28 };

/**
 * Panel entry timing per transition (seconds): base delay and stagger (v4 bug B8: the incoming panels start
 * while the camera still moves, so the screen is never left with only the car for long).
 */
function panels(kind) {
  switch (kind) {
    case 'dive': return { base: 0.6, step: 0.05 };
    case 'pullout': return { base: 0.35, step: 0.05 };
    case 'glide': return { base: 0.15, step: 0.05 };
    case 'lightsDown': return { base: 0.1, step: 0.05 };
    case 'lightsUp': return { base: 0.25, step: 0.05 };
    case 'slide': return { base: 0.05, step: 0.04 };
    default: return { base: 0, step: 0 };
  }
}
/** The outgoing panels start their 0.18 s fade 50 ms before the new ones start: a short cross-fade, never a gap. */
export const LEAVE_FADE = 0.18;
const leaveDelay = (base) => Math.max(0, +(base - 0.05).toFixed(3));

/**
 * The transition between two tabs (spec 01 §9.3). `car` is false while no vehicle is paired (the car
 * tabs then show "No vehicle paired" and behave like tabs without the car).
 * -> { kind, dur (ms), sweep (rad, min orbit), dive (lights up straight into the bay), dir (slide: +1 down,
 *     -1 up), panelBase, panelStep, panelLeave (s before the old panels start fading), from, to } or null for the
 *     same tab.
 */
export function transitionFor(from, to, { car = true, reduced = false } = {}) {
  if (from === to) return null;
  const a = car && CAR_TABS.has(from);
  const b = car && CAR_TABS.has(to);
  let t;
  if (a && b) {
    if (to === 'signatures') t = from === 'overview' ? { kind: 'dive', dur: 2300, sweep: 1.65 * PI } : { kind: 'dive', dur: 2000, sweep: 1.3 * PI };
    else if (from === 'signatures') t = to === 'overview' ? { kind: 'pullout', dur: 1900, sweep: 1.1 * PI } : { kind: 'pullout', dur: 1700, sweep: 1.0 * PI };
    else t = { kind: 'glide', dur: 1200 };
  } else if (a) t = { kind: 'lightsDown', dur: 700 };
  else if (b) t = to === 'signatures' ? { kind: 'lightsUp', dur: 1800, dive: true, sweep: 0.6 * PI } : { kind: 'lightsUp', dur: 900 };
  else t = { kind: 'slide', dur: 550, dir: RAIL.indexOf(to) > RAIL.indexOf(from) ? 1 : -1 };
  const p = panels(t.kind);
  t = { ...t, from, to, panelBase: p.base, panelStep: p.step, panelLeave: leaveDelay(p.base) };
  // reduced motion: every type becomes a 0.25 s cross-fade, no camera move (slide keeps the car paused)
  if (reduced) t = { ...t, kind: t.kind === 'slide' ? 'slide' : 'fade', named: t.kind, dur: 250, panelBase: 0, panelStep: 0, panelLeave: 0 };
  return t;
}

const angle = (v) => Math.atan2(v[0], v[1]);          // [x, z] -> azimuth (camera at sin az, cos az)
const combo = (geo, f, s) => [f * geo.fwd[0] + s * geo.side[0], f * geo.fwd[1] + s * geo.side[1]];
/** Wrap to (-PI, PI]. */
export const wrap = (a) => a - TAU * Math.floor((a + PI) / TAU);

/** Camera distance that makes the car's bounding sphere fill the slot (scaled to the viewport height). */
export function fitDist(rect, H, fov, radius, fit = FIT) {
  const px = Math.max(40, Math.min(rect.w * fit.kw, rect.h * fit.kh));   // sphere diameter on screen
  return (H * radius) / (px * Math.tan((fov * PI) / 360));
}

/** The front-3/4 azimuth the turntable opens on. */
export const homeAz = (geo) => angle(combo(geo, 0.85, 0.55)) - 0.35;
export const diveAz = (geo) => angle(combo(geo, 0.62, 0.78));

/**
 * The resting camera state of a shot inside a slot. `cur` (the current state) supplies the azimuth for
 * shots that keep it. spec = { shot, zone, rect, anchor }, ctx = { geo, W, H }.
 */
export function poseFor(spec, ctx, cur) {
  const { geo, W, H } = ctx;
  const rect = spec.rect ?? { x: 0, y: 0, w: W, h: H };
  const anchor = spec.anchor ?? 0.5;
  const sx = rect.x + rect.w * anchor;
  const sy = rect.y + rect.h / 2;
  const base = fitDist(rect, H, 30, geo.radius);
  const cy = geo.centerY ?? 0.7;
  const az = cur?.az ?? homeAz(geo);
  switch (spec.shot) {
    case 'engine-dive': {
      const e = geo.engine;
      // spec: 3.3 at a 10.8 turntable; a little further back so the bay stays inside the slot
      return { az: diveAz(geo), el: 0.6, dist: base * 0.42, fov: 34, tx: e[0], ty: e[1] + 0.05, tz: e[2], xray: 1, opacity: 1, sx, sy };
    }
    case 'focus': {
      const z = geo.zones?.[spec.zone];
      if (!z) return poseFor({ ...spec, shot: 'inspect' }, ctx, cur);
      return { az: Math.atan2(z[0], z[2]) + 0.35, el: 0.3, dist: Math.max(base * 0.75, fitDist(rect, H, 30, geo.radius, { kw: 0.98, kh: 1.5 })), fov: 30, tx: 0, ty: cy, tz: 0, xray: 0.35, opacity: 1, sx, sy };
    }
    case 'away':
      return { az, el: 0.55, dist: (cur?.dist ?? base) + 4, fov: 30, tx: 0, ty: cy, tz: 0, xray: 0, opacity: 0, sx: cur?.sx ?? sx, sy: cur?.sy ?? sy };
    case 'inspect':
    case 'turntable':
    default:
      return { az, el: 0.24, dist: base, fov: 30, tx: 0, ty: cy, tz: 0, xray: 0, opacity: 1, sx, sy };
  }
}

const FIELDS = ['az', 'el', 'dist', 'fov', 'tx', 'ty', 'tz', 'xray', 'opacity', 'sx', 'sy'];

/** Shortest signed turn from a to b. */
const shortest = (a, b) => wrap(b - a);
/** The forward orbit from a to b of at least `min` radians. */
export function sweepTo(a, b, min) {
  let d = wrap(b - a);
  while (d < min) d += TAU;
  return d;
}

/**
 * The camera state u (0..1) of the way through a transition from snapshot `a` to target `b` (spec 01 §4).
 * `d` is the azimuth change chosen when the transition started.
 */
export function tween(kind, a, b, u, d) {
  const s = {};
  switch (kind) {
    case 'dive': {
      s.az = a.az + d * E(band(u, 0, 0.82));
      s.el = lerp(a.el, b.el, E(band(u, 0.1, 1))) + 0.22 * Math.sin(PI * band(u, 0, 0.7));
      s.dist = lerp(a.dist, b.dist, E(band(u, 0.38, 1))) + 1.6 * Math.sin(PI * band(u, 0, 0.5));
      const k = E(band(u, 0.38, 1));
      s.tx = lerp(a.tx, b.tx, k); s.ty = lerp(a.ty, b.ty, k); s.tz = lerp(a.tz, b.tz, k);
      s.fov = lerp(a.fov, b.fov, k) + 10 * Math.sin(PI * band(u, 0.55, 1));
      s.xray = lerp(a.xray, b.xray, E(band(u, 0.25, 0.85)));
      s.opacity = lerp(a.opacity, b.opacity, E(band(u, 0, 0.4)));
      break;
    }
    case 'pullout': {
      const o = E(band(u, 0.1, 1));
      const p = E(band(u, 0, 0.6));
      s.az = a.az + d * o;
      s.el = lerp(a.el, b.el, o) + 0.18 * Math.sin(PI * band(u, 0, 0.8));
      s.dist = lerp(a.dist, b.dist, p) + 1.2 * Math.sin(PI * band(u, 0.3, 1));
      s.tx = lerp(a.tx, b.tx, p); s.ty = lerp(a.ty, b.ty, p); s.tz = lerp(a.tz, b.tz, p);
      s.fov = lerp(a.fov, b.fov, p);
      s.xray = lerp(a.xray, b.xray, E(band(u, 0, 0.7)));
      s.opacity = lerp(a.opacity, b.opacity, E(band(u, 0, 0.4)));
      break;
    }
    case 'lightsDown': {
      // the camera rises and drifts back while every layer fades; the target returns to the car centre
      const k = easeInCubic(u);
      s.az = a.az;
      s.el = a.el + 0.25 * k; s.dist = a.dist + 3 * k; s.fov = a.fov;
      s.tx = lerp(a.tx, b.tx, k); s.ty = lerp(a.ty, b.ty, k); s.tz = lerp(a.tz, b.tz, k);
      s.xray = a.xray;
      s.opacity = a.opacity * (1 - E(u));
      break;
    }
    case 'lightsUp': {
      const k = easeOutCubic(u);
      for (const f of FIELDS) s[f] = lerp(a[f], b[f], k);
      s.az = a.az + d * k;
      s.opacity = lerp(a.opacity, b.opacity, E(band(u, 0, 0.7)));
      break;
    }
    case 'fade': {
      // reduced motion: fade out, cut to the new shot, fade in. No camera flight.
      const out = u < 0.5;
      for (const f of FIELDS) s[f] = out ? a[f] : b[f];
      s.opacity = out ? a.opacity * (1 - 2 * u) : b.opacity * (2 * u - 1);
      return s;
    }
    default: {                                    // glide, focus, reframe: everything eases, the shortest way round
      const k = E(u);
      for (const f of FIELDS) s[f] = lerp(a[f], b[f], k);
      s.az = a.az + d * k;
      s.xray = lerp(a.xray, b.xray, u);           // xray tweens linearly
    }
  }
  s.sx = lerp(a.sx, b.sx, E(band(u, 0, 0.6)));
  s.sy = lerp(a.sy, b.sy, E(band(u, 0, 0.6)));
  return s;
}

const DUR = { focus: 900, reframe: 300, glide: 1200 };

/**
 * Holds the camera state and the running transition. The stage calls set() when the page's shot or slot
 * changes and update() every frame; interrupts always start from the current state, never snap.
 */
export class Director {
  constructor() {
    this.state = null;          // current camera state
    this.spec = { shot: 'away' };
    this.anim = null;           // { kind, a, d, t0, dur, toAz }
    this.restT = 0;             // time spent resting in the current shot (dive sway)
    this.restAz = 0;
    this.user = false;          // Health check: the user is dragging (OrbitControls drive the camera)
    this.motion = 1;            // 5M: the idle motion's speed, 0..1 (1 while the user is around, eases to 0)
    this.lastInput = null;      // 5M: the last input (ms); null until the first update, which counts as one
    this.hold = false;          // 5M: nobody's looking (tab hidden, window blurred, the car scrolled away): stop now
  }

  /** 5M: the user did something (pointer, key, wheel, scroll): the idle motion runs again for IDLE_STOP. */
  poke(now) { this.lastInput = now; }

  /** 5M: the idle motion is still running (or easing out). */
  get idleMoving() {
    const idle = this.spec.shot === 'turntable' || this.spec.shot === 'inspect' || this.spec.shot === 'engine-dive';
    return idle && !this.user && this.motion > 0.001;
  }

  /** True while something moves on screen: a transition, or the visible car's idle motion. A car that stands still is
   *  not active (5M: the stage then draws on demand only; before, any visible car kept it rendering every frame). */
  get active() {
    return !!this.anim || (!!this.state && this.state.opacity > 0.001 && this.idleMoving);
  }

  /**
   * A new target. transition: one of transitionFor()'s results, or { kind: 'focus' | 'reframe' | 'lightsUp'
   * | 'lightsDown' | 'glide' }, or null to cut (first frame).
   */
  set(spec, transition, ctx, now) {
    const prevShot = this.spec.shot;
    this.spec = spec;
    if (!ctx.geo) return;                                   // no car yet: the first frame with one snaps into place
    if (!this.state || !transition) {
      this.state = poseFor(spec, ctx, this.state);
      if (spec.shot === 'turntable' || spec.shot === 'inspect') this.state.az = this.state.az ?? homeAz(ctx.geo);
      this.anim = null;
      this.restT = 0; this.restAz = this.state.az;
      return;
    }
    if (transition.kind === 'slide') return;                // no car on either side
    const a = { ...this.state };
    const fresh = spec.shot === 'turntable' && prevShot !== 'turntable' && prevShot !== 'inspect';
    let kind = transition.kind;
    let toAz;
    let d;
    const target = poseFor(spec, ctx, a);
    if (kind === 'lightsUp') {
      // start at the target shot, but further back, higher and invisible
      const start = transition.dive
        ? { ...poseFor({ ...spec, shot: 'turntable' }, ctx, { az: homeAz(ctx.geo) }), opacity: 0 }
        : { ...target, az: spec.shot === 'engine-dive' ? target.az : a.az, opacity: 0 };
      start.dist += 3; start.el += 0.2;
      Object.assign(a, start);
      if (transition.dive) { kind = 'dive'; d = sweepTo(a.az, target.az, transition.sweep); }
      else { toAz = spec.shot === 'focus' || spec.shot === 'engine-dive' ? target.az : a.az; d = shortest(a.az, toAz); }
    } else if (kind === 'dive' || kind === 'pullout') {
      toAz = kind === 'pullout' ? homeAz(ctx.geo) : target.az;
      d = sweepTo(a.az, toAz, transition.sweep ?? (kind === 'dive' ? 1.65 * PI : 1.1 * PI));
    } else if (kind === 'lightsDown') {
      d = 0;
    } else {
      // glide / focus / reframe / fade: keep turning the shortest way to the shot's azimuth
      const az = spec.shot === 'focus' || spec.shot === 'engine-dive' ? target.az : (fresh ? homeAz(ctx.geo) : a.az + SPIN * ((transition.dur ?? DUR[kind] ?? 1200) / 1000));
      d = shortest(a.az, az);
    }
    this.anim = { kind, a, d, t0: now, dur: transition.dur ?? DUR[kind] ?? 1200 };
    this.user = false;
  }

  /** Advance to `now` (ms); dt in seconds. Returns the current state (or null before the car exists). */
  update(now, dt, ctx) {
    if (!ctx.geo) return null;
    if (!this.state) this.set(this.spec, null, ctx, now);
    if (this.anim) {
      const { kind, a, d, t0, dur } = this.anim;
      const u = clamp01((now - t0) / dur);
      const b = kind === 'lightsDown'
        ? { ...a, tx: 0, ty: ctx.geo.centerY ?? 0.7, tz: 0, opacity: 0 }
        : poseFor(this.spec, ctx, a);
      this.state = tween(kind, a, b, u, d);
      if (u >= 1) {
        this.anim = null;
        this.restT = 0;
        this.restAz = this.state.az;
      }
      return this.state;
    }
    // at rest: idle motion, and keep following the slot (resize) without a tween
    if (this.user || this.spec.shot === 'away') return this.state;   // away: hold still, invisible, paused
    const pose = poseFor(this.spec, ctx, this.state);
    const s = this.state;
    s.sx = pose.sx; s.sy = pose.sy; s.dist = pose.dist; s.opacity = pose.opacity;
    s.tx = pose.tx; s.ty = pose.ty; s.tz = pose.tz; s.xray = pose.xray; s.el = pose.el; s.fov = pose.fov;
    // 5M: the idle motion eases to a stop IDLE_STOP after the last input (or at once when nobody's looking) and eases
    // back in on input; its clock slows with it, so the dive's sway freezes where it is instead of jumping
    if (this.lastInput == null) this.lastInput = now;
    const want = !this.hold && now - this.lastInput < IDLE_STOP ? 1 : 0;
    this.motion += (want - this.motion) * (1 - Math.exp(-dt / MOTION_TAU));
    if (Math.abs(want - this.motion) < 0.01) this.motion = want;      // 1 % of the spin is invisible: stop (~3.7 s of ease)
    const step = dt * this.motion;
    this.restT += step;
    if (this.spec.shot === 'turntable' || this.spec.shot === 'inspect') s.az += SPIN * step;
    else if (this.spec.shot === 'engine-dive') {
      s.az = this.restAz + 0.16 * Math.sin(0.5 * this.restT);
      s.el = 0.6 + 0.04 * Math.sin(0.37 * this.restT);
    } else if (this.spec.shot === 'focus') s.az = pose.az;
    return s;
  }
}
