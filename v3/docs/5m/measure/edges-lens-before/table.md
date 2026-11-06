Label: edges-lens-before · 2026-11-06T15:26:05.995Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 79%; discharging; 6:09 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 17.3 | 0 | 5.5 | 3.7 | 9.9 | 67.6 (66.8) | 2 | 218 / 914k | 2/2 · 0 | 0 (0) | 28.5 |
| Cockpit idle | none | 60.0 | 17.2 | 0 | 5.3 | 3.6 | 9.5 | 67.3 (66.8) | 2 | 218 / 914k | 2/2 · 0 | 0 (0) | 29.2 |
| Cockpit idle | nostage | 60.1 | 17.2 | 0 | 4.5 | 2.7 | 7.8 | 68.1 (67) | - | - | 2/2 · 0 | 0 (0) | 19.8 |
| Signature lab idle | none | 60.1 | 17.9 | 0 | 9.4 | 8.2 | 18.5 | 71.4 (69.8) | 3.7 | 218 / 917k | 2/2 · 0 | 0 (0) | 34.4 |
| Cockpit idle · quality=high | quality=high | 60.0 | 18.0 | 0 | 23.3 | 19.8 | 44.1 | 74.7 (69.3) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 31.9 |
| Cockpit, turntable turning · quality=high | quality=high | 60.1 | 18.0 | 0 | 22.1 | 20.1 | 42.8 | 75.7 (70.4) | 30.1 | 218 / 912k | 2/2 · 0 | 0 (0) | 25.6 |
