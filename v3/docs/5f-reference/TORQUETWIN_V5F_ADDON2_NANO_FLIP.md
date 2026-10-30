# Spec 5F add-on 2: the "nano flip" (the car turns into the dashboard car, cube by cube)

Frontend only; never push. Builds on Spec 5F.
- **Replaces Part 2 ("nano assembly")** of `TORQUETWIN_V5F_ADDON_WHEELS_AND_NANO_ASSEMBLY.md`: no falling, no rising
  from the fog.
- **Part 1 of that file (the wheel fix) still applies and comes first.**
- This replaces 5F §1 (the scan-line swap) and 5F §2's scan beat. Lock-on, assemble and verdict run after it, as written.

**The idea (agreed with Krish):** the painted car's skin is made of cubes.
- A wave runs from the nose to the tail. Each cube **turns in place** like a Rubik's cube piece, showing glowing
  circuit sides mid-turn and the **dashboard's x-ray car on its back**.
- The cubes **stay where they started**, so together they become the new car. Where the two cars' shapes differ, extra
  cubes **roll out** to build the missing parts, and surplus cubes **fold away**.
- The camera orbits from front-on to three-quarter during it.
- Then the cubes dissolve as the dashboard handover starts, leaving the real x-ray model.

---

## 0. References
| File | What it is |
|---|---|
| `ref-5f-01-nano-suit-up.mp4` | Krish's film clip: cube pieces turning across a surface in a travelling band (motion and feel only; no colours, logos or characters) |
| `ref-5f-02-circuit-cube.png` | The look of a cube's **side faces**: dark smoky metal, a lighter metal frame, glowing right-angle circuit traces with pads |

Krish reviewed an interactive prototype (procedural stand-in cars). Key settings that came out of it are written into
this spec, so you don't need it.

## 1. Rules
- **No bounce, no spring, no overshoot** anywhere. Every rotation is an ease-in-out (cubic), and every cube ends
  exactly at its rest pose.
- **Near side only.** Cubes exist only on surfaces the camera sees during the transform (front, near side, top; the
  orbit goes from front-on toward the car's left, as in 5F). Surfaces facing away (`n · camera-path < −0.2` at every
  point of the orbit) and the underside get **no cubes**: there the paint simply disappears under the wave, unseen.
  Report the near-side vs whole-car cube count.
- Palette: warm ink `#EEEAE3` plus the **health colour** (white, amber `#FFE24A` / knock, red `#FF3326` / stop
  safely, from `colors.js`). No cyan.

## 2. The cube
A cube sits **flush in the body**: its top face is on the car's surface, the rest is sunk below it. Default size
**5.5 cm**. Tune between 4 and 7.5 cm in look-dev and report the choice and the count.

| Face | Shows |
|---|---|
| **Top** (outward at rest) | The painted car exactly as it looks at that spot, **including lamps, glass, grille**: a **snapshot** (§4) |
| **Four sides** | The **circuit pattern** (§3) in the health colour |
| **Bottom** (outward after the turn) | A **dark glass window** with softly lit edges, through which the real x-ray model shows (§5) |

## 3. Circuit side faces (match `ref-5f-02`)
- At startup, draw a **circuit atlas** on a canvas: 8 variants in one 1024 × 512 image (256 px each). Each variant has:
  - a **dark smoky metal** base (subtle gradient and grain)
  - a **lighter metal frame** around the edge (≈ 7 % of the width, bevel highlight on the top-left)
  - **traces:** right-angle polylines, 2–3 px, with round pads, small vias and dead ends; 6–12 per variant, different
    each time
- Store the **trace mask in the alpha channel** and the metal in RGB, so the shader tints only the traces with the
  health colour.
- Each side face picks a random variant and a random 90° rotation.
- **Glow:**
  - traces at ≈ 0.35 brightness at rest
  - **while the cube is turning, a pulse of light runs along the traces** (a moving band across the face's UVs,
    120 ms), then settles
  - cubes over the **faulty zone** (from the plan, §6) glow ≈ 1.6× brighter, so the fault reads at a glance
- Bloom catches the traces only. The metal stays dark.

## 4. Top faces: a snapshot of the real painted car
- At the moment the transform starts (t = 0), render the painted coupé **once** into a render target from the current
  camera: no fog, no bloom, same tone mapping, ≈ 2048 px wide. Keep that camera's view-projection matrix.
- In the cube shader, the top face's colour comes from the snapshot, using the **rest position** of each top-face corner
  projected with that stored matrix. So the slice of the car (lamp, grille, window, reflection) is printed on the cube
  and **turns with it**.
