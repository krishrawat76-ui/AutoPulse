Label: step2b · 2026-11-05T19:32:45.411Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 50%; discharging; 8:33 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Signature lab idle | none | 59.7 | 17.0 | 5 | 16.3 | 16.7 | 33.4 | 65.4 (4.8) | 0 | 0 / 0k | 32/42 · 5 | 0 (0) | 37.4 |
| Signature lab idle | glass=solid | 60.0 | 17.1 | 0 | 7.1 | 6.3 | 13.5 | 39.7 (5.8) | 0 | 0 / 0k | 25/30 · 0 | 0 (0) | 35.5 |
| Signature lab idle | noblur | 59.7 | 17.0 | 5 | 15.5 | 13.3 | 29 | 39.4 (2.5) | 0 | 0 / 0k | 26/36 · 5 | 0 (0) | 38 |
| Signature lab idle | nostage | 59.8 | 16.8 | 4 | 15.3 | 17.1 | 32.8 | 62.4 (3) | - | - | 32/42 · 5 | 0 (0) | 17.9 |
| Signature lab idle | noisland | 59.9 | 17.6 | 2 | 15.3 | 16.7 | 32.3 | 63.7 (5.4) | 0 | 0 / 0k | 32/42 · 5 | 0 (0) | 35.3 |
| Signature lab idle | nonotif | 59.9 | 17.7 | 3 | 14.8 | 16.2 | 31.2 | 62.9 (3.9) | 0 | 0 / 0k | 32/42 · 5 | 0 (0) | 36.6 |
| Signature lab idle | noblobs | 59.8 | 18.0 | 4 | 15.1 | 15.6 | 31 | 63.5 (2.4) | 0 | 0 / 0k | 32/42 · 5 | 0 (0) | 34.8 |
| Signature lab, knock | none | 60.1 | 17.2 | 0 | 27.5 | 39.6 | 67.6 | 73.7 (3.6) | 30.1 | 234 / 931k | 34/44 · 6 | 0 (0) | 41 |
| Notification card animating | none | 54.4 | 18.3 | 15 | 1.7 | 2.1 | 3.8 | 81.7 (9.1) | 35.8 | 214 / 912k | 32/32 · 5 | 4 (112) | 30 |
| Ignition intro + nano flip | none | 52.1 | 33.4 | 31 | 36 | 33.9 | 71.7 | 89.3 (15.1) | 49.4 | 329 / 834k | 32/32 · 6 | 6 (172) | 31.3 |
| Landing page scroll | none | 60.0 | 17.5 | 0 | 28.6 | 27.3 | 57.3 | 83 (9.4) | 60 | 63 / 18k | 1/6 · 1 | 0 (0) | 26.6 |
| Cockpit idle · nostage | nostage | 59.7 | 17.4 | 6 | 6.6 | 5.5 | 12.4 | 54.2 (9.8) | - | - | 32/32 · 5 | 0 (0) | 12.4 |
| Cockpit idle · nostage · no overlay | nostage | - | - | - | 3.8 | 2.3 | 6.6 | 62.5 (2.9) | - | - | - | - | - |
| Cockpit idle · nostage&noanim | nostage&noanim | 59.9 | 18.6 | 1 | 8.1 | 5.9 | 14.4 | 56.7 (3.1) | - | - | 32/32 · 5 | 0 (0) | 15 |
| Cockpit idle · nostage&noglass | nostage&noglass | 60.0 | 18.6 | 0 | 4.6 | 2.1 | 7.4 | 10.3 (3.4) | - | - | 0/0 · 0 | 0 (0) | 18.3 |
| Cockpit idle · nostage&refract | nostage&refract | 60.0 | 18.6 | 1 | 8.3 | 6.3 | 15 | 54.9 (0.9) | - | - | 32/32 · 5 | 0 (0) | 13.8 |
| Cockpit idle · nostage&noanim&noglass | nostage&noanim&noglass | 60.0 | 17.9 | 0 | 5.1 | 2.2 | 7.9 | 6.9 (3.8) | - | - | 0/0 · 0 | 0 (0) | 18.3 |
| Cockpit idle · baseline · no overlay | none | - | - | - | 3.9 | 2.4 | 6.5 | 61 (0.9) | - | - | - | - | - |
| Notification card animating · refract | refract | 57.5 | 18.6 | 25 | 35.3 | 46.9 | 82.8 | 83 (5.9) | 38.9 | 214 / 912k | 32/32 · 5 | 4 (112) | 30.1 |
| Notification card animating · nonotif | nonotif | 58.4 | 18.6 | 25 | 33.5 | 45.2 | 79.2 | 83.7 (8.5) | 39.6 | 214 / 912k | 32/32 · 5 | 0 (0) | 34.1 |
| Signature lab, knock · refract | refract | 59.5 | 18.6 | 1 | 27.5 | 39.7 | 67.7 | 75.3 (9) | 29.7 | 234 / 931k | 34/44 · 6 | 0 (0) | 30.3 |
