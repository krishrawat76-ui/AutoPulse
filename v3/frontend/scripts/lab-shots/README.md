# Signature lab screenshot scripts

Bounded Playwright scripts for photographing the Signature lab (spec 5G) on a machine **without a GPU**. They load the
dashboard with `?nostage`, which skips the 3-D car (it renders in software and starves the page; see `docs/5g/HANDOFF.md`).

## Before you run anything

1. The stack must be up: the vehicle (`:8200`, with `AUTOPULSE_CODE=1234`), the API (`:8000`, with
   `AUTOPULSE_AUTOPAIR=127.0.0.1:8200:1234`) and Vite (`:5173`). See `docs/SETUP.md`, or `run.bat` / `run.command` option 3.
2. The engine must be on: `curl -s -X POST localhost:8200/api/control -H 'content-type: application/json' -d '{"ignition":true,"mode":"idle"}'`.
3. After a vehicle restart the engine is cold. Wait until the coolant is at least 62 °C (about 15 s) so the **warm** context,
   the one `learned.json` knows, applies.

Run every script from `v3/frontend`, always under a hard timeout, and report a timeout rather than retrying:

```bash
timeout 120 node scripts/lab-shots/<script>.mjs <args>
```

Screenshots go to `scripts/lab-shots/out/` (git-ignored; `SHOTS_DIR=<dir>` overrides). Every Playwright wait is capped at 30 s.

## Scripts

| Script | What it does | Time |
|---|---|---|
| `lib.mjs` | Shared helpers: `open()` loads `/dashboard?page=signatures&nostage` (optionally with a saved browser state, a theme and a size); `api()` posts to the vehicle. | n/a |
| `learn.mjs` | Learns this car's normal at idle (healthy) and saves `learned.json`. | ~20 s |
| `sweep.mjs` | Sweeps engine speed 800 to 3,600 rpm (`rpm_override`, 3.2 s per 100 rpm) from a fresh browser: learns all four warm contexts and fills the Speed map. Saves `learned.json`. | ~95 s |
| `sweep2.mjs <from> <to> <ms>` | Adds more seconds to `learned.json`, e.g. `800 2200 4200` then `2300 3600 4800` (≥ 3 s per row, so the "drive through more speeds" note clears). | ~70 s each |
| `cards.mjs <tag> <theme> <W> <H> <healthy\|knock>` | Crops the Spectrum card, the Detectors card (with "Why?" open) and the top bar. For small fixes: one card, one theme, one state. | ~15-45 s |
| `full.mjs <tag> [selector ...]` | The full Step 2 set: healthy, learning (fresh browser) and knock, in both themes at 1440×900 and 1280×800, plus optional crops. | ~90 s |
| `map.mjs <tag> <theme> <W> <H> <healthy\|knock\|empty>` | The Speed map card in one theme, size and state. | ~15-40 s |
| `mapfull.mjs <tag>` | The full Step 3 set (healthy, empty, knock; both themes and sizes). Builds `learned-knock.json` (git-ignored) on the way. | ~110 s |

`learned.json` is a Playwright browser state: the lab's own `localStorage` for car `sedan/8` (the learned normals for the warm
contexts, a Speed map over 700-3,700 rpm, the coverage counts and the per-second shares), format version 1 (`ap-lab:1:...`,
`pages/lab/labPersist.js`). If that version changes, or you want a different car, rebuild it with `sweep.mjs`.

Knock for a shot: `curl -s -X POST localhost:8200/api/inject -H 'content-type: application/json' -d '{"fault":"knock"}'`
(it takes about 15 s to be confirmed); put the car back with `/api/repair` and `{"fault":"all"}`. The scripts do both for you.
