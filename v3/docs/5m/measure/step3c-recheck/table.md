Label: step3c-recheck · 2026-11-06T08:35:08.846Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 20%; discharging; 2:22 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit idle | none | 30.1 | 34.9 | 450 | 4.8 | 2.3 | 7.3 | 18.9 (2) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 31.3 |
| Cockpit idle · nofrost | nofrost | 30.0 | 34.6 | 450 | 4.5 | 2.1 | 6.8 | 13.8 (9.9) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 32.3 |
| Cockpit idle · baseline | none | 30.1 | 34.7 | 449 | 4.6 | 2.1 | 7 | 19.4 (8.8) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 31.4 |
