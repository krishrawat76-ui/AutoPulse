// The launch intro's sound (TorqueTwin v4, spec 02 §6): the starter cranks in the dark, the engine catches and
// idles under the reveal, then fades out as the cockpit assembles. Web Audio, master gain 0.6.
// A new page load is not a user gesture, so the context may start suspended: then the intro runs silent and
// the page offers a "Sound" button. Off unless localStorage 'ap-sound' = 'on' (spec 5C: no sound toggle in the bar).
const KEY = 'ap-sound';
const IDLE_LOOP = 4.05;                   // s: 27 whole engine cycles at 800 rpm (scripts/synth-audio.py)
const LAME_DELAY = 1105 / 44100;          // s of encoder delay at the start of an MP3 the browser did not trim

const listeners = new Set();
// spec 5C §1a: the bar's sound toggle is gone, so the intro is silent unless 'ap-sound' was set to 'on'
export const soundOn = () => { try { return localStorage.getItem(KEY) === 'on'; } catch { return false; } };
export function setSoundOn(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* this visit only */ }
  if (!on) stopAll(0.2);
  listeners.forEach((fn) => fn(on));
}
export const onSoundChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

let ctx = null;
let master = null;
const buffers = {};
let idle = null;                          // { src, gain }

async function load(name) {
  if (buffers[name]) return buffers[name];
  const r = await fetch(`/audio/${name}.mp3`);
  buffers[name] = await ctx.decodeAudioData(await r.arrayBuffer());
  return buffers[name];
}

/** Create the context and start decoding (call as early as possible). Resolves to 'running' or 'suspended'. */
export async function prepare() {
  if (!soundOn()) return 'muted';
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return 'unsupported';
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
  }
  try { await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 250))]); } catch { /* stays suspended */ }
  load('starter').catch(() => {});
  load('idle').catch(() => {});
  return ctx.state;
}

/** Resume after a click (the "Sound" button). */
export async function resume() {
  if (!ctx) await prepare();
  try { await ctx?.resume(); } catch { /* nothing to do */ }
  return ctx?.state;
}

export const running = () => !!ctx && ctx.state === 'running' && soundOn();

/** The starter crank (0.9 s). */
export async function starter() {
  if (!running()) return;
  const b = await load('starter').catch(() => null);
  if (!b || !running()) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.connect(master);
  src.start();
}

/** The idle loop, faded in over `fade` s (the engine catching under the starter). */
export async function startIdle(fade = 0.6) {
  if (!running() || idle) return;
  const b = await load('idle').catch(() => null);
  if (!b || !running() || idle) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.loop = true;
  // if the decoder kept the MP3's encoder delay, skip it so the loop is seamless
  const lead = b.duration > IDLE_LOOP + 0.01 ? LAME_DELAY : 0;
  src.loopStart = lead;
  src.loopEnd = lead + IDLE_LOOP;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
  src.connect(gain).connect(master);
  src.start(0, lead);
  idle = { src, gain };
}

/** Fade the idle out over `fade` s and stop it. */
export function stopIdle(fade = 1.5) {
  if (!idle || !ctx) return;
  const { src, gain } = idle;
  idle = null;
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + fade);
  src.stop(now + fade + 0.05);
}

function stopAll(fade) { stopIdle(fade); }
