# Spec 5H: the notification card (5C §5 and §6, with the peek rules)

Branch `spec-5h-notifications`, cut from `spec-5c` (PR #1 into `main` was still open). Frontend only. The spec is
[`TORQUETWIN_V5C_TOPBAR_ISLANDS_NOTIFICATIONS.md`](TORQUETWIN_V5C_TOPBAR_ISLANDS_NOTIFICATIONS.md); the peek rules below **replace** §5d's
"critical and moderate stay pinned until acknowledged".

## What it does

The full-width alarm banner is gone (no row, no layout shift). The bell opens a card that grows out of it. The look and motion follow the
iPad notification (`ref-5h-01-ipad-enter.png`, `-02-ipad-exit.png`, `-03-ipad-hold.png`; ours before the redo: `ref-5h-04-ours-now.png`), in our palette.

- **Look:** frosted glass. `backdrop-filter: blur(24px) saturate(1.4)` over about 55 % of the page colour, a faint tint of the alarm's colour,
  a 1 px light inner edge, a hairline outside it, a 22 px radius and a soft large shadow. The page shows through; both themes.
- **Compact (default), like iOS:** severity icon, bold title (`Low tyre · front-left`), one line of action text (`Inflate at the next stop.`) and the
  time (`now`, then `1 min`…) at the right, with the `+N` chip under it. No buttons. 320–440 px wide, about 60 px high.
- **Expanded** (hover, focus, click, or opened from the bell): Acknowledge and Guidance appear below, growing only downward in 180 ms (the surface
  scales; the text is never stretched). Critical alarms open expanded.
- **The container morphs between the bell button and the card** (like the Dynamic Island), in both directions. At the bell it is the button's own
  box and shape (a 34 px circle); on the way in its width and height grow separately into the card's wide rounded rectangle (22 px radius) while it
  travels; on the way out it shrinks back into that circle. Its corner radius is corrected for the stretch at every frame, so a stretched surface never
  smears, and the text is clipped to the container's box, so it is revealed by the growing container and never pokes out of it (`morph()` in `motion.js`).
  Close-ups: `notify-morph-in-*` (0, 20, 40, 60, 90, 120, 160, 200 ms) and `notify-morph-out-*` (240–450 ms).
- **Enter, 450 ms:** from the button, down and across to the top centre of the *page* (centred from the page's left edge, not the window's) along one
  curve (a quadratic Bézier whose control point is straight below the bell, so it leaves going down and arrives going across).
  `cubic-bezier(.25, .45, .65, 1)`: a gentle ease-out whose speed falls at every step from the first frame and is still moving in the last fifth, no
  bounce. The container is there from the first frame (75 % opaque, 4 px soft, fully opaque and sharp within about 45 ms) so it reads as the button
  turning into the card; the blur clears faster than it grows; the text sharpens last (from 120 ms, 6 px blur over 200 ms).
- **Exit, 450 ms: the enter played backwards.** It shrinks to .9 and lifts about 10 px while it starts to fade (first 135 ms, when it has barely moved), then
  morphs back into the bell button along the same curve, slowest at the card and quickening gradually, never faster than the enter's first moments; the
  glass stays visible until it lands on the button and blurs only as it nears it (no blur-out in place); then the badge pulses once (1 → 1.15 → 1, 200 ms).
  (It was 250 ms. A slower start and a gentler top speed over the same 600 px need more time; the duration is `EXIT_MS` in `motion.js`.)
- **Speed.** The card is moved by distance along that curve (`arcPath` in `motion.js`), not by Bézier parameter, so its speed on screen is the easing's
  speed. Moving by the Bézier parameter made it pick up speed for the first 60 ms (22 → 60 → 0 px per 15 ms) before slowing, which did not feel like
  fast-to-slow. Now, in px per 15 ms (about 600 px of travel): **enter** 34 at the start, 26 at 150 ms, 11 at 350 ms, 1 at the end (it was 85 → 0 with a
  standing-still last quarter); **exit** 1 at the card, rising steadily to 35 at the bell (it was 1 → 32 per 8 ms, i.e. about 4 px/ms against 2.3 now).
  Tests assert that the enter's speed never rises and the exit's never falls, and that the exit is never quicker than the enter's start.
- **Why three layers:** the card only moves (`transform`); the glass and the text animate their own opacity and blur. A filter or an opacity below 1
  on an ancestor stops its descendants' backdrop blur from seeing the page, so the glass would go flat during the animation.
- **Several alarms:** the worst one and a `+N` chip. The chip opens the others as compact rows, each with its own Acknowledge. The bell badge counts
  what is still open (acknowledged ones drop out) in the worst one's colour.

## When it shows, and for how long

The times are in **one table**, `PEEK` in `src/lib/notify.js`:

| Severity | Peek |
|---|---|
| Advisory | 2.5 s |
| Warning | 3.5 s |
| Moderate | 4.5 s |
| Critical | 5 s |

A long alarm text adds 25 ms per character beyond 30, at most 0.5 s (`PEEK_TEXT`), and nothing passes `PEEK_CAP` = 5 s.

- **Announces** when an alarm is new or its severity rises (warning → critical re-announces with the new time). The same alarm repeating does not.
  A new alarm *below* the worst open one does not announce; the bell count and the `+N` chip change quietly.
- **Hover or focus pauses** the timer; it resumes from where it stopped. At the end the card folds into the bell.
- **Pinned** (stays until you close it) when opened from the bell, or when you click the card. Closed by the bell, Esc, a click away, or
  Acknowledge on the main alarm (which folds it; Acknowledge on a row only removes that row).
- **A critical alarm still unacknowledged 60 s after it was announced peeks once more** (`REPEAT_AFTER`), then never again.
- An alarm that has been gone for 5 s is forgotten (`FORGET_AFTER`): if it comes back it is new again, and its old acknowledgement is dropped
  (`lib/acks.js` `forget`; before this an acknowledged alarm stayed acknowledged for the whole session).
- Bell click: closes the card if it is showing; otherwise opens it, pinned, expanded, with the list open when several alarms are open.
  With nothing open it shows a small "No open alarms" card (so the bell is never dead).

## Focus, keys, roles

The card **never takes focus when it appears**. Clicking the bell moves focus into it; Tab from the bell reaches its buttons (it sits right
after the bell in the DOM). Esc, or any close while focus is inside it, puts focus back on the bell. Critical cards are `role="alert"`, the
rest `role="status"`; the bell has `aria-expanded` and `aria-controls`. Reduced motion: a 120 ms fade. `?nonotif`: no animation.

## §6: the Diagnosis card

Its Acknowledge / Guidance pair is hidden only while the notification card is showing the same alarm (as its main one or as a list row), and
shows again as soon as the card has folded (`useCardShows` in `components/notify/alarms.js`).

## §3 fixes in this step

The blur strip's left edge is the rail's measured right edge (`--rail-edge`, 80 px at both test sizes; it was a hard-coded 92) and its height
ends exactly at the bar's bottom (`--topbar-h`, 56 px; the extra 8 px is gone). The page's left edge is `--page-left`. All three are published
by `TopBlur.jsx`. At 1280 × 800 the logo, six nav icons, the two tools and `v4` do not overlap (0 overlaps, nav does not scroll, last item ends
1 px above the rail's bottom); `5h-rail-1280x800-*.png`.

## Deviations from the spec, and things to know

- **One width in both sizes** (it fits the content, 320–440 px; the buttons need about 290), so opening it only grows it downward and nothing
  inside it moves sideways: that is what keeps the layout-shift counter at exactly 0, including on hover. One CSS rule: `.nt-card { min-width }`.
- **No chevron.** The iPad card has none and the brief says no buttons when compact. The title area is the keyboard control (`role="button"`,
  `aria-expanded`, Enter or Space); the `+N` chip is the only button in the compact card.
- **Esc always folds the card**, critical included (the old "Esc only collapses a critical one to compact" went with the pinned rule).
- **Click on the card pins it** (spec: only warning/advisory did, and critical/moderate were pinned anyway).
- **The first action is no longer always on screen.** Cockpit's recommendation tile (`Overview.jsx`) lists only what comes *after* the first
  action, because the banner used to show that first action all the time. The card now shows it for 2.5–5 s, then it is in the card (via the bell).
  Not changed here; say if the tile should carry the first action again.

## What still differs from the iPad strips

- **Direction.** The iPad card enters from the left edge and slides right; ours leaves the bell (top right) and slides left. By design.
- **Start shape.** The iPad's first visible frame is already a wide card at about .55 scale. Ours starts as the bell button's own circle and stretches into the card (the brief).
- **Pace.** The iPad strip is about 20 fps and lands in 4–5 frames (roughly 250 ms); ours takes 450 ms to settle and glides to rest (the brief).
- **Exit.** The iPad card shrinks to about .9, drifts slightly and is gone in two frames, with no travel. Ours takes 450 ms, slow then quicker, and ends in the bell (the brief).
- **Shape.** The iPad card is a taller, almost fully round pill (about 75 px high, 740 wide). Ours is about 60 px high, 320–440 wide, 22 px radius (the brief).
- **Icon.** A round photo with an app badge versus a severity shape in a rounded square (the shape and number carry the severity, not colour alone).
- **Contrast of the glass.** The iPad sits on a bright, busy wallpaper, so the blur is obvious. Our page is calm (near black in dark), so the glass reads
  mostly through the rim, the tint, the shadow and whatever is behind it (the `Engine Healthy` pill shows through in the stills). In the dark theme the
  first frames (60–120 ms) are still faint next to the iPad's, though now visible.
- **Text.** The iPad's text is already readable (soft) in the early frames; ours appears from 120 ms and is sharp by 320 ms.

## Dev hooks, checks, files

`window.__notify(severity, title, action)` injects an alarm (same title, higher severity = escalation); `__notify.reset()`, `.close()`, `.state()`,
`.remaining()`. `window.__notifySeek(ms)` pauses the card's animations at `ms` (and holds its timer); `__notifySeek(null)` lets go. Dev builds, or any
build with `?debug`.

- `tests/notify.test.js` (controller, fake clock: the table, caps, pause/resume, escalation, pin, bell, 60 s repeat, forgetting) and
  `tests/notifyMotion.test.js` (450 / 250 ms, scale .12, blur, no overshoot, the path).
- `e2e/notify-check.mjs`: real-time peeks (advisory 2.49 s, warning 3.85 s, critical 4.98 s), hover pause, hints over the card (a click on a hover hint is not a click away), focus, Esc, the list, roles, layout
  shift, reduced motion, `?nonotif`, the Diagnosis pair. `e2e/mock-live.mjs` stands in for the live socket (no Python stack needed).
- `e2e/notify-demo.mjs` records `notify-demo-dark.mp4` (about 48 s: peek, hover pause, bell, escalation, four alarms, the list, Acknowledge).
- `e2e/5c-strips.mjs` and `e2e/5h-shots.mjs` made the images in this folder: `notify-enter-*`, `notify-exit-*`, `notify-compare-{enter,exit}-*` (ours over the iPad strips), `island-{rpm,state,dev}-*`, and
  `5h-{critical,list,folded,compact}-{1440x900,1280x800}-{dark,light}`, `5h-diagnosis-{card,folded}-*`, `5h-rail-*`.
- Not tested here: Safari, and the intro hand-off with the card (nothing changed in its logic: `ignOn` still holds the card back until the HUD ends).
