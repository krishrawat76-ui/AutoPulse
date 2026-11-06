# AutoPulse dashboard: design system

For a Claude Code session that has to **design, extend or restyle any dashboard screen** so it matches the rest: the glass surfaces, the Liquid Glass
controls, the notification card, the gradient background, the top bar and rail, and the status language.

**Out of scope (do not touch or copy from here):** the landing page (`index.html`, `src/landing/`, `src/experience/`) and the 3-D car (`src/stage/`: the
model, the camera, the car's floor pool and grid, the intro). The dashboard sits *over* the 3-D canvas; section 12 lists what that implies for the 2-D UI.

Everything below is the state of branch `spec-5h-notifications` (frontend only: `v3/frontend/`). The numbers are the ones in the code; where one is tuned in a single
place, the place is named. Open `v3/docs/5c/`, `5i/`, `5k/` for screenshots and frame strips of the finished result.

---

## 1. Principles

1. **Warm, dark, quiet.** Warm ink on near-black ("night garage"); a cream light theme. Orange is the accent. Nothing is decorative: motion marks a change of state.
2. **Glass over the page.** Cards, the rail, pills and the notification card are translucent, blurred surfaces with a thin light edge. Text always keeps contrast (4.5:1, large 3:1).
3. **Colour means status, never decoration.** Health colour (red, amber, violet) appears only on status elements: dots, rings, the alarm card, the faulty part. Never as a background wash behind cards.
4. **Colour is never alone.** Severity is colour + shape + number (◆1, ▲2, ●4).
5. **One motion family.** Strong ease-out in, a gentle ease-in out, springs only for the pills; no bounce on the notification card; `prefers-reduced-motion` gives a 120 ms fade.
6. **No layout shift from overlays.** Cards, pills and popovers overlay the page; the bar never grows and nothing below jumps (cumulative layout shift 0).
7. **Safari policy:** assume Safari behaves like Chrome for `backdrop-filter`; only add a fallback when a real problem shows up. The one exception is the refracting Liquid Glass (section 9), which is Chromium-only by design.

## 2. Tokens

Defined in `src/styles.css` (`:root` dark, `:root[data-theme="light"]`), re-mapped in `src/v4.css`. Theme is `data-theme` on `<html>` (`src/theme.js`); dark is the default.

### Colour

| Token | Dark | Light |
|---|---|---|
| page `--bg-0` (and `--bg`) | `#0B0B0C` (`--bg-rgb: 11 11 12`) | `#F3EEE4` (`243 238 228`) |
| surfaces `--bg-1` / `--bg-2` / `--bg-3` | `#151413` / `#1D1B19` / `#282522` | `#FBF8F2` / `#EEE8DC` / `#E3DBCB` |
| text `--text-max` / `--text-1` / `--text-2` / `--text-dim` | `#FAF8F4` / `#EEEAE3` / `#C7C0B5` / `#A29B90` | `#14120F` / `#23201B` / `#4A443B` / `#675F53` |
| lines `--rule` / `--rule-strong` | `rgba(255,245,230,.09)` / `.18` | `rgba(35,32,27,.10)` / `.22` |
| glass `--glass`, `--edge`, `--hi` | `rgba(255,250,242,.045)`, `rgba(255,245,230,.09)`, `.08` | `rgba(255,253,248,.55)`, `rgba(255,255,255,.78)`, `.9` |
| soft fills `--soft` / `--softEdge` / `--wash` / `--on` | white `.05` / `.08` / `.06` / `.07` | white `.62` / ink `.08` / ink `.06` / white `.8` |
| accent `--accent` (`--on-accent`) | `#FF6A3D` (`#1A0A04`) | `#C4501E` (`#FFFFFF`) |
| status `--p1` critical / `--p2` warning / `--p3` / `--p4` advisory | `#FF6A3D` / `#E9B35A` / `#E9CF6A` / `#B49CFF` | `#A03C12` / `#8F5E06` / `#7D6400` / `#5F45C9` |
| ok green `--ok` | `#A8D08D` | `#7E9F2F` |
| shadow `--drop` | `rgba(0,0,0,.9)` | `rgba(80,50,20,.38)` |

**Palette names used for the gradient** (dark theme only): **Obsidian Ink `#151311`**, **Velvet Curfew `#4B262F`** (used deepened, `#3A1C24`), **Almond Hearth `#EED3BA`** (used dulled, `#B79E8A`).

### Type
`--sans: 'Geist'`, `--mono: 'Geist Mono'` (loaded from Google Fonts in `dashboard.html`; they fall back to the system UI font). Sentence case everywhere (no uppercase labels). Body 13.5 px / 1.5, letter-spacing −.005em.
Headline `500 clamp(40px, 3.8vw, 56px) / .96`, −.045em. Big number `500 40px`, tabular. Secondary text 12.5 px / 1.45 in `--text-dim`. **Numbers are mono** (`.num`: tabular figures); words are sans.
Labels / eyebrows `500 12.5px`, no tracking.

### Shape and size
Radii: cards and rail **22 px**, pills / buttons / tabs / chips **999 px**, inputs 10 px, small chip 10 px. Rail 64 px wide (92 px column with margins), bar height 56 px,
button 32 px high (lab glass buttons 36 px), header pill 30 px high. Focus ring: `2px solid var(--accent)`, offset 2 px.

### Motion tokens
`--dur-micro: 120ms`, `--dur-state: 240ms`, `--ease: cubic-bezier(.2, 0, 0, 1)`. Page panels rise in on tab switches (`tl-in`). Details per component below.

## 3. Surfaces (glass)

`.glass` / `.panel` (v4.css): `border-radius 22px`, `background var(--glass)`, `border 1px var(--edge)`, `box-shadow inset 0 1px 0 var(--hi), 0 24px 48px -30px var(--drop)`,
`backdrop-filter: blur(22px) saturate(140%)`.

Spec 5M replaced the live blur on cards (see §9, "Performance"). WebKit and `?glass=solid` (`html.glass-solid`, from `lib/engine.js`) used to get a separate **solid glass** (`--glass-solid` + a sheen + an SVG noise on every card); since 5M step 3c they use the same glass as Chrome, minus refraction, because re-drawing that sheen and noise with every live update cost more GPU than the glass. `--glass-solid` / `--tip-solid` remain for tooltips (`.solid-glass`, `term.css`).

`.hpill` (header pills): 30 px, `--soft` fill, `--softEdge` border, `backdrop-filter: blur(12px)`. `.car-panel` (Health check's car window) is deliberately transparent.

## 4. Page background

Layers, back to front (`components/Backdrop.jsx`, `v4.css`): `body` page colour; `.bd-grad` (the gradient, below); the garage light (`.bd-garage`: strip light, cable, cone, a warm floor pool, a vignette; dark theme only,
follows the car); then the fixed 3-D canvas; then the shell. **Light theme: plain cream page, no gradient.** Tabs other than Cockpit and Signature lab: plain `#0B0B0C`.

### The gradient (Cockpit and Signature lab, dark theme)
Obsidian Ink for the top **45 %**, the darker velvet through **75 %**, the dulled almond for the last **25 %**, with **long, eased blends** (Obsidian to velvet over about 34 % of the height centred on 45 %;
velvet to almond over about 25 % centred on 75 %) so no edge shows. One even shade over everything (`--grad-shade: .34`) makes the whole thing darker without changing the relationships.
The layer is `position: absolute; inset: 0` in the fixed `.backdrop`, so **it does not scroll**: cards slide over it.

```css
.bd-grad { --grad-shade: .34; opacity: 0; transition: opacity .6s ease;           /* fades in/out with the tab */
  background:
    linear-gradient(rgba(0,0,0,var(--grad-shade)), rgba(0,0,0,var(--grad-shade))),
    radial-gradient(ellipse 110% 46% at 78% 116%, #B79E8A 0%, rgba(183,158,138,.92) 26%, rgba(183,158,138,.6) 52%, rgba(183,158,138,.24) 78%, rgba(183,158,138,0) 100%),
    radial-gradient(ellipse 80% 34% at 2% 110%, rgba(140,112,108,.62) 0%, rgba(140,112,108,.3) 55%, rgba(140,112,108,0) 100%),
    radial-gradient(ellipse 130% 32% at 24% 62%, #3A1C24 0%, rgba(58,28,36,.85) 40%, rgba(58,28,36,.4) 72%, rgba(58,28,36,0) 100%),
    linear-gradient(#151311 0%, #151311 28%, #181012 34%, #1F1215 39%, #29151B 45%, #33191F 53%, #3A1C24 62%, #3A1C24 65%, #3D2128 71%, #41262C 77%, #482E33 88%, #4F3A3C 100%); }
```
On a page with the gradient (`:root:is([data-page="overview"], [data-page="signatures"]):not([data-theme="light"])`):
`.bd-grad { opacity: 1 }`, the garage vignette is hidden (it would darken the almond), `--text-dim` becomes `#CFC8BD`, and these get a **dark tint** `--ck-card: rgba(21,19,17,.70)` as `background-color`:
`.main .glass:not(.car-panel)`, `.main .panel:not(.car-panel)`, `.main .doorway`, `.main .car-chip`, `.rail`. The almond therefore shows as a warm glow through the cards and at the edges, not as a bright field.

**To give another tab the gradient:** add its `data-page` value to the two `:is(...)` lists in the `5K` block of `v4.css`, then check text contrast at the bottom of that page.
Measured result: body text ≥ 12.5:1 and secondary text ≥ 9:1 over the lightest spots of the Cockpit; all 210 small-text items on the Signature lab at four scroll positions pass 4.5:1 (3:1 large).
Do not place health colour behind cards. Do not put a coloured radial gradient on a card.

## 5. Shell: rail, top bar, progressive blur

- **Rail** (`App.jsx`, `v4.css`): floating glass column, 64 px wide, margin 16 px 12 px 16 px 16 px. Logo (links to the landing page), six nav icons (48 px rows, `lucide-react`, 21 px, stroke 1.6): Cockpit, Health check,
  Live drive, Signature lab, Insights, Evidence. The active tab sits on the rail's **glass switch** (`components/glass/RailLens.jsx`, see §9): the segmented control's lens (46 × 40, a pill), sliding vertically on the library's springs, stretching along the travel; each icon brightens with the share of the lens over it. Up/Down, Home and End move along the rail like the segmented control's arrows; 1–6 still jump; `aria-current` marks the active screen. Reduced motion: a quick fade at the new icon instead of the slide. Tooltips open to the right, `--pop` fill, radius 10. Foot group, top to
  bottom: vehicle link (antenna with a status dot; its drawer opens to the right of the rail), theme toggle (hover label names the theme it switches to), `v4` (opens credits).
- **Top bar** (`.statusbar`, transparent, 56 px): wordmark `AutoPulse` › page title, then the page's **header pills**, then the right group: **Stethoscope · Ask · Notifications bell · Print**. No sound icon, no theme or link icon.
- **Progressive blur** (`components/TopBlur.jsx`): a fixed strip from the rail's edge to the right, exactly as tall as the bar. Six stacked `backdrop-filter` layers (16, 8, 4, 2, 1, 0.5 px, strongest at the top), each masked to its band with overlaps, plus a tint
  `linear-gradient(to bottom, rgb(var(--bg-rgb)/.45), transparent)`. `pointer-events: none`, z-index 15 (bar 20, notification card 30). `?noblur` removes it.
  TopBlur publishes three CSS variables the rest of the UI relies on: `--topbar-h` (the bar's bottom edge), `--rail-edge` (the rail's right edge), `--page-left` (the page area's left edge).
  The page scrolls under the bar by `--topbar-h`.

## 6. Header pills that expand ("islands")

`components/Island.jsx`, content in `components/islands.jsx`. Three pills: engine state (`Warm engine · 1,800–2,600 rpm`), rpm (`2,458 rpm`), deviation (`2.9 / 3.5`); `Illustrative data` is a plain pill.
Click, Enter or Space expands; hover only highlights; one open at a time; Esc or a click away closes; focus stays on the pill (`button`, `aria-expanded`, the card is a labelled region).
Width pushes the neighbours sideways (FLIP); height grows downward as an overlay. **Spring** (`lib/spring.js`): container `stiffness 400, damping 29, mass 1` (~3.5 % overshoot, one soft bounce),
neighbours `320 / 30` starting 30 ms later. The small label blurs out 0→6 px in 120 ms; the content blurs in 8→0 px, from 90 ms over 220 ms. Corner radius is corrected per keyframe so a scaled surface never smears.
Expanded surface = the glass look, a little more opaque. Reduced motion: 120 ms fade. `?noisland`: instant. Dev: `window.__island.open('rpm' | 'state' | 'dev')`.

## 7. The notification card (`components/notify/`, `lib/notify.js`)

It **replaces any full-width alarm banner**. It grows out of the bell and folds back into it. Files: `Notifications.jsx` (view), `Bell.jsx`, `motion.js` (pure keyframe maths, unit-tested), `alarms.js` (the alarm list, `useCardShows`),
`lib/notify.js` (the controller: no React, takes a clock).

**Look** (`.nt-*` in `v4.css`): **frosted glass, not a solid box.** `backdrop-filter: blur(24px) saturate(1.4)`; background = a 135° tint of the alarm colour at 12 % → transparent, over `rgb(var(--bg-rgb)/.55)` (the page shows through);
radius 22 px; edges: `0 0 0 1px --nt-rim` (outer hairline), `inset 0 0 0 1px --nt-edge`, `inset 0 1px 0 --nt-hi` (the light inner edge); shadow `0 30px 70px -26px var(--drop), 0 6px 18px -8px rgba(0,0,0,.28)`.
Dark: rim `rgba(0,0,0,.38)`, edge `rgba(255,255,255,.2)`, hi `.3`, lift `rgba(255,255,255,.07)`. Light: rim `rgba(70,45,20,.12)`, edge `rgba(255,255,255,.85)`, hi `#fff`, no lift.
**Placement:** a fixed overlay `top: topbar-h + 6px`, centred over the **page area** (from `--page-left`, not the window), z-index 30, `pointer-events: none` on the wrapper.

**Compact (default, like iOS):** one row, ~60 px high, **320–440 px wide** (fits its text): severity icon in a 34 px rounded square tinted 20 % with the status colour (the ◆/▲/● shape with its number, flashing at 1 Hz while unacknowledged),
bold title (`600 14px`, e.g. `Low tyre · front-left`), one line of action text (`400 13px`, e.g. `Inflate at the next stop.`), the time at the right (`now`, then `1 min`…), and a `+N` chip under it when several alarms are open. **No buttons when compact.**
**Expanded** (hover for 120 ms, focus, click, the bell, or a critical alarm): adds **Acknowledge** (`.btn.primary`) and **Guidance** (`.btn.ghost`) below, growing **downward only** in 180 ms (the surface scales, text is never stretched). Same width in both sizes, so nothing moves sideways.
The `+N` chip opens a list of the other alarms as 38 px rows (icon, title, its own Acknowledge). The bell's badge counts open (unacknowledged) alarms in the worst one's colour. The Diagnosis card hides its own Acknowledge/Guidance pair **only while the card shows the same alarm**.

**Motion** (`motion.js`; all numbers are constants at the top):
- The glass **container morphs between the bell button and the card**: at the bell it is the button's exact box and shape (a 34 px circle); its width and height grow separately into the card (radius 22 px) while it travels along **one curve**
  (a quadratic Bézier from the bell centre to the card centre, control point straight below the bell, level with the card: it leaves going down and arrives going across). Corner radius is corrected per axis at every frame; the text is clipped to the container's box so it never pokes out.
- **Enter 450 ms**, easing `cubic-bezier(.25, .45, .65, 1)`: a gentle ease-out. The card is moved **by distance along the curve** (`arcPath`), so its on-screen speed *is* the easing's speed (about 34 px per 15 ms at the start, falling every step to a soft landing; still moving in the last fifth). **No bounce.**
  The container is there from the first frame (75 % opaque, blur 4 px) and fully opaque and sharp within ~45 ms; the **text sharpens last** (from 120 ms, blur 6 → 0, opacity 0 → 1 over 200 ms).
- **Exit 450 ms = the enter played backwards:** first it shrinks to 0.9 and lifts ~10 px while it starts to fade (the first 30 %), then morphs back into the button along the same curve, slowest at the card, quickening gradually (never faster than the enter's opening speed), blurring only as it nears the button; then the bell's badge pulses once (1 → 1.15 → 1, 200 ms).
- **Three layers animate separately** (do not merge them): the card moves (`transform` only); the glass surface changes shape, fades and un-blurs itself; the text has its own entrance. A `filter` or an `opacity` < 1 on an *ancestor* stops its descendants' `backdrop-filter` from seeing the page, which would flatten the glass.
- Reduced motion: a 120 ms opacity fade only. `?nonotif`: shows with no animation.

**When it shows, and for how long** (`PEEK` in `lib/notify.js`, one table): advisory 2.5 s, warning 3.5 s, moderate 4.5 s, critical 5 s; long text adds 25 ms per character beyond 30, at most 0.5 s; **never more than 5 s** (`PEEK_CAP`).
It announces when an alarm is new or gets **worse** (higher rung); the same alarm repeating does not, and a new alarm below the worst open one updates the badge quietly. Hover or focus **pauses** the timer, which resumes where it stopped. The bell opens it **pinned** (list open when several); a click on the card pins it;
it then stays until the bell, Esc, a click away or Acknowledge closes it. A critical alarm still unacknowledged 60 s after it was announced peeks once more, then stops. An alarm gone for 5 s is forgotten (a recurrence is new and un-acknowledged). Silent during an intro: the card is held back until it ends. No sound.

**Keyboard and a11y:** the card **never takes focus when it appears**. Clicking the bell moves focus into it (Tab from the bell reaches it too); **Esc** folds it and returns focus to the bell. `role="alert"` for critical, `role="status"` otherwise; the bell has `aria-expanded` and `aria-controls`; the title row is a `role="button"` (Enter/Space, `aria-expanded`).
A click on a hover hint (glossary card, portalled to the body) is not a click away.
Dev: `window.__notify(severity, title, action)` injects an alarm (a higher severity under the same title escalates it), `.reset()`, `.close()`, `.state()`, `.remaining()`; `window.__notifySeek(ms)` pauses the animations at `ms` (`null` releases).

## 8. Status language

`copy/ladder.js` is the one severity ladder (rungs `none · advisory · warning · moderate · critical`); the banner-less UI, the headline, the score and the car's colours all read it.

| Rung | Words | Colour | Shape + number |
|---|---|---|---|
| critical | "Stop safely" | `--p1` | ◆ diamond 1 |
| moderate, warning | "Drive moderately", "Service required" | `--p2` amber | ▲ triangle 2 |
| advisory | "Unusual noise" | `--p4` violet | ● circle 4 |
| none | "All systems normal" | `--ok` green dot | — |

`AlarmShape` (`components/hmi.jsx`) draws shape + number (`--on-alarm` text colour). Health colour is used on dots, rings, the alarm card and the faulty part only. Contrast (computed on `#151311`, on solid wine `#4B262F`): red 6.5:1 / 4.6:1, amber 9.8:1 / 6.8:1.

## 9. Liquid Glass (the whole app)

Library: **https://github.com/zakisheriff/Liquid-Glass**, npm `@zakisheriff/liquid-glass` (`^0.3.10`). It bends the backdrop with an SVG filter inside `backdrop-filter`, which only **Chromium** runs.
Since `release-final` the glass is **app-wide**: every tab and the shell use it, with no lab-only gate.

**One set of tokens: `src/glass.css`.** It is the only place glass values live, and `tests/glass.test.js` fails if another stylesheet defines them. The older names (`--glass`, `--edge`, `--hi`, `--drop`, `--soft`, `--softEdge`) point at these tokens. The library's `--lg-*` variables are mapped onto them at `:root`, which is where 5L's toned-down white now lives, for every control.

| token | dark | light | used for |
|---|---|---|---|
| `--g-tint` | rgba(21,19,17,.62) | rgba(255,253,248,.55) | surfaces: cards, rail, doorway |
| `--g-tint-chart` | rgba(19,17,15,.76) | rgba(255,253,248,.80) | cards holding a chart (crisper lines) |
| `--g-tint-frost` | rgba(18,16,14,.38) | rgba(255,255,255,.62) | pills, buttons, tab rows, chips |
| `--g-tint-pop` | rgba(26,24,22,.86) | rgba(255,253,248,.92) | popovers, hover cards, tooltips, drawers |
| `--g-blur` / `--g-blur-sm` / `--g-sat` | 22px / 12px / 140% | same | backdrop blur and saturation |
| `--g-edge` (= `--g-edge-frost`, `--lg-edge`) | rgba(255,245,230,.18) | rgba(92,62,34,.20) | the 1 px edge of every glass thing: cards, rail, chips, pills, tab rows, popovers |
| `--g-hi` | rgba(255,245,230,.24) | rgba(255,255,255,.90) | the 1 px highlight along the top, inside the edge |
| `--g-out` | rgba(0,0,0,.35) | rgba(70,45,20,.10) | the 1 px dark line just outside the edge, to separate it from the page |
| `--g-rim` | `inset 0 1px 0 --g-hi, 0 0 0 1px --g-out` | same | the start of every glass shadow (`--g-shadow`, `--g-shadow-pop`, `--lg-shadow`, the frost controls) |
| `--g-shadow`, `--g-radius` (22) / `-md` (14) / `-sm` (10) | | | rim + drop, corners |
| `--g-lens-fill` | rgb(255 245 230 / .1) | rgb(255 255 255 / .72) | the rail's glass switch |

The edge was 9 % until release-final, and the cards, the rail and the chart cards melted into the lower wine/almond part of the gradient. `e2e/edge-crops.mjs` measures how far each edge stands out from both sides of it at the foot of the page (before/after crops in `docs/5m/5m-edges-*`).

Every text token keeps **4.5:1** on every tint in both themes. The test (`tests/contrast.test.js`) checks it over the page, the strongest tint, the 5K gradient's brightest band and the floor pool.

**Components: `components/glass/Glass.jsx`.** `pages/lab/Glass.jsx` re-exports them.

- **`GlassTabs`** is the library's `GlassSegmented`. It centres in its card; with `inline` it sits at its own width in page headers. Segments are equal width because the lens slides by index.
- **`GButton`** is plain frosted glass (`.btn` on the tokens). `refract` gives the library's refracting `GlassButton`. Only the main actions use it: **Acknowledge** (notification card, lab diagnosis). The ignition **Start** button and the landing's **Launch dashboard** refract too, through `useRefract` (`landing/glass.ts` on the landing).
- **`GChip`** is frosted.
- **`GlassSurface`** is a large glass card that refracts.
- **`<Refractor />`** is mounted once in the shell. Since spec 5M it refracts **at most two surfaces**, the two that float over the page for a moment: the notification card's `.nt-bg` and the assistant drawer `.agent` (`REFRACT_SELECTOR`, `REFRACT_MAX`).
  - While an intro plays (`html.ign`, `html.intro-running`): no refraction at all.
  - The blur runs before the bend, so text behind glass never shows sharp. The card and the drawer re-bake when their morph settles.
  - The library's rim image is not used, because it would replace the surfaces' own backgrounds.
- **`<RailLens>`** is the rail's glass switch: the `GlassSegmented` lens, vertical, on the library's own springs (`SPRINGS.snap` for the slide, `SPRINGS.jelly` for the stretch along the travel, `lift`/`settle` for the swell). It bends the backdrop like the tab rows' lifted lens, under the two-surface cap: only on High, never during an intro, only while it moves, and never as a third beside the notification card and the drawer (`railLens()` in `lib/refraction.js`; the Refractor publishes how many surfaces it bends). At rest it is frosted: on High the stage's idle spin redraws behind it at 30 fps, and a bend at rest re-ran with every frame (+3–4 points of GPU-process CPU).

**Performance (spec 5M).** In Chrome a `backdrop-filter` re-runs on any change inside or under it, and every card shows live numbers, so a blurred card is never "still". So:
- **Steady glass is baked:** cards, the rail, the doorway, small controls and floating things are tint + edge + shadow, no `backdrop-filter` (`glass.css`).
- **Frost composited by the stage** (step 3c, `stage/frost.js`, `stage/frostRects.js`): where the 3-D car is on screen, the stage draws a blurred copy of itself (¼ size, σ = 16 CSS px, bright spots soft-capped, weaker in the light theme) inside the cards' rounded rects, only when it draws anyway. Up to 16 cards, nearest the car first, re-measured only when a card resizes, is added or removed, or the page scrolls. While it runs, `html.frost-stage` gives the cards `--g-tint-stage` (34 % of the page colour; the Cockpit's doorway 50 % in the light theme, for 4.5:1 text). It fades over 300 ms when it comes and goes (instant with reduced motion). Pages without the car keep the baked tint. `?nofrost` turns it off.
- **Real blur** is left on the notification card, the assistant drawer and the bar's progressive blur (two layers).
- `e2e/frost-contrast.mjs` checks every text on a frosted card for 4.5:1 over the car (headlights and the knock glow behind); run it after touching the tints or the frost.

**Gate.** `lib/refraction.js` `REFRACTS` = Chromium/Edge (not iOS Chrome/Firefox), `GLASS_MODE === 'frosted'`, not `?noglass`, not `?refract=off`. Elsewhere everything is the same glass, without the bend (WebKit and `?glass=solid` included, since 5M step 3c). Use `?refract=off` to compare frame rates.

**Where:**
- Cards on every tab, including Insights' sections.
- Tab rows and buttons on every page.
- The shell:
  - the rail is baked glass; its glass switch bends as above
  - the top bar stays the 5C progressive blur, with frosted pills and island pop-ups on it
  - tooltips, hover cards, popovers, the pairing and details drawers, the connection notice and the demo bar are pop-up glass
  - the notification card and the assistant drawer refract

## 10. Controls

`.btn` 32 px, pill, `--soft` fill, `--softEdge` border, hover `--hover-edge`; `.btn.primary` accent fill with `--on-accent` text (hover `brightness(1.08)`); `.btn.ghost` transparent. `.tabs` (non-lab): pill track `--wash`, buttons `500 12.5px`, active `--on` + `--softEdge` ring.
`.chip` pill. Inputs/selects radius 10, `--soft` fill. Hover hints (glossary): `components/Term.jsx` (`Hint`, `Term`, styled by `.term-card` in `term.css`: radius 14, max 300 px, 13.5 px text, z-index 60), portalled to the body, `role="tooltip"`. The notification card leaves them off its buttons while its list is open (they would sit over the rows).
Page transitions: panels rise in on a tab switch, and a leaving page's panels drop out; nothing remounts.

## 11. Accessibility checklist for any new screen
Text ≥ 4.5:1 (large ≥ 3:1) on its real background in **both** themes, including over the gradient's lightest area. Severity = colour + shape + number. Everything reachable by keyboard with a visible `2px var(--accent)` ring; Esc closes overlays and returns focus to the control that opened them.
`aria-expanded` on disclosure buttons; `role="alert"` / `"status"` for alarms; labelled regions for expanded pills. `prefers-reduced-motion` → 120 ms fades, no spring, no blur. Overlays never change layout (check with a layout-shift observer).

## 12. Living with the 3-D canvas (so 2-D UI does not fight it)
The car is one fixed WebGL canvas behind the shell (`z-index: 0`), shared by all tabs; pages mark an empty slot and never render a canvas. Consequences for the UI: the car shows through cards only blurred, drawn by the stage itself (§9, "Performance"); text on them must keep 4.5:1 over it (`e2e/frost-contrast.mjs`);
pin labels and chips are glass pills; a card with a CSS `filter` or an `opacity` animation must not wrap a `backdrop-filter`. The stage, the floor pool/grid and the intro are out of scope here.

## 13. Kill switches and dev hooks
`?noblur` (progressive blur), `?noisland` (pill morph), `?nonotif` (card animation), `?nofrost` (the stage's frost under the cards), `?quality=high|balanced|low|auto` (spec 5M §1f, `lib/quality.js`: the automatic level, overridden and remembered), `?glass=solid` / `?noglass` (Liquid Glass / every backdrop-filter), `?nostage` (no 3-D canvas: use it for screenshots on a machine without a GPU), `?debug` (enables the `__island`, `__notify`, `__notifySeek` hooks in a production build; they are always on in `vite dev`).

## 14. Where things live
`src/styles.css` (tokens, v3 base) · `src/v4.css` (v4 look: glass, shell, pills, notification card `.nt-*`, gradient `.bd-grad`) · `src/components/Backdrop.jsx`, `TopBlur.jsx`, `Island.jsx`, `islands.jsx`, `hmi.jsx`, `Term.jsx` ·
`src/components/notify/` · `src/lib/notify.js`, `spring.js`, `acks.js`, `killSwitch.js`, `refraction.js` · `src/pages/lab/Glass.jsx`, `lab.css` · `src/copy/ladder.js` · `src/App.jsx` (the shell).
Tests: `tests/notify.test.js`, `notifyMotion.test.js`, `spring.test.js` (`npm test`). Browser checks and visual tools: `e2e/notify-check.mjs`, `e2e/mock-live.mjs` (a stand-in live feed, so no Python stack is needed), `e2e/5c-strips.mjs` (frame strips), `e2e/5h-shots.mjs`.
Decision notes: `v3/docs/5c/5H_NOTES.md`, `5k/5K_NOTES.md`, `5k/5L_NOTES.md`.

## 15. Recipe for a new or restyled dashboard screen
1. Start from tokens (section 2); no hard-coded greys. 2. Build cards as `.glass` / `.panel` (section 3); on a gradient page they pick up the dark tint automatically. 3. Header pills via `BarPills` + `Island` if the page has live numbers.
4. Alarms: do not build a banner; use the notification card and read `copy/ladder.js`. 5. Buttons in a Liquid Glass screen: `GButton` / `GlassTabs` / `GChip`, with the glow variables on the screen's container. 6. Check both themes and, over the gradient, the lightest area.
7. Verify with `?nostage` screenshots at 1280 × 800 and 1440 × 900, `npm test`, `npm run typecheck`, `npm run build`, and `node e2e/notify-check.mjs` (needs `PW_CHROMIUM` where Chrome is not installed and a running `npx vite --port 5173`).
