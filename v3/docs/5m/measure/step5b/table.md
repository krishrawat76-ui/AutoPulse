Label: step5b · 2026-11-06T10:32:47.754Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 54%; discharging; 7:33 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Signature lab idle | none | 60.0 | 18.0 | 0 | 8.1 | 6.2 | 15.1 | 35 (0) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 27.6 |
| Cockpit, turntable turning · quality=high | quality=high | 60.0 | 18.3 | 0 | 24.5 | 22.1 | 47.2 | 75.2 (5.8) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 26.1 |
| Cockpit idle · quality=low | quality=low | 60.1 | 18.2 | 0 | 3.7 | 2 | 6.3 | 8 (8) | 0 | 0 / 0k | 0/2 · 0 | 0 (0) | 29.3 |
| Cockpit, turntable turning · baseline | none | 60.0 | 18.3 | 0 | 5.5 | 3.7 | 10 | 24.1 (6.8) | 2.1 | 218 / 914k | 2/2 · 0 | 0 (0) | 31.6 |
