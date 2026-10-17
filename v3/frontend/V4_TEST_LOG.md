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

## After (v4, branch `v4-dashboard`, 17 Oct 2026)

| Check | Result |
|---|---|
| `pytest` (repo root, `tests/`) | 72 passed, 3 skipped (unchanged) |
| `npm test` | 47 / 47 pass (26 existing + ladder 10, director 9, contrast 2) |
| `npm run build` (tsc, then vite) | built; the 3-D stage is its own lazy chunk |
| `node e2e/smoke.mjs --v4` | 17 / 17 pass (the 16 above + "Activate sixth sense"), no console errors |
| `node e2e/v4-check.mjs` | 8 / 8: same canvas after 10 rapid switches, one GLB per session, `?page=evidence` fetches none, 30 / 30 tab pairs, Health check framing for all 8 checks, idle stage on Insights, no console errors |
| `node e2e/intro-check.mjs` | 19 / 19: dots identical (0.00 px) at 1440x900 and 1280x800, full intro click → usable cockpit 6.46 s, painted car freed (GPU textures 43 → 5), `?intro=1` dropped, Back restores the landing, short intro 1.77 s, Esc skip ~0.2 s, direct visit has no intro, reduced motion fades straight in |
| `node e2e/ladder.mjs` (step 1) | knock 61 "Drive moderately", belt 85 "Service required", oil pressure 40 "Stop safely", healthy 100: Cockpit, banner, Health check and report agree |
| `node scripts/check-paint-alignment.mjs` | 5 / 5: bodies within 0.01 cm, front lamps within 0.00 cm |
| x-ray GLBs from the default `convert_models.py` after adding `--paint` | byte-identical to the step 0 hashes |
| Single-port mode (`:8000`) | `/` 200, `/dashboard` 200, `/models/paint/sedan.glb` 200 (1.97 MB), `/audio/idle.mp3` 200, `/audio/starter.mp3` 200 |
| Lighthouse 12.8 desktop, `:8000/dashboard` | performance 83 (FCP 1.6 s, LCP 2.1 s, TBT 0 ms, CLS 0.002). The mobile preset (4x CPU, slow 4G) scores 23: the brief's target is a MacBook |
| `git diff --stat main` outside `frontend/` | `blender/convert_models.py` (additive `--paint`), `docs/V4_BACKEND_CONTRACT.md` (new) |
