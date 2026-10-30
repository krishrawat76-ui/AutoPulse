# Spec 5G: five Signature lab charts (notes)

Frontend only; the backend is untouched. Built on branch `spec-5g-charts`. This file is the §1 data report, the decisions,
and the word-count record.

## 1. Where each chart's data comes from

| Item | What the frontend receives | Available? |
|---|---|---|
| Learned normal per rpm band | Nothing from the backend (only the sum `engine.learned`). The lab learns its own in this browser: `labStore.baselines[context].spectrum` = running mean and spread over 427 dB bins (0–9984 Hz), from seconds called healthy (`fault === 'healthy'`, `healthy_p ≥ 0.6`), usable at 10 s (`baselineFor`). Contexts are `{cold\|warm}_{idle\|low\|mid\|high}` (rpm cuts 1000 / 1800 / 2600). | Yes, frontend-learned |
| Deviation's top features | Only `engine.anomaly`, `engine.threshold`, `engine.learned`. No feature ids, values, per-feature scores or normals. | **No** |
| Per-second spectrum with its rpm | `sig.spectrum.{f,db}` + `sig.rpm`; kept as `LabFrame` for the last 180 running seconds. `history` rows (900 s) carry `rpm`, `throttle_pct`, `coolant_c`, `anomaly`, `healthy_p`. Frames carry no throttle (join by `clock`). | Yes |
| Class probabilities per model and fused | `engine.votes{model: number[K]}`, `engine.ensemble` (5 s mean), `engine.classes` (labels, K = 7, or 4 for a real clip), `engine.unsure_below`. The store kept only the argmax. | Yes for now; **not kept over time** before this work |
| Throttle, rpm, learned seconds per range | `row.throttle_pct`, `row.rpm` per second. Learned seconds per context only inside `labStore` (the backend per-context count is not sent). | Yes (frontend counts) |

Gaps are real: an engine-off second is skipped (the vehicle clock jumps) and a reconnect drops frames. Every chart treats a
clock gap of more than 2 s as a gap and draws nothing across it.

### What the frontend does instead (no backend change)

- **Chart 2** measures 22 signals from the spectrum, the orders and the crank speed (`pages/lab/charts/features.js`) and
  ranks them against a normal learned in this browser. It is deliberately *not* the backend's own deviation score, so its
  title is "What's furthest from normal right now".
- **Charts 3 and 4** accumulate over the session in the store (Speed map: average spectrum per 100 rpm; coverage: healthy and
  fault seconds per 500 rpm × 10 % throttle cell).
- **Chart 5** stores the fused share per class each second from now on (`labStore.series`). It cannot be backfilled: a page
  load only receives the latest frame's votes.
- **Persistence.** Everything the browser learns (the normals, the measured-signal normals, the Speed map, the coverage
  counts, the per-second shares) is remembered per car in `localStorage` (`pages/lab/labPersist.js`): versioned, one entry
  per car (four most recent cars kept), every access in try/catch. Cleared on a car change (that car's own is loaded) and
  on Mark serviced (the learned parts; the per-second shares are history and stay).

### Not available, so not shown

Per-feature scores, contributions and normals from the backend; and, because they need the raw 24 kHz signal that the
frontend only gets as a 200 ms, 4 kHz-aliased slice: overall vibration as RMS (the chart shows the spectrum's total power
instead), kurtosis, crest factor, skewness, zero-crossing rate, knock-band kurtosis, the envelope's peak order and prominence,
and the backend's `order_*` (which divide by the RMS; the chart uses the order amplitudes themselves). `sig.mic` and
`engine.modality_contrib` are sent but nothing reads them.

## 2. Word count (Live engine, `node e2e/copy-audit.mjs`, 1440 × 900, dark)

| State | Before 5G | After 5G |
|---|---|---|
| Healthy | 274 | |
| Knock + puncture injected | 294 | |

(`docs/COPY_AUDIT.md` records 358 for the 5B state; counts move a little with live state, so compare same-state runs.)
