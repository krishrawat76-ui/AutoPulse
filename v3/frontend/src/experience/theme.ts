import { Color } from 'three';

/**
 * Design tokens, defined once. `applyThemeCSS()` writes them as CSS variables (landing.css only
 * uses var(...)), and `themePalette()` hands the same values to the shaders as linear colours.
 * Per-sensor colours live with the sensor content in src/content/sensors.ts.
 */
export const THEME = {
  bg0: '#05060C', // page top
  bg1: '#0A0B18', // page bottom
  hazeViolet: '#2B1450',
  hazeTeal: '#0B3B44',
  fog: '#090A16',
  text: '#E9ECEF',
  muted: '#8A90A6',
  accent: '#FF5A1F', // faults and CTA only
  cool: '#4FD1FF', // data labels
} as const;

export type ThemeKey = keyof typeof THEME;
export type Palette = Record<ThemeKey, Color>;

const CSS_NAMES: Record<ThemeKey, string> = {
  bg0: '--bg-0',
  bg1: '--bg-1',
  hazeViolet: '--haze-violet',
  hazeTeal: '--haze-teal',
  fog: '--fog',
  text: '--text',
  muted: '--muted',
  accent: '--accent',
  cool: '--cool',
};

/** 5J: `?bg=velvet` (class set before first paint by an inline script in index.html). */
const velvet = () => typeof document !== 'undefined' && document.documentElement.classList.contains('bg-velvet');
/** Under it the page's colour is a CSS gradient (landing.css) and the canvas is blended over it with `screen`: the shaders'
 *  own backdrop, hazes and fog are black (screen leaves the gradient alone), so only the light the scene makes is added. */
const VELVET_BLACK: ThemeKey[] = ['bg0', 'bg1', 'hazeViolet', 'hazeTeal', 'fog'];
/** ... and the text, muted, accent and cool tokens are owned by landing.css (they change with the scroll, and an inline style on
 *  <html> would beat the stylesheet). Their velvet defaults are the same values the shaders use. */
const VELVET_CSS: ThemeKey[] = ['text', 'muted', 'accent', 'cool'];

/** Writes every token as a CSS custom property on :root. Call before the first render. */
export function applyThemeCSS(root: HTMLElement = document.documentElement) {
  const v = velvet();
  for (const key of Object.keys(THEME) as ThemeKey[]) if (!(v && VELVET_CSS.includes(key))) root.style.setProperty(CSS_NAMES[key], THEME[key]);
  if (v) { root.style.setProperty('--bg-0', '#151311'); root.style.setProperty('--bg-1', '#151311'); }
}

/** The tokens as three.js colours (converted to linear working space). */
export function themePalette(): Palette {
  const out = {} as Palette;
  const v = velvet();
  for (const key of Object.keys(THEME) as ThemeKey[]) out[key] = new Color(v && VELVET_BLACK.includes(key) ? '#000000' : THEME[key]);
  return out;
}
