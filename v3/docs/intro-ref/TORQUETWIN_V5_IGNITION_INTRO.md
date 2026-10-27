# Spec 5A: The ignition intro (engine-off eyes → villain blink → roll-in through mist → HUD → cockpit)

This **replaces the dashboard side of spec 02** (beats D1–D6 and the short version). Spec 02's painted-model pipeline
(§5: `convert_models.py --paint`, `public/models/paint/<type>.glb`) and the landing-page side (§1, Launch from any
scroll position) still apply. Read `TORQUETWIN_V4_00_MASTER.md` first: its backend contract, read-only lists and test
rules all hold here.

## 0. References (in `docs/intro-ref/`, look only, never ship them)

| File | What to take from it |
|---|---|
| `ignition-mockup.dc.html` | **The source of truth for look and timing.** Krish's approved mockup: colours, gradients, fog layers and their opacities, every keyframe and delay. It's an HTML/SVG prototype, so port its *values*, not its markup. Where this spec and the mockup disagree, this spec wins. |
| `01_eyes_red_halo.png`, `02_eyes_red_halo_alt.png` | The headlamps: a slim swept lens, **two halo rings per lamp cut off by the lens's top and bottom edges** (you see ")(" arcs), a bright strip along the bottom edge, a lens interior tinted by the light. The glow is soft and stays close to the lamp. |
| `03_engine_off_light_level.png` | **How dark "engine off" is:** only rim highlights on the roofline, bonnet edge and badge. Our lamps are *dimmer* than in this photo (unlit, just catching light). Frame slightly closer than this photo, but the car still sits far back in the room. |
| `04_gloss_and_reflections.png` | The paint once the car is close: a glossy black clearcoat with long soft highlights on the bonnet, and the lamp colour reflecting on nearby panels. |
| `05_mood_dark_front_eyes.png` | Overall mood: near-total darkness, the body only where light catches it. **Do not copy this car's grille, badge or light shape.** It's another brand's design. Our car keeps its own grille and the AutoPulse badge. |
| `06_mist_motion_strip.png` | How the mist moves: low ground fog streaming sideways, wispy and streaky, with occasional puffs rolling in from the side. |
| `Headlight-lamp-light.png` | **The lit lamp (Krish's rework, 27 Oct, supersedes `01` / `02` and the mockup's lamp).** Two bright rings per lamp, complete at their bottom and sides, only their top cut straight by the housing; a projector lens with a faint blue tint inside each ring; a chrome strip below. Krish asked for this shape as it is, waiving the no-copy rule above for the lamp. |
| `engine_not_started.png` | **Engine off (rework).** The car nearly invisible; only thin, crisp white catch-lines along the lamp guides and edges. Nothing glows. |

**Rework (Krish, 27 Oct, after phase 2), "the wolf out of the dark":** §3's lamps, §5 and §6 below are replaced by
§5R. The rest of the spec holds.

Krish will add three screenshots of the mockup: `08_mockup_engine_off.png`, `09_mockup_eyes_open.png`,
`10_mockup_rolled_in.png`. Match their framing and light levels.

## 1. Rules
- **Frontend only.** The engine start uses the **same call the vehicle laptop's start button makes** (find it in
  `src/vehicle/`, e.g. a POST through `/vapi`). Don't add or change any backend route. If no such call exists, stop
  and report; don't invent one.
- **Every state comes from live data:**
  - "Running" = the live WebSocket reports rpm.
  - The health colour = the severity rung from spec 03 (the same function the cockpit headline uses).
- **One 3-D renderer**, the persistent stage from spec 01. The intro is a set of shots and effects on that stage, not a
  second canvas.
- **No sound.**
- **Banned from this intro:** letterbox bars, suspension bounce or settle, flicker or blinking during cranking, any
  colour "pop". Light only ever arrives through the eyelid opening (§5).
- Tests before and after (`pytest`, `npm test`, `npm run build`, `e2e/`). Commit per phase; never push.

## 2. States and flow

