// The Detectors card's one live sentence (spec 5B C2b): what the two detectors say together, in plain words.
// The definitions of each detector are in the glossary's hover cards and the Details drawer.

const NAME = {
  knock: 'Knock', misfire: 'Misfire', valve_tick: 'Valve tick', bearing: 'Bearing fault', belt_squeal: 'Belt squeal', imbalance: 'Imbalance',
};

/** engine: { fault, status, anomaly, threshold } -> one sentence (two at most). */
export function detectorSentence(engine) {
  const confirmed = engine.fault && engine.fault !== 'healthy' && engine.fault !== 'unsure';
  const over = (engine.anomaly ?? 0) >= engine.threshold;
  const name = NAME[engine.fault] ?? 'A fault';
  if (confirmed && !over) return `${name} confirmed. The sound is still within this car's normal range.`;
  if (confirmed) return `${name} confirmed. The sound is outside this car's normal range too.`;
  if (engine.status === 'info') return 'Unusual sound for 3 s, but no known fault. That is an advisory.';
  if (over) return 'Unusual sound, but no known fault yet.';
  return 'Both read normal.';
}
