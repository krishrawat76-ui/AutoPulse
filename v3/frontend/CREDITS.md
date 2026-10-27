# Credits (frontend)

The dashboard shows the car credits in its Credits dialog (the version tag at the foot of the icon rail).

## Car models

Five cars, each in two versions built from the same source: the x-ray line art (`public/models/<type>.glb`) and,
for the launch intro, the painted car (`public/models/paint/<type>.glb`). Both are made by
`blender/convert_models.py` (the painted one with `--paint`) from the originals, downloaded into `blender/source/`.

| Car | Model | Author | Licence |
|-----|-------|--------|---------|
| Sedan | [Generic Sedan Car](https://sketchfab.com/3d-models/58c33766470d46e7b2aed542650494e5) | MMC Works | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| SUV | [MMC Generic Small SUV Car](https://sketchfab.com/3d-models/5db696c6ed5d4bdc87905c1040fa072a) | MMC Works | CC BY 4.0 |
| Coupe | [Generic Sport Coupé Car](https://sketchfab.com/3d-models/820a13c4831c41959ce75e6c2014e882) | MMC Works | CC BY 4.0 |
| Pickup | [Lightbody Lifted '85](https://sketchfab.com/3d-models/67beae18c3d24be68f9c8f0ec382d8e3) | Daniel Zhabotinsky | CC BY 4.0 |
| Hatchback | [Generic passenger car pack](https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5) (the hatchback) | Comrade1280 | CC BY 4.0 |

Changes: re-oriented and scaled; x-ray: textures removed, parts reclassified, line art extracted, radiator /
battery / fuel system (and engine where absent) added; painted: wheels grouped on their axles, lamps renamed,
geometry compressed (meshopt) and textures re-encoded as WebP at 1024 px (`scripts/build-paint.sh`).

The ignition intro's hero car (`public/models/paint/coupe-hero.glb`) is the Coupe above, **modified**
(`scripts/build-hero.sh`): its front lamp zone rebuilt round the project's own lamp images (the old lamp parts
removed, a brow raised above each lamp, a recess, rim and glass added; the opening cut at load time). The rest of
the car is unchanged. Lamp images: Krish's own (`public/intro/lamp/`).

## Sound

`public/audio/starter.mp3` and `public/audio/idle.mp3` are synthesized for this project by
`scripts/synth-audio.py` (no recordings used): CC0.

## Fonts

| Font | Where | Licence |
|------|-------|---------|
| Geist, Geist Mono (Vercel), via Google Fonts | dashboard, vehicle panel | SIL Open Font License 1.1 |
| Space Grotesk, JetBrains Mono (self-hosted in `public/fonts/`) | landing page | SIL Open Font License 1.1 |
| [Mrs Saint Delafield](https://fonts.google.com/specimen/Mrs+Saint+Delafield) (Alejandro Paul), via `@fontsource` | the loader's signature: its letters are baked into `index.html` as outlines (`scripts/loader/`), so no font file ships | SIL Open Font License 1.1 (`public/fonts/OFL-MrsSaintDelafield.txt`) |
| Geist 500, latin (self-hosted in `public/fonts/`) | the loader's caption | SIL Open Font License 1.1 (`public/fonts/OFL-Geist.txt`) |

## Libraries added in v4

| Library | Use | Licence |
|---------|-----|---------|
| three.js `EffectComposer`, `UnrealBloomPass`, `OutputPass`, `RoomEnvironment`, `RectAreaLightUniformsLib`, `OrbitControls`, `MeshoptDecoder` | launch intro, stage | MIT |
| [glTF Transform](https://gltf-transform.dev) (dev) | compressing and checking the painted models | MIT |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) (dev) | decoding them in the alignment check | MIT |
| [Playwright](https://playwright.dev) (dev) | end-to-end checks in `e2e/` | Apache 2.0 |
| [opentype.js](https://opentype.js.org) (dev) | turning the signature font into outlines (`scripts/loader/glyphs.mjs`) | MIT |
| [sharp](https://sharp.pixelplumbing.com) (dev) | rasterising the outlines for the guide path and the checks | Apache 2.0 |

The landing page's own credits (techniques and libraries) are in the v3 README.
