Label: baseline · 2026-11-05T13:53:44.425Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 66%; discharging; (no estimate) present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cockpit idle | none | 49.4 | 33.4 | 159 | 40.1 | 56.3 | 97.1 | 98.7 (15.4) | 49.5 | 214 / 913k | 32/32 · 5 | 0 (0) | 31.7 |
| Cockpit idle | glass=solid | 60.0 | 17.6 | 0 | 23.3 | 42.1 | 65.9 | 84.5 (14.6) | 60 | 214 / 913k | 24/24 · 0 | 0 (0) | 33.4 |
| Cockpit idle | noblur | 52.8 | 33.3 | 108 | 41.9 | 58.1 | 100.4 | 97.9 (9.1) | 52.8 | 214 / 913k | 26/26 · 5 | 0 (0) | 35.4 |
| Cockpit idle | nostage | 59.8 | 17.1 | 4 | 7.5 | 6.3 | 14.3 | 52.9 (11.9) | - | - | 32/32 · 5 | 0 (0) | 14.5 |
| Cockpit idle | noisland | 49.4 | 33.4 | 159 | 40.9 | 58.1 | 99.4 | 98.8 (3.1) | 49.4 | 214 / 913k | 32/32 · 5 | 0 (0) | 31.5 |
| Cockpit idle | nonotif | 49.6 | 33.4 | 156 | 40.5 | 58.7 | 99.6 | 98.9 (12.3) | 49.7 | 214 / 913k | 32/32 · 5 | 0 (0) | 30.6 |
| Cockpit idle | noblobs | 49.9 | 33.4 | 151 | 40.8 | 58.8 | 100 | 98.8 (12.3) | 49.9 | 214 / 913k | 32/32 · 5 | 0 (0) | 37.3 |
| Signature lab idle | none | 58.3 | 17.7 | 25 | 48.2 | 70.6 | 119.2 | 98.7 (12.3) | 58.3 | 214 / 917k | 32/42 · 5 | 0 (0) | 36.1 |
| Signature lab idle | glass=solid | 60.0 | 17.7 | 0 | 22 | 44.2 | 66.6 | 84.1 (12.1) | 60 | 214 / 917k | 25/30 · 0 | 0 (0) | 36.6 |
| Signature lab idle | noblur | 60.1 | 17.2 | 0 | 43.7 | 58.3 | 102.3 | 84 (10) | 60.1 | 214 / 917k | 26/36 · 5 | 0 (0) | 42.6 |
| Signature lab idle | nostage | 59.8 | 17.8 | 4 | 15.5 | 17.3 | 33.4 | 60.3 (10.3) | - | - | 32/42 · 5 | 0 (0) | 14.5 |
| Signature lab idle | noisland | 59.9 | 17.7 | 2 | 49.9 | 72.9 | 123.2 | 98.7 (8.4) | 59.9 | 214 / 917k | 32/42 · 5 | 0 (0) | 34.2 |
| Signature lab idle | nonotif | 60.0 | 17.5 | 0 | 45.9 | 65.5 | 111.7 | 92.3 (12.4) | 60 | 214 / 917k | 32/42 · 5 | 0 (0) | 32.4 |
| Signature lab idle | noblobs | 60.1 | 17.1 | 0 | 49.5 | 72.1 | 121.9 | 98.8 (11.4) | 60.1 | 214 / 917k | 32/42 · 5 | 0 (0) | 35.9 |
| Signature lab, knock | none | 53.5 | 33.3 | 84 | 41.1 | 62.5 | 103.9 | 98.7 (12.4) | 53.6 | 234 / 931k | 34/44 · 6 | 1 (202) | 39.9 |
| Notification card animating | none | 48.4 | 33.4 | 146 | 42.1 | 59 | 102 | 98.6 (12.4) | 48.4 | 214 / 912k | 32/32 · 5 | 5 (224) | 39.8 |
| Ignition intro + nano flip | none | 41.2 | 34.8 | 24 | 34.8 | 34.1 | 70.3 | 96.1 (12.4) | 40.8 | 322 / 802k | 32/32 · 6 | 8 (207) | 51.5 |
| Landing page scroll | none | 60.0 | 18.0 | 0 | 2 | 1.7 | 3.8 | 80.3 (12.4) | 50.4 | 72 / 24k | 0/6 · 0 | 0 (0) | 22.7 |
| Cockpit idle (dev server) | none | 49.2 | 33.4 | 162 | 44.4 | 58.1 | 103.5 | 98.7 (23.5) | 49.2 | 214 / 912k | 32/32 · 5 | 0 (0) | 62.8 |
