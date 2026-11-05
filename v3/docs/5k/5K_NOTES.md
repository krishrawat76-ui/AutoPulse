# 5K: the Cockpit's gradient background

The velvet flag (5J) and everything in it, the landing page included, was reverted (`4ac5c9b`). The earlier plain background and floor light (5I) stay.

**What it is:** on the Cockpit only, in the dark theme, a soft vertical gradient: **Obsidian Ink `#151311` for the top 45 %**, a **darker Velvet Curfew `#3A1C24`** (the palette's `#4B262F`, deepened) for the next 30 % (to 75 %),
and the remaining 25 % the **dulled Almond `#B79E8A`** (Almond Hearth `#EED3BA` toned down) rising from the bottom right with a duller mauve at the bottom left, a little wavy. Each band blends into the next over a long, eased ramp: Obsidian fades to velvet over about 34 % of the height (centred on 45 %) and the velvet to the almond over about 25 % (centred on 75 %), with intermediate stops so no edge shows where a blend starts or ends.
`.bd-grad` in `components/Backdrop.jsx` / `v4.css`. It fades in and out with the tab (0.6 s); every other tab, and the light theme, keep the plain page. The garage vignette stands down on this page; the lamp, the top blur,
and the floor pool and grid are unchanged.

**Legibility over the light part:** the cards, the car chips, the doorway and the rail get a dark tint on this page (`--ck-card`, 70 % Obsidian), so the almond shows through them as a warm glow,
and secondary text is a little lighter (`--text-dim: #CFC8BD`). Measured on the rendered page, text over the lightest spots: body text 10.5:1 or better, secondary text 7.6:1 or better
(before the tint and the lighter text it was 2.4:1; the dulled almond is also darker, so it improved from 7.1 and 5.1). Screenshots: `5k-cockpit-{healthy,warning,critical}-dark.png` (3-D car on), `5k-cockpit-dark-nostage.png`, and the light theme and the Drive tab unchanged.

**Things to know**
- The almond is strongest at the very bottom edge and around the rail; behind the bottom cards it is a warm glow, not a bright field, because those cards cover most of the bottom. Showing more almond
  would mean either lighter cards (text contrast suffers) or a lighter area behind the car (its white linework would fade).
- On a critical alarm the red floor pool (5I) under the car sits on the wine; it reads as a warm red glow, not muddy, but it is less distinct than on the plain page.
- **The Signature lab has it too** (same gradient, same card tint). The gradient is fixed to the window, so the lab's cards slide over it as the page scrolls. On the lab, 210 text items across four scroll positions were checked against the
  rendered pixels: none under 4.5:1 (3:1 for large). Screenshots: `5k-lab-*`.
- To add it to another tab: the `:root:is([data-page="overview"], [data-page="signatures"])` rules in the `5K` block of `v4.css`.

## Darker overall
One even shade over the whole gradient (`--grad-shade: .34` on `.bd-grad`, the first layer of its background), so Obsidian, velvet and almond all drop by the same amount and the bands keep their relationship. One number to change.
Text contrast got better: over the lightest spots body text is 12.5:1 or better and secondary text 9.0:1 or better; the 210 text items on the lab still all pass. The garage lamp's cone is not shaded, so it reads slightly brighter against the darker page.
The `5k-*` screenshots are the darker version.
