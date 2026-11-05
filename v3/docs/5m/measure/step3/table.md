Label: step3 · 2026-11-05T20:51:48.059Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 41%; discharging; 5:54 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 18.6 | 0 | 23.7 | 24.9 | 49.2 | 70.7 (15.4) | 30 | 214 / 912k | 6/6 · 0 | 0 (0) | 31.3 |
| Cockpit idle | none | 60.0 | 18.1 | 0 | 5.7 | 2.4 | 8.3 | 19.3 (6.5) | 0 | 0 / 0k | 6/6 · 0 | 0 (0) | 32.6 |
| Cockpit idle | glass=solid | 60.0 | 18.0 | 0 | 4.7 | 2.9 | 7.8 | 45.9 (6.6) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.4 |
| Cockpit idle | noblur | 60.0 | 18.1 | 0 | 5.4 | 2.3 | 7.9 | 19.3 (6.3) | 0 | 0 / 0k | 4/4 · 0 | 0 (0) | 31.5 |
| Cockpit idle | nostage | 60.0 | 18.1 | 0 | 5.1 | 2.5 | 8.3 | 9.1 (6.5) | - | - | 6/6 · 0 | 0 (0) | 28.5 |
| Cockpit idle | noisland | 60.1 | 17.9 | 0 | 5.3 | 2.3 | 7.8 | 15 (3.5) | 0 | 0 / 0k | 6/6 · 0 | 0 (0) | 28.6 |
| Cockpit idle | nonotif | 60.1 | 17.8 | 0 | 5.3 | 2.3 | 7.8 | 12.5 (6.5) | 0 | 0 / 0k | 6/6 · 0 | 0 (0) | 28.7 |
| Cockpit idle | noblobs | 60.0 | 18.1 | 0 | 5.1 | 2.4 | 7.8 | 17.1 (6.6) | 0 | 0 / 0k | 6/6 · 0 | 0 (0) | 28.7 |
| Signature lab idle | none | 60.0 | 18.5 | 0 | 8.9 | 6.5 | 15.6 | 24.3 (6.4) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 32.3 |
| Signature lab idle | glass=solid | 60.0 | 18.5 | 0 | 8.7 | 6.8 | 15.7 | 33.6 (9.4) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 34.8 |
| Signature lab idle | noblur | 60.0 | 18.4 | 0 | 9 | 6 | 15.2 | 30.9 (6.4) | 0 | 0 / 0k | 0/0 · 0 | 0 (0) | 29.7 |
| Signature lab idle | nostage | 60.0 | 18.3 | 0 | 8.6 | 5.9 | 15.3 | 25.3 (5.5) | - | - | 2/2 · 0 | 0 (0) | 31.1 |
| Signature lab idle | noisland | 60.0 | 18.3 | 0 | 9.1 | 6.1 | 15.6 | 27.7 (6.4) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 31.2 |
| Signature lab idle | nonotif | 60.0 | 18.5 | 0 | 8.8 | 6.2 | 15.2 | 29.7 (6.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 29.7 |
| Signature lab idle | noblobs | 60.0 | 18.5 | 0 | 8.8 | 6.3 | 15.4 | 25.5 (6.3) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 34.7 |
| Signature lab, knock | none | 60.1 | 18.6 | 0 | 25.5 | 21.7 | 48.2 | 68.6 (5.8) | 30 | 234 / 931k | 2/2 · 0 | 0 (0) | 28.5 |
| Notification card animating | none | 60.0 | 18.5 | 0 | 24.7 | 24.9 | 50.4 | 69.7 (6.5) | 41.4 | 214 / 912k | 6/6 · 0 | 0 (0) | 28.2 |
| Ignition intro + nano flip | none | 53.3 | 33.3 | 32 | 33.9 | 30.6 | 66.1 | 86.9 (7) | 50.8 | 328 / 842k | 6/6 · 0 | 5 (177) | 55.6 |
| Landing page scroll | none | 59.9 | 18.6 | 1 | 31.6 | 29.7 | 63.1 | 80 (9.8) | 59.9 | 63 / 18k | 1/6 · 1 | 0 (0) | 22.9 |
| Cockpit idle · nostage | nostage | 60.0 | 18.4 | 0 | 4.7 | 2.5 | 7.7 | 14.1 (8.3) | - | - | 6/6 · 0 | 0 (0) | 25.1 |
| Cockpit idle · nostage&noglass | nostage&noglass | 60.1 | 18.5 | 0 | 4.9 | 2.3 | 7.8 | 6.1 (5.8) | - | - | 0/0 · 0 | 0 (0) | 18.2 |
| Cockpit idle (dev server) | none | 60.0 | 18.2 | 0 | 8.5 | 1.8 | 10.6 | 29.3 (6.6) | 0 | 0 / 0k | 6/6 · 0 | 0 (0) | 62.8 |
