Label: step2 · 2026-11-05T16:31:52.495Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 57%; discharging; (no estimate) present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.1 | 17.5 | 0 | 24.3 | 32.5 | 57.3 | 84.5 (18.8) | 30 | 214 / 912k | 32/32 · 5 | 0 (0) | 29 |
| Cockpit idle | none | 59.7 | 17.4 | 5 | 7.7 | 6.2 | 14.2 | 52.5 (8) | 0 | 0 / 0k | 32/32 · 5 | 0 (0) | 32.2 |
| Cockpit idle | glass=solid | 60.1 | 17.5 | 0 | 4.9 | 3.1 | 8.2 | 46.5 (4.3) | 0 | 0 / 0k | 24/24 · 0 | 0 (0) | 31.3 |
| Cockpit idle | noblur | 59.7 | 17.3 | 5 | 8.7 | 5.9 | 14.8 | 51.7 (0.9) | 0 | 0 / 0k | 26/26 · 5 | 0 (0) | 31.7 |
| Cockpit idle | nostage | 60.0 | 17.3 | 1 | 7.8 | 5.9 | 14.1 | 59.6 (4.6) | - | - | 32/32 · 5 | 0 (0) | 13 |
| Cockpit idle | noisland | 59.8 | 18.0 | 3 | 8.1 | 6.5 | 14.8 | 49.7 (3.8) | 0 | 0 / 0k | 32/32 · 5 | 0 (0) | 33.7 |
| Cockpit idle | nonotif | 59.5 | 18.3 | 8 | 6.9 | 5.9 | 13 | 53 (5) | 0 | 0 / 0k | 32/32 · 5 | 0 (0) | 34.9 |
| Cockpit idle | noblobs | 59.4 | 18.1 | 9 | 8.1 | 6.5 | 14.9 | 53.7 (6.9) | 0 | 0 / 0k | 32/32 · 5 | 0 (0) | 32.3 |
| Signature lab idle | none | 59.9 | 18.1 | 3 | 15.7 | 17 | 32.9 | 63.4 (6.9) | 0 | 0 / 0k | 32/42 · 5 | 0 (0) | 34 |
| Signature lab idle | glass=solid | 59.2 | 18.1 | 1 | 0.4 | 0.4 | 0.8 | 38.5 (7.1) | 0 | 0 / 0k | 25/30 · 0 | 0 (0) | 32.8 |
| Signature lab idle | noblur | 52.0 | 33.3 | 45 | 9.8 | 13.1 | 23 | 75.3 (7.9) | 31 | 214 / 917k | 27/37 · 5 | 0 (0) | 32.6 |
| Signature lab idle | nostage | 53.7 | 17.9 | 2 | 0.4 | 0.5 | 0.9 | 60.5 (77) | - | - | 32/42 · 5 | 0 (0) | 15.6 |
| Signature lab idle | noisland | 32.2 | 50.0 | 216 | 15.4 | 21.5 | 37.1 | 77.6 (6.4) | 30 | 214 / 916k | 32/42 · 5 | 0 (0) | 28.9 |
| Signature lab idle | nonotif | 47.2 | 33.4 | 84 | 0.7 | 1 | 1.7 | 79.3 (15.8) | 32.4 | 214 / 917k | 32/42 · 5 | 0 (0) | 30.2 |
| Signature lab idle | noblobs | 51.1 | 33.4 | 50 | 1.6 | 2.3 | 3.9 | 77.6 (29.7) | 33.4 | 214 / 916k | 32/42 · 5 | 0 (0) | 36.9 |
| Signature lab, knock | none | 29.9 | 33.4 | 26 | 6.1 | 8.9 | 15.1 | 91.3 (11.6) | 20.1 | 234 / 931k | 34/44 · 6 | 1 (118) | 35.9 |
| Notification card animating | none | 34.3 | 49.9 | 42 | 7 | 8.8 | 16.1 | 95.3 (13.4) | 28.2 | 214 / 913k | 35/35 · 7 | 0 (0) | 44.1 |
| Ignition intro + nano flip | none | 52.0 | 33.3 | 31 | 33.7 | 32.3 | 67.5 | 90.6 (9.8) | 49.3 | 330 / 839k | 32/32 · 6 | 6 (176) | 92.2 |
| Landing page scroll | none | 53.8 | 18.2 | 2 | 3.2 | 2.9 | 6.3 | 79.8 (13) | 53.6 | 72 / 26k | 0/6 · 0 | 0 (0) | 26.4 |
| Cockpit idle (dev server) | none | 59.3 | 17.6 | 1 | 5.3 | 3.8 | 9.2 | 68.7 (12.5) | 3.8 | 214 / 913k | 32/32 · 5 | 0 (0) | 62.6 |
