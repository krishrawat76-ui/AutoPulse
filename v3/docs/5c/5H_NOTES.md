# Spec 5H: the notification card (5C §5 and §6, with the peek rules)

Branch `spec-5h-notifications`, cut from `spec-5c` (PR #1 into `main` was still open). Frontend only. The spec is
[`TORQUETWIN_V5C_TOPBAR_ISLANDS_NOTIFICATIONS.md`](TORQUETWIN_V5C_TOPBAR_ISLANDS_NOTIFICATIONS.md); the peek rules below **replace** §5d's
"critical and moderate stay pinned until acknowledged".

## What it does

The full-width alarm banner is gone (no row, no layout shift). The bell opens a card that grows out of it:

- **Enter, 450 ms:** from the bell's centre (scale .12, blur 12 px, round) along a smooth curve to the top centre of the *page*
  (centred from the page's left edge, not the window's), just under the bar. Strong ease-out `cubic-bezier(.22, 1, .36, 1)`, no overshoot.
  The text sharpens last (from 120 ms, 6 px blur over 200 ms).
- **Exit, 250 ms:** the same path backwards into the bell (`cubic-bezier(.4, 0, 1, 1)`), then the badge pulses once (1 → 1.15 → 1, 200 ms).
- **Sizes:** compact (one line, 40 px, title + `+N` chip + chevron) and expanded (action line, Acknowledge, Guidance). It grows only downward
  in 180 ms; the surface scales, the text is never stretched. Critical alarms open expanded; others compact, expanding on hover, focus or click.
- **Several alarms:** the worst one, and a `+N` chip. The chip opens the others as compact rows, each with its own Acknowledge.
  The bell badge counts what is still open (acknowledged ones drop out) in the worst one's colour.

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

- **Compact is 300 px wide at least** (spec: 220). The card has one width in both sizes, so opening it only grows it downward and nothing
  inside it moves sideways (that is what keeps the layout-shift counter at exactly 0, including on hover). One CSS line: `.nt-card { min-width }`.
- **Esc always folds the card**, critical included (the old "Esc only collapses a critical one to compact" went with the pinned rule).
- **Click on the card pins it** (spec: only warning/advisory did, and critical/moderate were pinned anyway).
- **The first action is no longer always on screen.** Cockpit's recommendation tile (`Overview.jsx`) lists only what comes *after* the first
  action, because the banner used to show that first action all the time. The card now shows it for 2.5–5 s, then it is in the card (via the bell).
  Not changed here; say if the tile should carry the first action again.
- **Frosted glass is not used on the card.** The enter animates a blur filter on the card, and an element with a filter does not backdrop-blur
  what is behind it, so a glass card would pop when the filter ends. (Reasoned, not tried.) It is a solid-ish surface: a 9 % severity tint over the page colour.

## Dev hooks, checks, files

`window.__notify(severity, title, action)` injects an alarm (same title, higher severity = escalation); `__notify.reset()`, `.close()`, `.state()`,
`.remaining()`. `window.__notifySeek(ms)` pauses the card's animations at `ms` (and holds its timer); `__notifySeek(null)` lets go. Dev builds, or any
build with `?debug`.

- `tests/notify.test.js` (controller, fake clock: the table, caps, pause/resume, escalation, pin, bell, 60 s repeat, forgetting) and
  `tests/notifyMotion.test.js` (450 / 250 ms, scale .12, blur, no overshoot, the path).
- `e2e/notify-check.mjs`: real-time peeks (advisory 2.49 s, warning 3.85 s, critical 4.98 s), hover pause, hints over the card (a click on a hover hint is not a click away), focus, Esc, the list, roles, layout
  shift, reduced motion, `?nonotif`, the Diagnosis pair. `e2e/mock-live.mjs` stands in for the live socket (no Python stack needed).
- `e2e/notify-demo.mjs` records `notify-demo-dark.mp4` (48 s: peek, hover pause, bell, escalation, four alarms, the list, Acknowledge).
- `e2e/5c-strips.mjs` and `e2e/5h-shots.mjs` made the images in this folder: `notify-enter-*`, `notify-exit-*`, `island-{rpm,state,dev}-*`, and
  `5h-{critical,list,folded,compact}-{1440x900,1280x800}-{dark,light}`, `5h-diagnosis-{card,folded}-*`, `5h-rail-*`.
- Not tested here: Safari, and the intro hand-off with the card (nothing changed in its logic: `ignOn` still holds the card back until the HUD ends).
