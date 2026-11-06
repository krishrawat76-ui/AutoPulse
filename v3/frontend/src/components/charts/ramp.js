// Spec 5M step 4: the heat ramp (--ramp-0..7) as a 256-entry lookup table, read from CSS once per theme. The canvas charts
// used to read eight custom properties (getComputedStyle) and interpolate per cell on every draw.
import { cssVar } from '../../theme.js';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
let cache = { key: null, lut: null };

/** [r, g, b] * 256, for t in 0..1 at index round(t * 255). `theme` keys the cache (the stops are theme tokens). */
export function rampLut(theme) {
  if (cache.lut && cache.key === theme) return cache.lut;
  const stops = Array.from({ length: 8 }, (_, i) => hex(cssVar(`--ramp-${i}`) || '#000000'));
  const lut = new Uint8ClampedArray(256 * 3);
  for (let j = 0; j < 256; j++) {
    const u = Math.min(0.9999, j / 255) * (stops.length - 1);
    const i = Math.floor(u), f = u - i;
    for (let k = 0; k < 3; k++) lut[j * 3 + k] = Math.round(stops[i][k] + (stops[i + 1][k] - stops[i][k]) * f);
  }
  cache = { key: theme, lut };
  return lut;
}

/** The LUT index for a value in [lo, hi]. */
export const rampIndex = (v, lo, span) => {
  const t = (v - lo) / span;
  return t <= 0 ? 0 : t >= 1 ? 255 : Math.round(t * 255);
};
