# Spec 5C: Top bar, sidebar, progressive blur, island pills, notification card

Frontend only. Read `TORQUETWIN_V4_00_MASTER.md` first (backend contract, read-only lists, test rules). No backend
change; never push. Spec 5B's declutter (Part C) is a sibling of this one: where they touch, §6 says who wins.

**Safari policy (Krish, 27 Oct):** assume Safari behaves like Chrome. Use normal `backdrop-filter`, frosted surfaces,
blur and springs as designed, with no preventive fallbacks. Only if a Safari problem shows up do we add one, and only
the one that's needed. Each effect below has a **kill-switch URL flag** so a problem can be isolated in seconds
(`?noblur` for the progressive blur, `?noisland` for the pill morph, `?nonotif` for the notification animation).

---

## 0. References (in `docs/5c-reference/`, names fixed)

Krish is saving these into `docs/5c-reference/` under exactly these names. **Open every one before starting.** For
videos, also use the frame strips (the `b`/`c` files), which show the motion frame by frame.

| File | What it is | Used for |
|---|---|---|
| `ref-5c-01-ios-banner.mov` | iPhone recording of an iOS notification banner entering and leaving | §5 notification motion |
| `ref-5c-01b-ios-banner-enter-frames.png` | Frame strip of the entrance, about 20 fps | §5 |
| `ref-5c-01c-ios-banner-exit-frames.png` | Frame strip of the hold and exit | §5 |
| `ref-5c-02-dynamic-island.mp4` | iPhone Dynamic Island (media player) expanding and collapsing | §4 pill motion |
| `ref-5c-02b-island-frames.png` | Frame strip of the island expand and collapse, 5 fps | §4 |
| `ref-5c-03-progressive-blur.png` | iOS Library header: blur strongest at the top edge, fading to nothing | §3 progressive blur |
| `ref-5c-04-topbar-current.png` | Current top bar with the full-width alarm banner | §1, §5 |
| `ref-5c-05-sidebar-current.png` | Current left sidebar | §1 |
| `ref-5c-06-header-pills-current.png` | Current header pills (`Warm engine · 1,800–2,600 rpm`, `2,458 rpm`) | §4 |
| `ref-5c-07-kpi-tiles-current.png` | Current Engine speed and Deviation tiles with sparklines | §4 (their content moves into the pills) |

**What to take from the iPhone references: the motion and feel only.** Don't copy Apple's artwork, icons, colours or
type. Our surfaces, fonts and colours are ours.

---

## 1. Reorganise the top bar and the sidebar

### 1a. Top bar: after
Left to right, right-aligned group:

`Stethoscope` · `Help / AI` · **`Notifications`** · `Print`

- **Remove the sound icon completely.** Before deleting, grep what it controlled. If it only muted the Stethoscope
  audio, remove it (Stethoscope has its own `Listen` button). If it also muted alarm chimes, delete the toggle and
  make chimes default to **off**. Report which.
- **Remove the theme toggle and the vehicle-link icon from the top bar** (they move to the sidebar, §1b).
- The new **Notifications** icon (bell, with a count badge and a severity dot) sits **between Help/AI and Print**. It
  is the origin of the notification card (§5).
- Keep the left breadcrumb (`AutoPulse › Signature lab`) and the header pills (§4).

### 1b. Sidebar: bottom group
Above the `v4` label, top to bottom:
1. **Vehicle link** (the antenna icon with its status dot). The dot stays and still shows connected/offline. Its
   popover opens to the **right** of the sidebar.
2. **Light / dark toggle.** Same icon size and hit area as the other sidebar icons. Hover label `Light` or `Dark`
   (whichever it will switch to).
3. `v4`.

Both icons get the same hover label style as the existing sidebar icons. Nothing else in the sidebar changes. Check at
1280 × 800 that the six nav icons plus these two don't collide (the nav group may scroll if it ever needs to).

---

## 2. Check before you build
- Find the top bar, sidebar, header pills and banner components and how they're laid out (flex, grid, absolute).
- Check whether the project already has a motion library (`framer-motion` / `motion`). If yes, use its layout
  animations. If no, **don't add a dependency**: use the Web Animations API with FLIP, and generate spring curves as
  CSS `linear()` easing. Report which.

---

## 3. Progressive blur under the top bar

Reference: `ref-5c-03-progressive-blur.png`. Blur is **strongest at the top edge** and fades smoothly to nothing at
the bottom of the strip, so content scrolling or animating beneath dissolves instead of being cut off.

- **Strip:** `position: fixed; top: 0; left: <sidebar width>; right: 0;` with height = the **bottom edge of the top
  bar** (read it from a CSS variable `--topbar-h`, so it follows the real size). `pointer-events: none`. It sits
  above the page content and the canvas and **below** the top bar's controls, the pills, popovers and the
  notification card.
