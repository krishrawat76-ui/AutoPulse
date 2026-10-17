# v4 backend contract (inventory, 17 Oct 2026)

v4 is a front-end change. This file lists every call the v3 frontend makes to the backend
(`backend/app.py`, port `AUTOPULSE_API_PORT`, default 8000) and to the vehicle node
(`vehicle/node.py`, port 8200). After v4 each of them must still be made the same way: same URL,
method, request body and cadence, reading the same response fields.

Made with: `grep -n -E "@app\.(get|post|websocket)" backend/app.py vehicle/node.py` and
`grep -rn -E "useApi\(|post\(|fetch\(|new WebSocket|/vapi" frontend/src`.

## Dashboard API (`/api`, proxied by Vite in dev, same origin in single-port mode)

| Kind | Path | Request | Response fields the UI reads | Called from |
|---|---|---|---|---|
| GET | `/api/meta` | — | `car_types[]`, `engine_faults[]`, `obd_faults[]`, `models[]` | `pages/VibrationLive.jsx` (`useApi('/meta')`) |
| GET | `/api/discover` | — | `vehicles[]` (`name`, `host`, `port`, `car_type`, `unit`, …), `link` | `components/PairDrawer.jsx` (polls while the drawer is open) |
| GET | `/api/probe` | `?host=&port=` | `ok`, `error`, `name`, `car_type`, `unit`, `ip` | `components/PairDrawer.jsx` |
| POST | `/api/pair` | JSON `{host, port, code}` | the `link` object | `live.jsx` → `pair()` (PairDrawer) |
| POST | `/api/unpair` | — | the `link` object | `live.jsx` → `unpair()` (PairDrawer, LinkPill) |
| POST | `/api/serviced` | — | `{ok}` | `live.jsx` → `serviced()` ("Mark serviced" in Cockpit and Signature lab) |
| WS | `/api/ws/live` | — (server pushes, 1 Hz) | `hello{link, history, latest}`, `link{link}`, `frame{seq, vehicle{car_type, unit, name}, row{…}, engine{state, status, label, fault, confidence, healthy_p, anomaly, threshold, learned, context, classes, ensemble, votes, source, clip, models, checks, why_unsure, modality_contrib}, systems[{id, name, zones, status, detail}], zones, score, verdict, alerts[{severity, title, message, actions, maps_url}], sig{…}, link}` | `live.jsx` `LiveProvider`, the only socket; every live screen reads it through `useLive()` |
| WS | `/api/vibration/live` | client messages `{cmd: 'start', source: 'simulator'\|'vehicle', settings}`, `{cmd: 'update', settings}`, `{cmd: 'pause'}`… | analysis frames | `vibSocket.js` → `pages/VibrationLive.jsx` |
| POST | `/api/vibration/analyze` | multipart: `file`, `sampling_rate_hz`, `axes`, `units`, `rpm`, `sensor_location`, `notes`, `time_unit`, `detrend`, `highpass_hz`, `lowpass_hz`, `envelope` | `status`, `recording`, `sampling_rate_hz`, `channels`, `features`, `waveform`, `spectrum`, `spectrogram`, `envelope`, `orders`, `classification`, `warnings` / errors `{code, message}` | `api.js` `analyzeVibration()` ← `pages/VibrationAnalysis.jsx` |
| GET | `/api/baseline` | — | `fault_day`, `threshold`, `contexts`, `static_*`, `adaptive_*` | `pages/Insights.jsx` |
| GET | `/api/wear` | — | `components[]`, `battery{day, raw, comp, limit, months_left}` | `pages/Insights.jsx`, `components/Report.jsx` |
| GET | `/api/real-audio` | — | training meta (`classes`, `n_recordings`, …) or `null` | `pages/RealClip.jsx` |
| POST | `/api/classify-audio` | multipart `file` (WAV) | `verdict`, `classes`, `ensemble`, `per_window`, `per_model`, `n_windows`, `sig`, `sig_window`, `model_info`, `duration_s` | `api.js` `classifyAudio()` ← `pages/RealClip.jsx` (upload, record, sample) |
| GET | `/api/live-audio/status` | — | `model_available`, `reason`, `model`, `limits` | `liveaudio/analyzer.js` ← `pages/LiveAudio.jsx` |
| POST | `/api/live-audio/analyze` | `?sample_rate=`; body: float32 LE samples, `application/octet-stream` | per-window verdict, probabilities, measurements | `liveaudio/analyzer.js` ← `pages/LiveAudio.jsx` |
| GET | `/api/results` | — | `simulator`, `real`, `matlab`, `fusion`, `robustness`, `robustness_randomized` | `pages/Evidence.jsx`, `pages/lab/ModelDrawer.jsx` |
| GET | `/api/ask/docs` | `?q=` | `answer` | `assistant/Ask.jsx` |
| GET | `/api/health` | — | `{ok}` | not called by the UI (launchers / manual checks) |

## Vehicle node (`/vapi`, Vite dev proxy → `127.0.0.1:8200`, rewritten to `/api`)

| Kind | Path | Called from |
|---|---|---|
| GET | `/vapi/state` (→ `/api/state`) | `vehicle/VehicleApp.jsx` (polls) |
| POST | `/vapi/control` | `vehicle/VehicleApp.jsx` (ignition, drive mode, car, sound source, severity) |
| POST | `/vapi/inject`, `/vapi/repair` | `vehicle/VehicleApp.jsx` (breakdowns) |

The dashboard API itself talks to the node over `GET /api/hello` and `WS /ws/stream?code=` (backend ↔ node; the UI never calls these).

## Static files

| Path | Served by (dev / single-port) | Used by |
|---|---|---|
| `/`, `/dashboard`, `/vehicle.html` | Vite / `backend/app.py` catch-all (`/dashboard` → `dashboard.html`) | the three pages |
| `/assets/*` | Vite / `StaticFiles(dist/assets)` | built bundles |
| `/models/*.glb` (x-ray cars) | Vite / `StaticFiles(dist/models)` | `components/Car3D.jsx`, v4 stage |
| `/samples/*.wav`, `/samples/synthetic_accel_3axis.csv` | Vite / catch-all | `RealClip.jsx`, `VibrationAnalysis.jsx` |
| `/fonts/*` | Vite / catch-all | landing page |
| `/replays/<name>.json` | Vite / catch-all (optional, dev demo) | `live.jsx` (`?replay=`) |
| **new in v4:** `/models/paint/<type>.glb`, `/audio/starter.mp3`, `/audio/idle.mp3` | Vite / `StaticFiles(dist/models)` and the catch-all, with no backend change | launch intro |

## Dev proxy (`frontend/vite.config.js`), unchanged

- `/api` → `http://127.0.0.1:${AUTOPULSE_API_PORT || 8000}` (`ws: true`)
- `/vapi` → `http://127.0.0.1:8200`, path rewritten `^/vapi` → `/api`
