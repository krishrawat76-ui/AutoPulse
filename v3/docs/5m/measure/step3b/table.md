Label: step3b · 2026-11-05T21:00:50.847Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 40%; discharging; 5:04 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit idle | none | 60.0 | 18.2 | 0 | 5.5 | 2.3 | 8.1 | 14 (19.6) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 28.7 |
| Cockpit idle | glass=solid | 60.0 | 18.0 | 0 | 5.7 | 2.9 | 8.8 | 36.4 (6.4) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 30.3 |
| Cockpit idle | noblur | 60.0 | 18.2 | 0 | 5.7 | 2.2 | 8.2 | 14.5 (6.4) | 0 | 0 / 0k | 0/0 · 0 | 0 (0) | 32.5 |
| Cockpit idle | nostage | 60.0 | 18.2 | 0 | 4.8 | 2.5 | 7.8 | 9.1 (6.4) | - | - | 2/2 · 0 | 0 (0) | 26.7 |
| Cockpit idle | noisland | 60.0 | 18.1 | 0 | 5.1 | 2.3 | 7.6 | 16.1 (6.5) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.5 |
| Cockpit idle | nonotif | 60.0 | 18.1 | 0 | 5 | 2.3 | 7.5 | 8.3 (6.3) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.3 |
| Cockpit idle | noblobs | 60.0 | 18.1 | 0 | 4.9 | 2.1 | 7.2 | 19.3 (6.8) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 34.4 |
