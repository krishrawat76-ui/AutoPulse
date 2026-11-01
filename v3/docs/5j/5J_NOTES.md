# 5J: `?bg=velvet`, a palette to compare

Frontend only, on `spec-5h-notifications`. **The default look is unchanged** (checked: without the flag the page is `#0B0B0C`, the wash is hidden, headlines are `#FAF8F4`).

## The flag
`?bg=velvet` on the dashboard or the landing page. It is set before first paint (an inline script in `dashboard.html` and `index.html`) and **remembered for the browser tab**
(`sessionStorage['ap-bg']`), so landing → dashboard stays consistent. `?bg=default` clears it. Dark theme only on the dashboard; the light theme is untouched.

## Dashboard (all tabs, dark)
- Page `#151311` (Obsidian Ink), also `--bg-rgb`, so every page-colour glow follows. The grain is the cards' own (the glass noise): **the page itself has no grain** in the current look either, so none was added.
- Wine wash (`.bd-wash`, v4.css): a radial gradient from the top centre of the page, `#4B262F` at `--velvet-wash` = **10 %**, 35 vh tall, about 34 % of the page width, so it stays off the side cards;
  it scrolls away with the page like the lamp. It sits behind the cards (the cards are translucent glass), not on them.
- Almond Hearth `#EED3BA`: the wordmark (`.brandmark`) and the big headlines (`.headline`: Cockpit's status line, the Diagnosis headline; a fault's own colour on the Diagnosis still wins). Everything else stays `#EEEAE3`.

## Landing
`html` gets `linear-gradient(172deg, #151311 0%, #4B262F 55%, #EED3BA 100%)` over the whole page (10,755 px tall). The WebGL canvas is blended over it with `mix-blend-mode: screen` and its own
backdrop, hazes and fog are black under the flag (`experience/theme.ts`), so the gradient is the page and the scene only adds light. The text goes dark where the page turns light:
`landing/velvetInk.ts` follows the scroll (the pinned sections keep their text in the window while the page scrolls under it, so it can't be done per section) and flips `html[data-ink="dark"]`
at the crossover where light and dark ink read equally well (about 72 % of the page). Muted text is warm (`#D3C9C0`, dark `#2E1A20`) instead of the cool `#8A90A6`.
**No reference image for the landing gradient was in the repo or the upload**, so the diagonal (8° off vertical) and the softness are from the description.

## Contrast (`node e2e/5j-velvet.mjs contrast`, and `tests/velvet.test.js`)
| | Obsidian `#151311` | wash (10 % wine) | solid wine `#4B262F` |
|---|---|---|---|
| red `#FF6A3D` | 6.5 | 6.4 | 4.6 |
| amber `#E9B35A` | 9.8 | 9.5 | 6.8 |
| body text `#EEEAE3` | 15.5 | 15.1 | 10.8 |
| Almond `#EED3BA` | 12.9 | 12.6 | 9.1 |

All alarm colours clear 3:1 everywhere. **Red is not muddy next to the wine** (`alarm-swatches.png`: diamond, triangle and ring on each background; red keeps its hue and weight). It is a little closer in hue
to wine than amber is, but the shape and the number carry severity as before. Solid wine is only ever the landing gradient; the dashboard sees at most the 10 % wash.

## Things to know
- **At 10 % the wash is practically invisible** (about +4 on the red channel at the very top centre, under the top bar and the lamp's cone). `5j-overview-velvet-wash25-*` and `-wash50-*` show 25 % and 50 %;
  it is one number, `--velvet-wash` in v4.css. What you will notice at 10 % is the warmer page colour and the Almond headlines.
- **Landing text in the middle band is not at 4.5:1.** Between about 60 % and 76 % of the page (the Signatures section into "Four states, told apart") the gradient is a mid-tone and neither ink can reach 4.5:1:
  small text is 3.2 to 4.1:1 there, the worst coloured step label 2.7:1; large text passes 3:1, and everything above 80 % and below 55 % passes 4.5:1 (CTA: 8.9:1). Fixing it means moving the stops so the
  mid-tone band is shorter (for example wine held to about 68 %), which changes the look you asked for, so I left it.
- On the almond bottom the engine's particle cloud (screen-blended light) is pale and low contrast; it is decoration.
- One screenshot early on showed a dark strip at the bottom of the 65 % frame; it did not reproduce in four later runs (pixels are continuous), so I believe it was a mid-scroll frame.

## Files
`e2e/5j-velvet.mjs` (`landing`, `dash`, `contrast`; `--flag velvet|none`, `--wash 0.25`), `tests/velvet.test.js`. Screenshots in this folder:
`5j-landing-{current,velvet}-<scroll %>.png` and `5j-landing-compare.png`; `5j-overview-{current,velvet}-{healthy,warning,critical}-dark.png` (3-D car on) and `5j-dashboard-compare.png`.
