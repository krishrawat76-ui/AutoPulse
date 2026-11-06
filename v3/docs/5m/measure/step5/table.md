Label: step5 · 2026-11-06T10:27:57.182Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 54%; discharging; 7:33 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit idle | none | 60.1 | 17.9 | 0 | 3.9 | 2.2 | 6.7 | 14.8 (6.2) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 29.7 |
| Signature lab idle | none | 60.0 | 18.1 | 0 | 8.1 | 6.1 | 15 | 35.5 (6.8) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 27.7 |
| Notification card animating | none | 59.9 | 18.0 | 1 | 13.2 | 14.6 | 28.6 | 59.1 (6.3) | 24.5 | 218 / 914k | 2/2 · 0 | 0 (0) | 31.7 |
| Cockpit, turntable turning · quality | quality | 60.0 | 17.9 | 0 | 5.1 | 3.5 | 9.4 | 20.9 (7.9) | 2 | 218 / 914k | 2/2 · 0 | 0 (0) | 30.6 |
| Cockpit idle · quality | quality | 60.0 | 18.0 | 0 | 3.5 | 2.1 | 6.2 | 19.3 (7.3) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 32 |
