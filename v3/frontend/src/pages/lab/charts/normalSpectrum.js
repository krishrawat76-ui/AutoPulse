// "Is this sound normal for this speed?": this second's spectrum against this car's learned normal for the engine state.
// Pure helpers: where the line leaves the band, and how to say it in a hover. The band is mean +/- one spread, with a
// floor on the spread so a very steady bin does not become a hairline that flags every wiggle.

export const MIN_SPREAD_DB = 1;
export const spread = (std) => Math.max(std, MIN_SPREAD_DB);

/** Band at bin i: { lo, hi }. */
export const bandAt = (mean, std, i) => ({ lo: mean[i] - spread(std[i]), hi: mean[i] + spread(std[i]) });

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
