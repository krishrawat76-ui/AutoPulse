// Refracting glass (@zakisheriff/liquid-glass) across the app, on Chromium only: the library bends the backdrop with an SVG
// filter inside `backdrop-filter`, which only Chromium runs. Everywhere else the same cards and controls are plain frosted
// glass on the same tokens (glass.css; spec 5M 3c: WebKit too, no separate solid look). ?glass=solid, ?noglass and ?refract=off turn
// the refraction off in Chromium too (the last keeps the frosted glass: for comparing frame rates).
import { GLASS_MODE } from './engine.js';
import { DEBUG } from './debugFlags.js';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const REFRACTS = /Chrom(e|ium)\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  && GLASS_MODE === 'frosted'
  && !DEBUG.noglass
  && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('refract') === 'off');
