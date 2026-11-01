# 5L: the Signature lab's glass controls, less white glow

The lab's controls (Record demo, Details, Why?, Mark serviced, Acknowledge / Guidance, the Live engine / Stethoscope and Signals tabs) are `@zakisheriff/liquid-glass` components.
Their white glow has three parts, each a variable the library reads, so the change is a few lines at the end of `pages/lab/lab.css`, scoped to `.lab`:

| | library (dark) | now |
|---|---|---|
| rim highlight (`--lg-rim-opacity`, the bright edge ring) | 0.62 | 0.30 |
| pointer glow on hover / press (`--lg-glow`) | 0.16 (filled buttons 0.24) | 0.07 (filled 0.10) |
| inset edge (`--lg-edge`) | 0.09 | 0.05 |
| tab control's selection lens fill / edge | 0.09 / 0.25 | 0.05 / 0.12 |

Light theme (the library's values are whiter there): rim 1.0 to 0.55, glow 0.55 to 0.28 (filled 0.16). Refraction, blur, shapes and the filled blue are untouched.
Measured on the Record demo button (the 97th-percentile brightness around its edge, device pixels): 95.8 to 80.1, and on hover 106.5 to 92.0. `5l-lab-glass-before-after-dark.png` has before (left) and after (right).

**Not changed:** the sensor chips over the car. They use the library's "host" card, which draws its fill, tint and rim as one layer that ignores these variables (measured: no change), and their outline was already faint.
**Dev note:** the scoped variables are on `.lab`, so a glass control used outside the lab would keep the library's look.
