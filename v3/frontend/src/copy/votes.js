// The model-vote table (v4 bug B4): classes are rows, with their full short names, models are columns, so
// nothing has to be truncated. Rows are sorted by the summed share across the models, the winner on top.
// Names and the model count come from engine.votes, never a fixed list.
import { shortName } from './ladder.js';

/** -> { models: string[], rows: [{ k, name, shares: number[], sum, top: boolean[] }] } */
export function voteTable(engine) {
  const votes = engine?.votes ?? {};
  const models = Object.keys(votes);
  const classes = engine?.classes ?? [];
  const best = models.map((m) => votes[m].reduce((a, v, i) => (v > votes[m][a] ? i : a), 0));
  const rows = classes.map((c, k) => {
    const shares = models.map((m) => votes[m][k] ?? 0);
    return { k, name: shortName(c), shares, sum: shares.reduce((a, b) => a + b, 0), top: best.map((b) => b === k) };
  });
  rows.sort((a, b) => b.sum - a.sum || a.k - b.k);
  return { models, rows };
}
