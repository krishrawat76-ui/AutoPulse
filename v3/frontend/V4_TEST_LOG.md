# v4 test log

Branch `v4-dashboard`, base `36d0a83` (v3 + landing page). Stack for the smoke test: `run.command 3`
(vehicle :8200 + dashboard API :8000 + Vite :5173, auto-paired, sedan unit 8), Google Chrome 155 driven by
Playwright with a fake microphone (`node e2e/smoke.mjs`).

## Before (v3, 17 Oct 2026)

| Check | Result |
|---|---|
| `pytest` (repo root, `tests/`) | 72 passed, 3 skipped |
| `npm test` | 26 / 26 pass |
| `npm run build` (tsc, then vite) | built |
| `node e2e/smoke.mjs` | 16 / 16 pass, no console errors |
| x-ray GLBs, unmodified `convert_models.py` run twice | byte-identical (`shasum` below), so the after-check is `shasum` |

```
27e922a8e3696445efafa2a2284e21e29e69c62d  coupe.glb
61a81b18874d79ff6972ee5fcb43d756b09c6ae7  hatchback.glb
04348db4fe1f800c15a7926399e767fce4fd49d0  pickup.glb
2a4cdbdd81c0ad159bfe2314b5d6908864f18038  sedan.glb
254f6e62bb26d9a901f89f54523c2811e086b688  suv.glb
```

Smoke detail: live frames 1 Hz · Mark serviced · Health check 8 checks · Live drive chart moves ·
Signature lab verdict + detectors · samples healthy_071 → unsure, misfire_072 → misfire,
belt_issue_031 → belt_squeal · upload → misfire · live mic → `/api/live-audio/analyze` 200 ·
vibration live 19 frames · CSV analyze · Insights · Evidence 11 tables · Ask answers · Health report.
