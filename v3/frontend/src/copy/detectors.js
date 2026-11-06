// The Detectors card's one live sentence (spec 5B C2b): what the two detectors say together, in plain words.
// The definitions of each detector are in the glossary's hover cards and the Details drawer.

const NAME = {
  knock: 'Knock', misfire: 'Misfire', valve_tick: 'Valve tick', bearing: 'Bearing fault', belt_squeal: 'Belt squeal', imbalance: 'Imbalance',
};

/**
 * engine: { fault, status, anomaly, threshold } -> one sentence (two at most). `far`: the "furthest from normal" rows
 * include a "much higher" ('above') or only "much lower" ('below') signal, or null; the Why? list shows those even when
 * the overall deviation is under its line, so the sentence says so too (and detectorDetail, its hover, says the rest).
 */
export function detectorSentence(engine, { far = null } = {}) {
  const confirmed = engine.fault && engine.fault !== 'healthy' && engine.fault !== 'unsure';
  const over = (engine.anomaly ?? 0) >= engine.threshold;
  const name = NAME[engine.fault] ?? 'A fault';
  if (confirmed && !over && far) return `${name} confirmed. A few signals are well ${far === 'below' ? 'below' : 'above'} normal.`;
  if (confirmed && !over) return `${name} confirmed. The sound is still within this car's normal range.`;
  if (confirmed) return `${name} confirmed. The sound is outside this car's normal range too.`;
  if (engine.status === 'info') return 'Unusual sound for 3 s, but no known fault. That is an advisory.';
  if (over) return 'Unusual sound, but no known fault yet.';
  return 'Both read normal.';
}

/** The sentence's hover, only for the "a few signals are well above / below normal" case (else null): the overall picture. */
export function detectorDetail(engine, { far = null } = {}) {
  const confirmed = engine.fault && engine.fault !== 'healthy' && engine.fault !== 'unsure';
  const dev = engine.anomaly ?? 0;
  if (!confirmed || !far || dev >= engine.threshold) return null;
  return `Overall the sound is still inside this car's normal range (deviation ${dev.toFixed(1)}, under its ${Number(engine.threshold).toFixed(1)} line). Why? shows the signals that are furthest from normal.`;
}
