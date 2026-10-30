// Refracting glass (@zakisheriff/liquid-glass) in the Signature lab, on Chromium only: the library bends the backdrop with an
// SVG filter inside `backdrop-filter`, which only Chromium runs. Everywhere else the lab keeps its own controls and cards, so
// nothing changes there. ?glass=solid (and ?noglass) turn it off in Chromium too.
import { GLASS_MODE } from './engine.js';
import { DEBUG } from './debugFlags.js';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const REFRACTS = /Chrom(e|ium)\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  && GLASS_MODE === 'frosted'
  && !DEBUG.noglass;
