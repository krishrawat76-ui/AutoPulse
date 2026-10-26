# TorqueTwin v4: notes for running the dashboard

## Launch intro

- The landing's "Open the dashboard" link opens `/dashboard?intro=1`.
- **The full intro plays once per browser tab.** That's about 5.8 s: headlights, roll-in, beauty pass, scan, then the
  cockpit.
- After that, the same tab plays the short intro instead: the headlights over the x-ray car, then the cockpit, in
  about 1.8 s.
- The tab remembers this in `sessionStorage` (`tt-intro-played`), so a new tab or window plays the full intro again.
- Two URLs force a version, for testing and for the demo laptop:

  | URL | Plays |
  |---|---|
  | `/dashboard?intro=full` | the full intro, even if it has already played in this tab |
  | `/dashboard?intro=short` | the short intro |

- A click, Esc, Space or Enter skips to the cockpit.
- With "reduce motion" on in the operating system, the cockpit fades straight in, whatever the URL says.
- `/dashboard` without the parameter plays no intro.

To record the intro and check every frame (black shapes, the beats, the x-ray car under the headlights), from
`frontend/` with the dev server running:

```
node e2e/intro-record.mjs <out dir> full dark      # or: short, light
node e2e/intro-frames.mjs <out dir> dark full 2    # one still per beat, at DPR 2
```

## Spec 5C §1: the sound icon
The top bar's sound icon only muted the launch intro's engine sound (`intro/sound.js`, `localStorage['ap-sound']`).
It never controlled Stethoscope (which has its own Listen button), and the dashboard has no alarm chimes. The icon
is gone and the intro sound now defaults to off: it plays only if `ap-sound` is `'on'`.