| Situation on arrival | What plays |
|---|---|
| No car paired | §3 hold with headline "No car paired" and a **Pair** button (opens the existing pairing drawer) instead of Start |
| Paired, engine off | §3 hold → Start → §4 crank → §5 eyes → §6 roll-in → §7 HUD → cockpit |
| Paired, engine already running | Straight to §5 (eyes open) → §6 → §7 |
| Second time in this browser tab (`sessionStorage`) | Short version, ≤ 2.5 s: eyes already open, a quick roll-in (1.2 s), the HUD lock-on only, then the cockpit |
| **Skip to dashboard** (link, or Esc / click during any beat) | Cut to the cockpit. With the engine off, the car sits with its lights off, matching "Engine off" on the dashboard |
| `prefers-reduced-motion` | No camera travel, no blink, no fog motion: eyes fade on (0.3 s), cross-fade to the cockpit |

## 3. The hold (engine off)

**Scene**
- Near-black room. **The car is far back**: its width about 45 % of the viewport (the mockup's `scale(.5)` start),
  low in frame, head-on.
- **Lighting:**
  - A very faint, cool white glow far *in front* of the car (low on screen) and a dim top rim light. Enough to draw
    the roofline, the bonnet's leading edge (with two small highlights near the centre), the badge glint and the
    lamp lens edges. Nothing else.
  - Match `03_engine_off_light_level.png`, darker on the lamps.
- **Lamps unlit:** dark lens glass, a faint highlight along the top of each lens, a pin-point reflection on each
  projector, halo rings barely visible as grey (opacity about 0.09).
- **Mist:** §8, at the reduced opacities.
- **Camera:** a very slow drift (translate ≤ 0.6 vw, scale ≤ 1.5 % over 16 s, alternating).

**UI overlay** (Geist / Geist Mono; values from the mockup)
- **Top-left:** `AutoPulse`.
- **Top-right:** an rpm pill (`0 rpm`) and a `Skip to dashboard` link.
- **Bottom-left:** the eyebrow `Sedan · unit 8 · engine off · last check`, followed by a chip with a dot in the
  health colour and the rung word (`Stop safely`).
- **Headline:** `Give it a pulse.` (Krish may still swap this one constant).
- **Sub line:** `Hold Start, or hold Space. The lights come on the moment the car reports rpm.`
- **Bottom-right:** a 96 px round **Start** button with a power icon. Hold it for 0.6 s; an accent ring fills around it
  as you hold. Space held while the button has focus does the same. Releasing early cancels. The hint below reads
  `Hold to start` / `or hold Space`.

## 4. Cranking
- **On a completed hold:** call the start endpoint. Eyebrow `… · cranking`, headline `Waiting for a pulse…`, sub
  `Cranking · <live rpm> rpm · the lights wait for the engine to catch.`
- **Nothing changes visually:** no flicker, no shake.
- **Catch** = live rpm ≥ 500 for 0.5 s. Then go to §5.
- **No catch within 8 s:** headline `Didn't start. Try again.`, back to the hold.

## 5R. The rework: wake, approach, floor (replaces §5 and §6; §3's framing and lamps)
- **Engine off:** the car further back (its width ~32 % of the viewport) and nearly invisible: the room's light on
  the body is cut to a trace, so only the lamps' catch-lines read (`engine_not_started.png`).
- **The lamps** (`Headlight-lamp-light.png`): two rings per lamp, fitted to the model's own lens (`lensfit.js`):
  bottom and sides complete inside the lens, only the top cut by its brow. Near-white core, saturated tube in the
  health colour, a tight bloom. Angel eyes: each ring one even, solid line of light in its colour with a soft edge,
  not a white core in a coloured tube. Inside each ring a projector lens (dark glass, faint blue tint, a highlight)
  and its reflector bowl; a chrome strip below. No brow LED, no bottom strip, no lid, no glare streak, no light
  shafts. The light is drawn only on the model's lamp (stencil); nothing bleeds past it but a tight bloom.
- **The metal body:** a dark studio for the clearcoat (long softboxes overhead, at the sides, low in front, high
  behind) that rises as the car comes close; the lamps' own colour on the bumper, grille and bonnet edge.
- **The wake** (instead of the blink, `wake.js`): each ring lights from its bottom up both sides over 0.7 s; the
  ring nearest the car's centre first, the outer one 90 ms later, so the lamp wakes diagonally. Both lamps together.
  Reduced motion: both rings fade on in 0.3 s.
- **The approach:** 0.9 s after the wake the car rolls toward the camera over 3.8 s, a gentle start and a long
  deceleration (`cubic-bezier(.42,0,.18,1)`), no bounce, wheels turning with the distance, to ~50 % of the width.
  The camera stays and only turns to keep the car in place. The body emerges from the dark as it comes (the room's
  light rises with the approach).
- **The floor:** wet concrete that reflects the lamps (a blurred mirror) and catches their light in a pool in the
  health colour along each lamp's aim and under the bumper, fading out a few metres from the car. It only adds
  light, so the DOM mist behind the canvas still shows.
- The mist parts and the overlay steps aside while the car rolls (`ign-rolled`, `is-hero`), back when it stops.

## 5. The eyes: villain blink (2.4 s) (superseded by §5R)

**Lamp construction** on the painted sedan
- Locate the lamp lens meshes in the GLB (log the node names). If the model has no usable lens, add our own lens
  geometry at the lamp positions.
- Per lamp: two halo-ring light guides (torus or tube meshes) plus a lower strip, **clipped to the lens** so only the
  side arcs show, as in `01`.
- **Each guide is three layers** (an emissive material, plus selective bloom from a post-processing pass that only
  blooms emissive layers):
  - a near-white hot core
  - a coloured tube
  - a soft bloom
- Light scatters inside the lens: a coloured gradient wash, strongest along the bottom strip.
- A faint reflection of the rings in the lens cover.

**Health colours** (the same rung as the cockpit; knock = moderate = amber, red only for "Stop safely"):

| Rung | core | tube | bloom |
|---|---|---|---|
| none | `#FFFFFF` | `#E6EEFF` | `#C9DBFF` |
| advisory | `#F6F1FF` | `#B9A2FF` | `#8461FF` |
| warning / moderate | `#FFFCE6` | `#FFE24A` | `#FFC21A` |
| critical | `#FFD9D2` | `#FF3326` | `#FF1608` |

**The rings must look like the references** (`01`, `02`):
- Two rings per lamp, thin and crisp: a near-white hot core inside a saturated coloured tube, even brightness all
  the way round.
- The lens housing cuts off their tops and bottoms, so what you see are the curved side arcs ")(" plus the bright
  strip along the lens bottom.
- The light stays tight to the guides: a soft halo, not a big blurred blob.
- The lens interior is tinted by the light: darker at the top, brightest along the bottom edge.
- Compare side by side with `01` at the same size before moving on. If they read as flat circles or neon donuts,
  they're wrong.

**The eyelid: it moves along the eye line, not horizontally**
- The lid is an **upper eyelid whose edge runs parallel to the lamp's own upper edge** (the diagonal brow of the
  lens, about 12° on this lamp, mirrored on the right).