- The real painted coupé is hidden in exactly the area where cubes have appeared, a frame before they start moving. The
  snapshot matches it, so no swap is visible.
- The lamps are in the snapshot, lit. When their cubes turn, the lamps turn away with them. 5F's small glows at the
  x-ray lamp positions take over.

## 5. Bottom faces: windows onto the real x-ray model
The x-ray car is see-through (engine inside, far-side lines), so it can't be printed on a flat face.
- The bottom face is **dark glass** (≈ 85 % transparent, faint reflection) with **lit edges** in warm ink (the faulty
  zone's in the health colour). It doesn't write depth.
- **The real x-ray model is rendered behind** and revealed **per part, as the cubes in front of it finish turning.**
  - Each x-ray line vertex gets a reveal time = the landing time of the nearest cube in screen space at the snapshot
    camera (from the plan, §6).
  - Far-side and interior lines use the cube in front of them, so they appear "through" the windows. That's why the far
    side needs no cubes of its own.
- Optional, if the per-vertex reveal shows visible leaks at the edges of the wave: use a stencil mask. The bottom faces
  write stencil 1, and the x-ray draws only where the stencil is 1, until all cubes have landed. Report whether it was
  needed.

## 6. The plan (pre-computed per car pair; this is what makes the mismatch fix cheap)
Intro car = the coupé; dashboard car = the paired car (the sedan, the coupé or others). A **build-time** script
`scripts/nano/plan.mjs` computes, for every pair, `public/intro/nano/plan-<intro>-<paired>.bin` (typed arrays, plus a
small JSON header). The page only loads and plays it.

**Per cube:** rest position, normal, tangent, size, **role** (`stay` · `grow` · `fold`), start time, turn type, path
(for `grow`), zone, and the reveal time it hands to nearby x-ray vertices.

**How the script decides:**
1. Place cubes on the coupé's near-side surface (blue-noise spacing at the cube size, 1.1× overlap, so no gaps).
2. For each cube, find the **signed distance** to the paired car's surface. Use nearest-point queries on dense samples
   of both surfaces; the sign comes from the nearest point's normal.
   - **|d| < 1 cube width:** `stay`. It turns in place and shows the x-ray window.
   - **The coupé is outside the paired car by more than 1 cube:** `fold`. After its turn it folds inward and disappears
     (§7c).
3. Sample the paired car's near-side surface the same way. Wherever it lies **outside the coupé by more than 1 cube**
   (the sedan's taller roof, the longer boot, mirrors, etc.), place `grow` cubes. Each gets:
   - a **parent:** the nearest `stay` cube
   - a **roll path:** a chain of 90° rolls, edge over edge, from the parent's position to its target, one cube width
     per step, following the surface
   - **if the path needs more than 8 steps:** mark it `fly` (§7b)
4. **Times:**
   - `stay` and `fold` cubes start at the **wave time** of their position:
     `t = 0.05 + 1.0 · clamp((nose_x − x) / length, 0, 1) + 0.08 · height_norm + 0.05 · noise`, so ≈ 1.1 s from the
     nose to the tail.
   - A `grow` cube starts when its parent lands, then rolls.
5. Zones (engine, cooling, each tyre, fuel, battery) from `geometryOf(...).zones`, so the faulty zone glows.
6. If the paired car **is** the coupé, every cube is `stay`.

Report the counts per role for coupé → sedan and coupé → coupé, and the plan file sizes.

## 7. Motion (all in the vertex shader; the CPU only sets one time uniform)

### 7a. The turn (`stay`, and before `fold`)
- **Half the cubes turn 180° in one move** (0.24 s, ease-in-out).
- **The other half turn as two 90° steps** (0.13 s each) with a **0.08 s pause** on a circuit side between them. That's
  the Rubik's rhythm and the moment the circuits show.
- The turn axis is one of the cube's two surface tangents, picked at random, in either direction.
- The cube rotates about its own centre, so the top face swings below the surface and the bottom face swings up into
  it. Nothing lifts out of the surface.

### 7b. Grow
- Once the parent has landed, each `grow` cube appears **inside** it (same pose, x-ray side out). Then it **rolls**:
  every step is a 90° rotation about the edge it's tipping over (hinge pivot), 0.07 s, ease-in-out. It ends exactly at
  its target pose, x-ray side out.
- Cubes heading the same way roll in a staggered line (each one starts 0.02 s after the cube ahead), so a part of the
  car visibly **grows out of the body**.
- `fly` (path > 8 steps): a smooth curve from the parent to the target in 0.35 s, turning 180° on the way, landing
  without overshoot.
- Circuit traces pulse while rolling, as in §3.

### 7c. Fold
- After its turn, the cube tips 90° inward about its edge nearest the paired car's surface, sinking along its inward
  normal, and scales to 0 over 0.2 s. It's gone.

### 7d. Hold and dissolve
- The landed cubes **stay** as the new skin (glass windows with lit edges, the x-ray showing through) through the
  lock-on beat.
- At the start of 5F's **assemble** beat, they **dissolve**: staggered from the nose to the tail over 0.3 s, each cube
  fading its edges and glass to 0 as the camera begins its swing to the turntable. The real x-ray model is already
  fully visible underneath, so nothing jumps.

## 8. Timeline (this replaces 5F's 0.0–0.8 s scan; the HUD beats shift accordingly)
| t (s) | What happens |
|---|---|
| 0.00 | Snapshot taken; cubes appear under the paint, invisibly. |
| 0.05–1.15 | The flip wave runs nose → tail. Lamps turn away with their cubes at ≈ 0.1–0.3. |
| ≈ 0.3–1.6 | `grow` cubes roll out after their parents land; `fold` cubes fold away. |
| 0.10–1.80 | The camera orbits front-on → three-quarter (ease-in-out). It continues straight into 5F's assemble swing, so there's no stop between the two. |
| ≈ 1.6 → | 5F lock-on (brackets and live labels), on the cube skin. |
| assemble | Cubes dissolve (§7d) while the labels fly to their panels. |

If the plan for a pair runs longer (big shape differences), the lock-on waits for the last landing plus 0.1 s, capped
at 2.2 s total. Report the measured end time for coupé → sedan.

## 9. Where it doesn't run
- **Short version** (second visit in the tab): the same plan at **2× speed**, with `grow` paths forced to `fly`.
- **Reduced motion:** 5F's cross-fade, no cubes.
- **Performance fallback:** if the average frame time exceeds 22 ms for 1 s during the transform, switch to 5F's scan
  line for the rest of the run.
- **Skip** at any beat works as in 5F.

## 10. Performance and clean-up
- One `InstancedBufferGeometry` (a unit cube) for all cubes. Per-instance attributes from the plan. All motion,
  turning, rolling and face selection happen in the shaders. No per-frame allocations, no CPU loops over cubes.
- Target ≥ 50 fps at 1440 × 900 in Chrome on Krish's laptop, through the whole transform. Report the lowest 1-second
  average and the cube count.
- After the dissolve, dispose of everything: the instanced mesh and buffers, the plan arrays, the snapshot render
  target, the circuit atlas, the stencil state (5F §4's memory check covers it).

## 11. Dev hooks and look-dev
- `?lookdev=1&state=flip|grow|hold|dissolve`, frozen mid-beat.
- `window.__ignSeek(t)` covers the new beats.
- `?nanodebug=1` tints cubes by role (`stay` grey, `grow` green, `fold` magenta) and draws the roll paths.
- **Frame strips** every 0.1 s from 0 to 2.0 s, at 1440 × 900, for coupé → sedan and coupé → coupé, in white, amber
  and red, into `docs/5f/nano-flip/`.
- **3× crops** of one cube mid-turn, showing its snapshot top, a circuit side and the glass bottom.

## 12. Checks
1. **No holes:** at every frame of the transform, no background shows through where the car's silhouette is. Check this
   with a mask of the car's silhouette (painted coupé ∪ paired x-ray) and report the worst frame.
2. **No pop:** the frame before the cubes appear and the first cube frame are pixel-identical within tone-mapping
   noise (the snapshot test).
3. At the end of the dissolve, the scene matches the dashboard's own x-ray car at the same camera (wheels included, per
   add-on 1 Part 1).
4. The fault zone reads at a glance in amber and red runs: brighter traces and lit edges in the health colour.
5. No bounce or overshoot: plot one cube's angle against time from the recording; it must rise monotonically to its
   final value.
6. `npm test` (with unit tests for the plan's role thresholds and roll paths), `npm run build`, `e2e/` pass.

## 13. Order (pause after each with frames or a recording)
1. The plan script and `?nanodebug=1` for coupé → sedan (roles and roll paths visible).
2. `stay` cubes: snapshot tops, circuit sides, glass bottoms, the turn, the x-ray reveal, the camera orbit.
3. `grow` and `fold`.
4. Hold, dissolve, and the hand-off into 5F's lock-on and assemble.
5. Fallbacks, clean-up, checks.