- **Six layers, equal bands** ("equidistant"): each layer is the full strip with its own `backdrop-filter: blur()` and
  `mask-image: linear-gradient(...)` revealing only its band. Blur radii from top band to bottom band:
  `16px, 8px, 4px, 2px, 1px, 0.5px`. Each mask fades in and out across neighbouring bands so no seam is visible.
  Include the `-webkit-` prefixes for `backdrop-filter` and `mask-image`.
- **Tint:** one more layer on top of the blur layers, `linear-gradient(to bottom, rgb(var(--bg-rgb) / .45), transparent)`,
  so icons keep their contrast over the bright 3-D view and chart edges. It uses the page background, so it works in
  light and dark.
- It scales with the window width. At the sidebar's right edge it starts cleanly (no blur under the sidebar).
- **Kill switch:** `?noblur` removes the strip.
- **Check:** scroll the Signature lab and Cockpit under it, and watch the 3-D car pass beneath. No hard line at the
  strip's bottom, no visible banding, no flicker.

---

## 4. Island pills (header pills expand like the Dynamic Island)

Reference: `ref-5c-02-dynamic-island.mp4` + `ref-5c-02b-island-frames.png`. What it does, in order:
1. The pill squeezes and its small content blurs out.
2. The container morphs into the larger shape with **one soft overshoot**.
3. The new content blurs in and sharpens.
4. Everything beside it shifts aside during step 2 and returns when it collapses.

### 4a. The pills
The header holds three pills (their current look is `ref-5c-06-header-pills-current.png`):

| Pill (collapsed) | Expanded content |
|---|---|
| `Warm engine · 1,800–2,600 rpm` | One line on what the band means; `Still learning normal at this speed (0 of 10 s)` or the learned status; nothing else |
| `2,458 rpm` | The rpm sparkline (the old "Engine speed" tile: `ref-5c-07-kpi-tiles-current.png`, left) over the last 60 s, with the current value large and the unit small |
| `2.9 / 3.5` **(new pill)** | The deviation sparkline (the old "Deviation" tile, right) over the last 60 s, with the threshold line at 3.5 and the current value large. Pills that were above the line show in the severity colour |

- These sparklines come from the same data the tiles used, so there is no new backend work. **Spec 5B's C2a removes
  the KPI tile strip, and this spec is where their charts live on.**
- Collapsed text is sans, numbers mono (5B C2c). The `Illustrative data` pill is not an island; it stays as is.

### 4b. Behaviour
- **Click or Enter/Space expands. Hover only highlights** (touch has no hover).
- **One open at a time.** Opening another collapses the first. Esc, a click outside, or a second click collapses it.
- **Size is dynamic:** each pill expands to fit its own content (a chart or a sentence), capped by the room available
  and never wider than the window minus the sidebar.
- **Width pushes neighbours; height overlays.** The expanding pill grows **downward as an overlay** above the page, so
  the top bar never gets taller and nothing below jumps. Its **width** change pushes the pills beside it sideways
  along the row. The right-hand icon group stays pinned to the right edge.