- It slides to open: closed, it covers the whole lens; opening, it lifts along that slant.
- So the light first shows as a sliver at the **thick outer-bottom corner of the lens**, then spreads inward along
  the eye line as the lid rises. That's the menacing, diagonal opening.
- The lid edge is feathered (a soft blur of about 5 px at 1440 wide), not a hard line.
- **Mask before bloom:** apply the lid to the light sources *before* the glow and bloom passes, so glow only comes
  from the part that is actually uncovered. No glow leaking out from under a closed lid.
- It drives all lit layers. Drive it with one `lid` uniform (0 = shut, 1 = open):

**One opening only.** The eyes open once, like eyes waking up. No squint-close-reopen, no second blink.

| t (s) | lid | Beat |
|---|---|---|
| 0.00 → 0.45 | 0 → 0.15 | a sliver of light at the outer-bottom corner |
| 0.45 → 0.95 | hold 0.15 | a beat of menace |
| 0.95 → 1.80 | → 1.0 (lid lifts slightly past the lens top so the glow above is free) | the lid opens along the slant (ease-out: quick at first, slowing as it finishes) |
| 1.80 → 2.40 | → 0.95 | the lid drops a touch: a narrowed glare |

- The mockup's opening looks mechanical. In the build it must read like a real eyelid:
  - An ease-out opening.
  - Soft, feathered lid edges.
  - A slight brightness swell as the lid passes the rings.
  - Both eyes in sync (a 30 ms offset on the right eye is allowed if it looks more alive).
