Label: step5-lab · 2026-11-06T10:37:47.791Z · Now drawing from 'Battery Power' -InternalBattery-0 (id=22806627) 53%; discharging; 7:33 remaining present: true · 15 s per run, 20 s pause · 1440×900 @2x · ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)

| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Signature lab idle · baseline | none | 60.1 | 18.3 | 0 | 8.5 | 6.1 | 15.5 | 32.8 (0) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 27.7 |
| Signature lab idle · nopins | nopins | 60.1 | 18.4 | 0 | 8.3 | 5.8 | 14.9 | 36.7 (6.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 31.9 |
| Signature lab idle · quality=high | quality=high | 60.0 | 18.4 | 0 | 7.7 | 6.5 | 14.6 | 26.1 (5.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 33.4 |
| Signature lab idle · baseline | none | 60.1 | 18.3 | 0 | 7.8 | 6.5 | 14.9 | 31.1 (7.1) | 0 | 0 / 0k | 2/2 · 0 | 0 (0) | 28.2 |
