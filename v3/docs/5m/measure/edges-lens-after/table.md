Label: edges-lens-after · 2026-11-06T15:14:49.788Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 81%; discharging; 5:39 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 17.9 | 0 | 5.4 | 3.6 | 9.7 | 71.3 (70.6) | 2.1 | 218 / 914k | 2/2 · 0 | 0 (0) | 28.5 |
| Cockpit idle | none | 60.0 | 18.1 | 0 | 5.3 | 3.5 | 9.4 | 71.5 (70.1) | 2 | 218 / 914k | 2/2 · 0 | 0 (0) | 29.3 |
| Cockpit idle | nostage | 60.0 | 18.2 | 0 | 4.3 | 2.7 | 7.5 | 71.1 (69.5) | - | - | 2/2 · 0 | 0 (0) | 20.6 |
| Signature lab idle | none | 60.0 | 18.2 | 0 | 8.9 | 7.9 | 17.4 | 70.7 (70.3) | 3.7 | 218 / 917k | 2/2 · 0 | 0 (0) | 29.3 |
| Cockpit idle · quality=high | quality=high | 60.0 | 18.2 | 0 | 22.1 | 24.2 | 46.9 | 74.1 (69.1) | 30 | 218 / 912k | 3/3 · 1 | 0 (0) | 33.1 |
| Cockpit, turntable turning · quality=high | quality=high | 60.1 | 17.7 | 0 | 21.3 | 23.1 | 45.3 | 77 (69.6) | 29.9 | 218 / 912k | 3/3 · 1 | 0 (0) | 27.6 |
