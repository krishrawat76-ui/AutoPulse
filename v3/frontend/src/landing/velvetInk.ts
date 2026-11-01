// 5J (?bg=velvet): the page is one tall gradient (Obsidian Ink, Velvet Curfew at 55 %, Almond Hearth at the bottom), and the pinned
// sections keep their text in the viewport while the page scrolls under it, so the ink has to follow the scroll, not the section:
// once the gradient behind the middle of the window is lighter than the crossover, the text, lines and accents go dark
// (html[data-ink="dark"], landing.css). The crossover is where light and dark text have the same contrast (about 3.9:1).
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const STOPS: [number, number[]][] = [[0, hex('#151311')], [0.55, hex('#4B262F')], [1, hex('#EED3BA')]];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
/** The gradient's colour at t (0 top, 1 bottom). */
export const gradientAt = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  const k = t < STOPS[1][0] ? 0 : 1;
  return mix(STOPS[k][1], STOPS[k + 1][1], (t - STOPS[k][0]) / (STOPS[k + 1][0] - STOPS[k][0]));
};
/** Where light text (#EEEAE3) and dark ink (#151311) read equally well: lum = sqrt((L1 + .05)(L2 + .05)) - .05. */
export const CROSSOVER = Math.sqrt((lum(hex('#EEEAE3')) + 0.05) * (lum(hex('#151311')) + 0.05)) - 0.05;

export function followInk(root: HTMLElement = document.documentElement) {
  if (!root.classList.contains('bg-velvet')) return () => {};
  let dark = false;
  const update = () => {
    const H = root.scrollHeight;
    const t = (window.scrollY + window.innerHeight / 2) / H;          // the gradient behind the middle of the window
    const want = lum(gradientAt(t)) > CROSSOVER;
    if (want !== dark) { dark = want; root.dataset.ink = want ? 'dark' : 'light'; }
  };
  root.dataset.ink = 'light';
  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  const tick = setInterval(update, 500);                                // the page grows while it loads
  return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); clearInterval(tick); };
}