- **At the glare (≈ 1.8 s):** a thin anamorphic streak in the tube colour stretches across each lamp, then settles
  to 30 % opacity.
- **The beams switch on:** coloured, not white. They're spot lights in the bloom colour aimed forward and down, so
  the floor and the mist in front (§8) light up in the health colour.

## 6. Roll-in (2.8 s) (superseded by §5R; its paint notes still apply)
- From about 0.6 s after the glare: the car drives toward the camera and stops at about 80 % of the frame (the
  mockup's `scale(.8)`; the lamps must stay fully in frame).
- `cubic-bezier(.3,.05,.15,1)`. The wheels turn to match the distance travelled. **No bounce** on stopping.
- **Paint:** a clearcoat physical material on the body (clearcoat 1, roughness ≈ 0.3, metalness ≈ 0.6, a dim studio
  environment map).
  - As the car approaches, its glossy reflections appear naturally from the lights: long highlights along the bonnet
    curve, the fender shoulders, the windscreen, grille glints, a bumper band.
  - The lamp colour reflects on the bonnet edge, the bumper and the fenders. See `04`.
- **The lower body fades into the dark and the mist:** no hard bottom or side edge, ever.
- The UI overlay fades out during the hero shot (0.7 s) and returns for §7's verdict.

## 6b. Extra gloss: the realism stack (path tracing where it's doable)
Krish wants the car **extra glossy**, close to an offline render. Path tracing in the browser is real
(`three-gpu-pathtracer`), but it is *progressive*: it needs many frames of a still scene to clear its noise, so it
**can't run the animated parts** (blink, roll-in, HUD) at 60 fps. Build it in two tiers.

**Tier 1, required (real time, every frame)**
- **Paint:** physical material with clearcoat 1, clearcoat roughness ≈ 0.05, base roughness ≈ 0.35, metalness ≈ 0.6.
  Add a fine metallic-flake normal map at low strength.
- **Environment:** a dim studio HDRI, CC0 (e.g. a Poly Haven small studio, 1k), **bundled locally**, pre-filtered for
  reflections, environment intensity low. This is what puts long softbox highlights on the bonnet. Keep it dim enough
  that the car still reads as "in the dark".
- **Screen-space reflections** on the body and a **reflective wet floor** under the car (drei's reflector material
  or equivalent: blurred, low strength). The red eyes and beams reflect in the floor through the mist; that's the
  commercial shot.
- **Ambient occlusion** (e.g. N8AO) and **contact shadows** under the tyres.
- **Selective bloom** on emissive layers only, ACES tone mapping, temporal anti-aliasing so the highlights don't shimmer.
- **Lamp lenses:** transmission or physical glass with a slight roughness, so the rings refract and reflect inside them.

**Tier 2, optional (path tracing for the still moments only)**
- During the **engine-off hold** (§3) and the **final settled frame** before the HUD, the car is still. Try
  `three-gpu-pathtracer` there. It accumulates samples while the scene is still and stops when anything moves.
- **Hand-off to Tier 1:** when the eyes start opening, cross-fade from the path-traced frame to the raster frame over
  0.3 s.
- **Only ship Tier 2 if all of these hold** on an M-series MacBook Air:
  - It converges to a clean image in ≤ 2 s.
  - The cross-fade is invisible: same camera, same exposure, no colour or brightness jump. Check side-by-side frames.
  - It doesn't delay interactivity.

  Otherwise leave it behind a `?pt=1` flag and report the result honestly. Tier 1 alone must already look premium.

## 7. HUD → cockpit (≈ 3 s)
"Jarvis", in our palette: warm ink (`#EEEAE3`) plus the health colour. No cyan, no hex grids, no "SYSTEM ONLINE".
**Every HUD element is real data and becomes a real cockpit element.**

| t (s) | Beat |
|---|---|
| 0.0–0.8 | **Scan:** a thin line passes over the car; the paint traces into the x-ray linework (spec 01's layers), the lines drawing on along the edges. The eyes stay lit in their colour. |
| 0.6–1.6 | **Lock-on:** corner brackets snap onto engine, cooling, tyres and fuel in sequence (120 ms apart), each with a small label typing in a live value (`Coolant 135 °C`, `Engine · knock 99 %`). |
| 1.4–2.6 | **Assemble:** each label flies to its cockpit panel and grows into it (it is the same element, morphing). The camera swings to the cockpit's turntable framing (spec 01 view offset). The glass panels materialise. |
| 2.6–3.0 | **Verdict:** the status headline types in last, in the rung colour (`Stop safely`). The turntable starts. |

## 8. Mist
- **The quality bar is the mockup.** Implement it the way the mockup does, as layered, flowing fractal-noise
  textures: SVG `feTurbulence` tiles, or one full-screen fragment shader, whichever is cheaper.
  - Layers sit behind *and* in front of the transparent canvas. The car body hides the fog behind it.
  - Opacities, already reduced twice at Krish's request:

| Layer | Opacity | Flow period |
|---|---|---|
| back | 0.18 | 80 s |
| mid | 0.155 | 52 s |
| front | 0.18 | 34 s |
| puffs | peak 0.11 / 0.08 | 18–22 s |
| beam fog | 0.6 inside the beam, tinted by health | 11 s |

  - All layers flow sideways, are wispy and streaky, and fade toward the top.
- **It reacts to the car:**
  - **It parts:** the front layer opens around the bumper as the car arrives, then half closes.
  - **It's pushed aside:** two puffs are thrown out from the front corners at the start of the roll-in.
  - **It rushes past:** the near layer streams toward the lens during the roll.
  - **It's lit:** the beams light the mist in the health colour.
- **The landing particles:** on Launch, the landing page's particle ring may morph into this mist, but only if the
  result is indistinguishable from the mockup's fog. Otherwise, and that's the default: the **particles fade out over
  0.4 s and the fog fades in**.
- **Never** volumetric raymarching, and never a dense white wall.

## 9. Look and performance
- Film grain (about 8 %, overlay blend), a soft edge vignette, ACES tone mapping, exposure low. Selective bloom on
  emissive layers only.
- 60 fps on a MacBook Air (M-series) at 1440 × 900 in Chrome. If the average frame time goes over 20 ms for 2 s, drop
  the bloom resolution and the puff layers first.
- Load only the paired car type's painted and x-ray models (master rule). The hold screen is interactive before the
  model finishes loading; the car fades in when ready.

## 10. Order of work (pause after each)
1. **The hold scene:** lighting, unlit lamps, mist, UI. Screenshot it against `03` and `08`.
2. **The eyes:** the lamp build, the health colours, the villain blink. Record it at 60 fps; compare against `01`
   and `09`.
3. **Start → crank → catch** wired to live data (the real endpoint), including the failure and timeout paths.
4. **Roll-in, gloss and mist reactions.** Record; compare against `04` and `10`.
5. **HUD → cockpit morph**, the short version, Skip, reduced motion.
6. **Final checks:**
   - Tests pass.
   - A 60 fps recording of the whole run in each health colour.
   - The frame-time log.
   - A note of anything that falls short of the mockup.
