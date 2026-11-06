Label: final-battery · 2026-11-06T10:55:55.431Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 51%; discharging; 7:03 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit, turntable turning | none | 60.0 | 18.3 | 0 | 4.9 | 3.4 | 8.9 | 24.9 (17.2) | 2.1 | 218 / 914k | 2/2 · 0 | 0 (0) | 29.7 |
| Cockpit idle | none | 60.0 | 17.9 | 0 | 3.9 | 2.1 | 6.5 | 10.9 (6.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 25.3 |
| Signature lab idle | none | 60.0 | 18.5 | 0 | 7.7 | 6.3 | 14.6 | 31.8 (6.8) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 27.6 |
| Signature lab, knock | none | 60.1 | 18.6 | 0 | 21.6 | 23.7 | 45.9 | 67 (6) | 30 | 238 / 931k | 2/2 · 0 | 0 (0) | 33.8 |
| Notification card animating | none | 60.0 | 18.4 | 0 | 13.4 | 14.7 | 28.9 | 59.1 (8.3) | 24.3 | 218 / 914k | 2/2 · 0 | 0 (0) | 32.3 |
| Ignition intro + nano flip | none | 54.5 | 33.3 | 39 | 34.5 | 30.8 | 66.8 | 87.5 (8.6) | 52.1 | 331 / 856k | 2/2 · 0 | 3 (149) | 45.3 |
| Landing page scroll | none | 60.0 | 18.6 | 0 | 31.6 | 31.3 | 63.9 | 80.9 (8.3) | 60 | 63 / 18k | 1/6 · 1 | 0 (0) | 26.2 |
| Interacting (tabs, hover) | none | 59.4 | 18.6 | 6 | 34.9 | 25.9 | 63.6 | 73.1 (8.8) | 55.8 | 218 / 915k | 2/2 · 0 | 1 (64) | 29.4 |
| Cockpit, turntable turning · quality=high | quality=high | 60.1 | 18.6 | 0 | 24.5 | 21.3 | 46.8 | 71.9 (8.8) | 30 | 218 / 912k | 2/2 · 0 | 0 (0) | 28.7 |