- Expanded surface is a **frosted glass** card (same look as today's pills, a little more opaque so charts read).
- Keyboard: the pill is a `button` with `aria-expanded`; the expanded region is labelled by the pill; focus stays
  on the pill, Esc returns focus to it.

### 4c. Motion
- **Container morph:** spring, stiffness 400, damping 29, mass 1 (about 3.5 % overshoot, one visible bounce). This is
  a UI spring. The car intro's "no bounce" rule does not apply here.
- **Neighbours:** a slightly softer spring (stiffness 320, damping 30) starting 30 ms later, so it feels pushed.
- **Content out:** the collapsed text fades and blurs `0 → 6px` over 120 ms. **Content in:** starts at 90 ms, blur
  `8px → 0`, opacity `0 → 1`, over 220 ms, so the content sharpens last.
- Animate `transform`, `opacity`, `filter: blur()` and the layout change via transforms. Don't animate `width`/`height`
  with layout thrashing; use FLIP or the library's layout animation with child scale correction, so text isn't
  stretched during the morph.
- **Reduced motion:** a 120 ms fade, no spring, no blur.
- **Kill switch:** `?noisland` makes the pills open instantly with no morph.

---

## 5. Notification card (grows out of the bell)

This is **not** the same animation as the pills. Reference: `ref-5c-01-ios-banner.mov` +
`ref-5c-01b-…enter-frames.png` + `ref-5c-01c-…exit-frames.png`. It replaces today's full-width alarm banner
(`ref-5c-04-topbar-current.png`), which takes a whole row for one sentence and two buttons.

### 5a. What the reference does
- **Enter:** a tiny blurred pill appears at the top-left of the screen and grows to the full banner in about
  **450 ms**. The blur clears as it grows, and the **text sharpens last**. A strong ease-out, **no bounce**.
- **Hold:** it stays fully sharp.
- **Exit:** it lifts and shrinks back toward where it came from in about **250 ms**, fading out.

### 5b. Our version
- **Origin and target: the bell icon** in the top bar (§1a). The card grows out of the bell and collapses back into it.
  Set `transform-origin` to the bell's centre (computed from its position relative to the card).
- **Placement:** an overlay, top-right-aligned under the top bar. **No layout shift anywhere.** The old banner row is
  deleted, and the page gets its space back.
- **Enter (450 ms):** `transform: scale(.12) → 1` from the bell's centre; `filter: blur(12px) → 0`;
  `opacity: 0 → 1` over the first 40 %; border-radius from fully round to 16 px. Easing
  `cubic-bezier(.22, 1, .36, 1)`. The card's text and buttons start at 120 ms with their own `blur(6px) → 0` over
  200 ms, so the contents sharpen last. **No overshoot.**
- **Exit (250 ms):** the reverse back into the bell, `cubic-bezier(.4, 0, 1, 1)`; the bell's badge pulses once
  (scale 1 → 1.15 → 1, 200 ms) as it lands.
- **Surface:** solid-ish dark card with a 1 px severity-coloured edge on the left and a faint severity tint. Frosted
  glass is allowed (see the Safari policy at the top).

### 5c. Two sizes (dynamic, space-efficient)
- **Compact:** `[icon] Puncture · front-left tyre` and a chevron. Width fits its text (min 220 px, max 360 px), one
  line, 40 px high.
- **Expanded:** the compact row plus the action line (`Slow down. Stop safely.`) and the **Acknowledge** and
  **Guidance** buttons. It grows from the compact size with the same animation family (180 ms, same easing),
  and the card's height changes only downward.
- A new alarm shows as **compact**, then expands on hover, focus or click. A **critical** alarm opens already
  expanded.

### 5d. Stay or leave
| Severity | Behaviour |
|---|---|
| Critical, moderate | **Pinned** until acknowledged. A click on the card only expands or collapses it; it never dismisses. |
| Warning, advisory | **Peeks 5 s**, then collapses into the bell, which keeps the count badge and severity dot. Hovering or focusing pauses the timer. A click **pins** it. |
- Acknowledging collapses the card into the bell. The bell badge counts alarms still open (acknowledged ones drop out).
- **Severity worsens** (for example warning → moderate): the card re-announces (a new enter animation). The same
  alarm repeating does **not** re-announce.
- **Several alarms:** the card shows the worst one and a `+2` chip. Clicking the chip lists the others in the card
  (compact rows), each with its own Acknowledge.
- Clicking the **bell** toggles the card (and the list of all open alarms if none is showing).
- The card has `role="alert"` for critical and `role="status"` for the rest. Esc collapses it back into the bell
  (unless critical and unacknowledged: Esc then only collapses to compact). Focus returns to the bell.
- **No sound** (consistent with the sound icon's removal).
- **Reduced motion:** a 120 ms fade, no scale or blur.
- **Kill switch:** `?nonotif` shows the card with no animation.

---

## 6. Interactions with Spec 5B (who wins)
- **KPI tiles (5B C2a):** still removed. §4 gives their sparklines a home inside the pills.
- **Banner:** gone (replaced by §5). 5B's C2b row for the banner (`Unacknowledged` removal) no longer applies.
- **Duplicate buttons:** the Diagnosis card hides its Acknowledge and Guidance pair **while the notification card is
  showing the same alarm**, and shows it again when the card has collapsed.
- **Header copy:** keep 5B's `Warm engine · 1,800–2,600 rpm`, `2,458 rpm`, `Illustrative data`, `Stethoscope`.
- If 5B isn't merged yet, build §1–5 on top of the current code and keep the changes small so the two merge cleanly.

---

## 7. Checks
- `npm test`, `npm run build`, `e2e/` all pass; pytest unchanged.
- Add dev-only hooks: `window.__island.open('rpm' | 'state' | 'dev')`, `window.__notify(severity, title, action)` and
  `window.__notifySeek(t)` to pause and seek the card's animation.
- **Frame strips** (to `docs/5c/`): the notification entrance at 0, 60, 120, 200, 300, 450 ms and the exit at 0, 80,
  160, 250 ms; a pill expanding at 0, 80, 160, 240, 360 ms (showing the neighbours moving).
- Screenshots at 1280 × 800 and 1440 × 900, both themes: nothing clipped, nothing overlapping, the top blur visible
  with the car passing beneath.
- Confirm: no layout shift (cumulative layout shift 0 while the card and pills animate); only one island open at a time;
  focus order and Esc work; the vehicle-link popover opens to the right of the sidebar; the theme toggle works from
  the sidebar; the sound icon is gone and chimes' default is reported.
- Test in **Chrome and Safari**. If anything looks wrong in Safari (black boxes, a missing blur), use the kill-switch
  flags to isolate it, **report it and stop**; don't redesign.

## 8. Order of work and reporting
1. §1 reorganise (top bar, sidebar).
2. §3 progressive blur.
3. §4 island pills.
4. §5 notification card.
5. Final report: a table of done, partial and not done; the frame strips; a short screen recording of the pills and
   the notification; and which motion approach was used (library or WAAPI).
