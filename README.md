# Aether — 3D Composition Studio

**A deterministic 3D composition editor and headless rendering tool for AI-assisted artwork.**

Aether lets artists and automated workflows specify *where things are* before asking an image model to decide *what they look like*. A scene is a short YAML file: figures, animals and props, the relations between them, and a film shot. Aether solves it and renders camera-aligned colour, depth, ink, mask and pose pictures for image models.

It runs locally, entirely in JavaScript: no image-generation API, account, CDN or build step. **Agents: read [AGENTS.md](AGENTS.md).** It is the whole path on one page.

> Geometry is deterministic. Artistic rendering is generative.

**Try it online:** [sheikkinen.github.io/aether](https://sheikkinen.github.io/aether/) (the studio with every CC0 character, animal, prop and move).

## What Aether can do

*Checked against the code on 2026-12-23. The scene file is specified once, in [AETHER_USAGE.md](AETHER_USAGE.md) § 3.*

**Scenes and output**
- A scene is one YAML file: 1–4 figures, up to 4 animals, 8 props, 8 close-ups, 32 constraints and 8 beats. Every bookkeeping key has a default, so a working scene is about 12 lines.
- Passes from one camera: RGB, depth (near = white), ink outlines, mask, an OpenPose-style pose pass (18 points) and `keypoints.json`; a background composite and close-up passes when the scene has them.
- Five studio picture sizes (1280×720, 1024×1024, 1536×1024 (the default), 1024×1536, 1920×1080), shared with the headless render.

**Figures and characters**
- A figure with no character is a plain, wingless mannequin. Characters: Mannequin, Angel (wings and halo), Conan, Yasmine, Nefertiti (`human`) and Nefertiti full figure (`human-full`). Conan and the Nefertitis are rigged MakeHuman bodies released as CC0 (`node tools/fetch-characters.mjs`). A character whose file is missing stands in as the mannequin, with a one-line warning.
- 25 joints, eight pose presets, the Quaternius move library or any BVH/glTF/GLB move, looks (mannequin, bare, textured) and skins.

**Animals and props**
- Thirteen CC0 animals with their clips and posable joints; props (a fallen Triceratops, a wooden cross, a hill) with contact points (`pin`, `rest`, `grip`).

**Composing from relations**
- `constraints:` instead of angles: `pose`, `on_ground`, `distance`, `left_of`, `face`, `look_at`, `reach`, `contact`, `attach`, `sit_on` (astride a horse or on a seat), and the qualities `sag`, `twist`, `arch`, `slump`. The report says each one is met or missed by how much.

**Camera and shot lists**
- Film shots in words (`camera: {shot: "medium two-shot, low angle, on conan and nefertiti"}`): extreme close-up to extreme wide, two-shots (medium, close or full), over the shoulder; angles, sides and lenses. A two-shot's sides are measured from the pair's own line, so both faces show.
- `beats:` is a shot list of up to 8 pictures of one set and cast, each with its shot, narration flag and own constraints, and `node render.mjs scene.yaml out/ --beats` renders them all. It follows a cut-scene plan's frames ([docs/cutscene-to-aether.md](docs/cutscene-to-aether.md)).

**Studio and tools**
- The studio edits all of it, including the Constraints, Viewpoints and Beats cards. It can draw through a running ComfyUI and open your own props and rigged characters from disk ([docs/studio.md](docs/studio.md)).
- Errors print as one line and a hint (`--debug` for the stack). 27 fast test files (`npm test`); no downloads or GPU needed.

## Minimal scene

```yaml
figures:
  - {name: Conan, character: conan}
  - {name: Nefertiti, character: human}
constraints:
  - distance: [conan, nefertiti]
    metres: 1.4
  - face: conan
    toward: nefertiti
  - face: nefertiti
    toward: conan
  - on_ground: conan
camera: {shot: "medium two-shot, on conan and nefertiti"}
```

## Render it

Requires Node.js 18 or newer; nothing to install.

```bash
node tools/fetch-characters.mjs              # once: Conan and Nefertiti (CC0, 59 MB) into dist/models/
node render.mjs scene.yaml out/ --strict     # out/aether-rgb.png, depth, ink, mask, pose, keypoints.json, scene.yaml
```

`--strict` exits 1 when a constraint is missed; the report lines are on standard error. Without the fetch, Conan and Nefertiti render as the plain mannequin. Animals: `node tools/fetch-animals.mjs`. Props: `gh release download props-cc0 -R sheikkinen/aether -D dist/models/props`.

The studio: `npm start`, then open [http://127.0.0.1:8080](http://127.0.0.1:8080).

## Where everything else is

| You want | Read |
|---|---|
| The whole agent path: scenes, characters, names, constraints, shots, beats, errors | [AGENTS.md](AGENTS.md) |
| Every field of the scene file, the CLI, coordinates and camera maths | [AETHER_USAGE.md](AETHER_USAGE.md) |
| A cut-scene plan turned into beats | [docs/cutscene-to-aether.md](docs/cutscene-to-aether.md) |
| The studio, pose import, moves, animals, props, own files, ComfyUI drawing, looks and textures | [docs/studio.md](docs/studio.md) |
| Architecture, rendering, the skinned body export, verification, history and scope | [docs/internals.md](docs/internals.md) |
| Plans of the larger parts | [docs/](docs/) (animals, props, skins, local character files, GitHub Pages) |

## Third-party components

Three.js and js-yaml are bundled with their MIT license notices in `dist/vendor/`. The characters, animals and props are CC0 and come from this repository's releases (`characters-cc0`, `animals-cc0`, `props-cc0`), each with its `LICENSE.txt`. The original project archive does not yet include a separate root license for Aether's own code. Public availability alone should not be treated as an open-source license; add the project's chosen license before distributing it as open source.
