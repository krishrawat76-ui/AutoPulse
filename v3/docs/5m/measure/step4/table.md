Label: step4 · 2026-11-06T09:56:30.661Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 58%; discharging; 5:55 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 17.2 | 0 | 22.3 | 19.5 | 42.8 | 68.1 (18.2) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 26.5 |
| Cockpit idle | none | 60.0 | 17.3 | 0 | 4.5 | 2.3 | 7.1 | 20.6 (8.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 31.8 |
| Cockpit idle | nostage | 60.0 | 17.1 | 0 | 4.1 | 2.4 | 7.1 | 12 (6) | - | - | 2/2 · 0 | 0 (0) | 21.5 |
| Signature lab idle | none | 60.1 | 17.6 | 0 | 8.2 | 6.2 | 14.9 | 26.4 (7.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 34.6 |
| Signature lab, knock | none | 59.7 | 17.6 | 1 | 24.5 | 22.1 | 47.6 | 68.8 (5.8) | 29.9 | 238 / 931k | 2/2 · 0 | 0 (0) | 30.2 |
| Notification card animating | none | 59.3 | 18.6 | 3 | 26.5 | 22.7 | 50.4 | 72.8 (8.4) | 41 | 218 / 912k | 2/2 · 0 | 1 (207) | 31.6 |
| Ignition intro + nano flip | none | 53.2 | 33.3 | 34 | 34.3 | 31.2 | 67.1 | 88.4 (5.3) | 51 | 329 / 849k | 2/2 · 0 | 2 (168) | 43.4 |
| Landing page scroll | none | 60.0 | 17.6 | 0 | 30.7 | 29 | 61.2 | 81.5 (15.5) | 60 | 66 / 20k | 1/6 · 1 | 0 (0) | 34.3 |
