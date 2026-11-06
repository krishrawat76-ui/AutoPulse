Label: step3c · 2026-11-06T08:31:02.271Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 21%; discharging; 2:12 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 18.6 | 0 | 25.3 | 22.3 | 48.3 | 74.3 (15) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 29.3 |
| Cockpit idle | none | 60.0 | 18.3 | 0 | 5.4 | 2.2 | 7.8 | 22.7 (6.8) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.1 |
| Cockpit idle | glass=solid | 60.1 | 18.0 | 0 | 5.3 | 2.3 | 7.9 | 17 (6.5) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 32.6 |
| Cockpit idle | nostage | 60.0 | 18.2 | 0 | 5 | 2.4 | 8.1 | 10.5 (6.5) | - | - | 2/2 · 0 | 0 (0) | 26.8 |
| Signature lab idle | none | 60.0 | 18.6 | 0 | 9.3 | 6.5 | 16.1 | 28.7 (6.6) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.7 |
| Cockpit, turntable turning · nofrost | nofrost | 60.0 | 18.6 | 0 | 24.7 | 20.9 | 46.3 | 73.3 (6) | 30 | 214 / 912k | 2/2 · 0 | 0 (0) | 30.5 |
