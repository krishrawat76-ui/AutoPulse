// "Is this sound normal for this speed?": this second's spectrum against this car's learned normal for the engine state.
// Pure helpers: where the line leaves the band, and how to say it in a hover. The band is mean +/- 1.5 spreads, with a
// floor on the spread so a very steady bin does not become a hairline that flags every wiggle.

export const MIN_SPREAD_DB = 1;
export const BAND_K = 1.5;                         // the band's half-width, in spreads
export const spread = (std) => BAND_K * Math.max(std, MIN_SPREAD_DB);

/** Band at bin i: { lo, hi }. */
export const bandAt = (mean, std, i) => ({ lo: mean[i] - spread(std[i]), hi: mean[i] + spread(std[i]) });

/** The status colour for a finding, or the lab's own "a deviation, not an alarm" tone when the engine reads calm. */
export const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };
export const toneOf = (status) => TONE[status] ?? 'var(--lab-excess)';

/** Runs of bins (inclusive index ranges) where the level is above the top of the band. */
export function aboveRuns(db, mean, std) {
  const runs = [];
  let a = -1;
  for (let i = 0; i < db.length; i++) {
    const over = Number.isFinite(mean[i]) && db[i] > mean[i] + spread(std[i]);
    if (over && a < 0) a = i;
    if (!over && a >= 0) { runs.push({ a, b: i - 1 }); a = -1; }
  }
  if (a >= 0) runs.push({ a, b: db.length - 1 });
  return runs;
}

/** How bin i reads: above / below / within this car's normal, and by how many dB from the average. */
export function describeBin(db, mean, std, i) {
  if (!Number.isFinite(mean?.[i])) return { kind: 'unknown', delta: NaN };
  const delta = db[i] - mean[i];
  const sd = spread(std[i]);
  return { kind: delta > sd ? 'above' : delta < -sd ? 'below' : 'within', delta };
}

/** The tooltip sentence: "now 18 dB above normal", "now 5 dB below normal", "within normal". */
export function sentenceFor(d) {
  if (d.kind === 'above') return `now ${Math.round(d.delta)} dB above normal`;
  if (d.kind === 'below') return `now ${Math.round(-d.delta)} dB below normal`;
  if (d.kind === 'within') return 'within normal';
  return 'normal not learned yet';
}

/** The learning line: "Learning this car's normal at this speed: 4 of 10 s." */
export const learningLine = (n, need) => `Learning this car's normal at this speed: ${Math.min(n, need)} of ${need} s.`;

/** Level range (dB) the plot needs: the line and the band. */
export function levelDomain(db, mean, std) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < db.length; i++) {
    for (const v of [db[i], mean ? mean[i] - spread(std[i]) : NaN, mean ? mean[i] + spread(std[i]) : NaN]) {
      if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    }
  }
  return Number.isFinite(lo) ? [lo, hi] : [-100, 0];
}

// Measured on live frames against a learned normal (healthy: stretches of at most 6 bins and 0.5 dB past the band's edge;
// knock: 40-64 bins and 4-5 dB past it), so these sit well clear of both.
const MIN_RUN_BINS = 8;                              // ~190 Hz: narrower is noise, not "where the line leaves the band"
const MIN_EXCESS_DB = 1.5;                           // and on average clearly outside the band's top edge, not grazing it

/** The stretches worth drawing in colour and naming: wide enough and, on average, clearly above the band's top edge. */
export function significantRuns(db, mean, std) {
  return aboveRuns(db, mean, std).filter(({ a, b }) => {
    if (b - a + 1 < MIN_RUN_BINS) return false;
    let over = 0;
    for (let i = a; i <= b; i++) over += db[i] - (mean[i] + spread(std[i]));
    return over / (b - a + 1) >= MIN_EXCESS_DB;
  });
}

/** Exactly up to four level ticks on round steps, and the domain snapped to them: { domain: [lo, hi], ticks }. */
export function levelTicks(lo, hi) {
  for (const step of [5, 10, 15, 20, 25, 50, 100]) {
    const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
    const n = Math.round((b - a) / step) + 1;
    if (n <= 4) {
      const ticks = Array.from({ length: n }, (_, k) => a + k * step);
      while (ticks.length < 3) ticks.push(ticks[ticks.length - 1] + step);     // a flat signal still gets a scale
      return { domain: [a, ticks[ticks.length - 1]], ticks };
    }
  }
  return { domain: [lo, hi], ticks: [lo, hi] };
}

/**
 * The short answer shown beside the card title: nothing while the normal is still being learned, "Normal", or
 * "Above normal at 6–8 kHz" (the widest stretch above the band, ignoring blips under 3 bins).
 * @returns {{ kind: 'learning'|'normal'|'above', text: string }}
 */
export function answerFor(f, db, mean, std) {
  if (!mean || mean.length !== db.length) return { kind: 'learning', text: '' };
  const runs = significantRuns(db, mean, std);
  if (!runs.length) return { kind: 'normal', text: 'Normal' };
  const widest = runs.reduce((w, r) => (f[r.b] - f[r.a] > f[w.b] - f[w.a] ? r : w));
  let lo = Math.round(f[widest.a] / 500) / 2, hi = Math.round(f[widest.b] / 500) / 2;
  if (hi <= lo) hi = lo + 0.5;
  return { kind: 'above', text: `Above normal at ${lo}\u2013${hi} kHz` };
}
