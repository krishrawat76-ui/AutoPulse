Label: final-plugged · 2026-11-06T12:32:24.099Z · Now drawing from 'AC Power' -InternalBattery-0 (id=22806627) 55%; charging; 2:12 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.1 | 17.1 | 0 | 21.8 | 20.1 | 42.6 | 67.3 (7) | 30.1 | 218 / 912k | 2/2 · 0 | 0 (0) | 25.6 |
| Cockpit idle | none | 60.0 | 17.3 | 0 | 4.7 | 2.5 | 7.5 | 22.7 (8.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 32.6 |
| Signature lab idle | none | 60.1 | 17.6 | 0 | 8.5 | 6.9 | 15.6 | 24 (8.3) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 35.2 |
| Signature lab, knock | none | 60.0 | 17.6 | 0 | 24.9 | 22.7 | 48.2 | 69.5 (6.8) | 30 | 238 / 931k | 2/2 · 0 | 0 (0) | 33.5 |
| Notification card animating | none | 60.0 | 17.5 | 0 | 25.8 | 21.9 | 48.5 | 71.1 (9.5) | 41.4 | 218 / 912k | 2/2 · 0 | 0 (0) | 31.4 |
| Ignition intro + nano flip | none | 53.6 | 33.3 | 31 | 34.3 | 31.6 | 67.2 | 87.9 (9.1) | 51.4 | 331 / 858k | 2/2 · 0 | 4 (169) | 30.6 |
| Landing page scroll | none | 60.0 | 18.6 | 0 | 32.2 | 32 | 65.2 | 81.4 (9.3) | 60 | 63 / 18k | 1/6 · 1 | 0 (0) | 26.6 |
| Interacting (tabs, hover) | none | 59.7 | 17.5 | 2 | 34.7 | 24.9 | 62.5 | 75.2 (9.9) | 55.3 | 218 / 915k | 2/2 · 0 | 1 (67) | 30.9 |
| Cockpit, turntable turning · quality=high | quality=high | 60.0 | 17.1 | 0 | 23.7 | 20.6 | 44.9 | 68 (9.9) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 28.9 |
