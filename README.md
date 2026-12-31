# Aether — 3D Composition Studio

**A deterministic 3D composition editor and headless rendering tool for AI-assisted artwork.**

Aether lets artists and automated workflows specify *where things are* before asking an image model to decide *what they look like*. A scene is a short YAML file: figures, animals and props, the relations between them, and a film shot. Aether solves it and renders camera-aligned colour, depth, ink, mask and pose pictures for image models.

It runs locally, entirely in JavaScript: no image-generation API, account, CDN or build step. **AI agents: start at [For AI agents](#for-ai-agents)**, then [AGENTS.md](AGENTS.md), the whole path on one page.

> Geometry is deterministic. Artistic rendering is generative.

**Try it online:** [sheikkinen.github.io/aether](https://sheikkinen.github.io/aether/) (the studio with every CC0 character, animal, prop and move).

## For AI agents

Three routes, by what the agent has. The scene file is the same on every route: [AGENTS.md](AGENTS.md) § 2–8 (start with the 12-line minimal scene).

**Downloadable instructions:** [AETHER_RENDER_COOKBOOK.md](AETHER_RENDER_COOKBOOK.md), one file with every route, a verified smoke test, fallbacks for sessions without some network, and the acceptance checklist. Hand an agent [its copy on the site](https://sheikkinen.github.io/aether/AETHER_RENDER_COOKBOOK.md) or [the raw file](https://raw.githubusercontent.com/sheikkinen/aether/main/AETHER_RENDER_COOKBOOK.md).

**(a) A browser, no shell** (ChatGPT agent, Claude in a browser): put the scene YAML, URL-encoded, after `render.html#yaml=` and open the link. The page renders on the CPU (no WebGL needed) and shows the colour, depth and pose pictures side by side, then as plain text the constraint report (`met` or `missed` by how much), any `readable:` warning, and any error with a `Hint:` line. The line `Status: done, nothing missed; no clipping` (or `; CLIPPING:` with the worst part in a body, or `Status: error`) tells when it is finished; each picture has a Download PNG link. `render.html#beats&yaml=…` renders every beat of a shot list in a row. The scene never leaves the browser: everything after `#` stays on the page. A worked link, Conan and Nefertiti in a medium two-shot:

[Open the worked link](https://sheikkinen.github.io/aether/render.html#yaml=figures%3A%0A%20%20-%20%7Bname%3A%20Conan%2C%20character%3A%20conan%7D%0A%20%20-%20%7Bname%3A%20Nefertiti%2C%20character%3A%20human%7D%0Aconstraints%3A%0A%20%20-%20%7Bon_ground%3A%20conan%7D%0A%20%20-%20%7Bdistance%3A%20%5Bconan%2C%20nefertiti%5D%2C%20metres%3A%200.7%7D%0A%20%20-%20%7Bface%3A%20conan%2C%20toward%3A%20nefertiti%7D%0A%20%20-%20%7Bface%3A%20nefertiti%2C%20toward%3A%20conan%7D%0Acamera%3A%20%7Bshot%3A%20%22medium%20two-shot%2C%20on%20conan%20and%20nefertiti%22%7D%0A)

```
https://sheikkinen.github.io/aether/render.html#yaml=figures%3A%0A%20%20-%20%7Bname%3A%20Conan%2C%20character%3A%20conan%7D%0A%20%20-%20%7Bname%3A%20Nefertiti%2C%20character%3A%20human%7D%0Aconstraints%3A%0A%20%20-%20%7Bon_ground%3A%20conan%7D%0A%20%20-%20%7Bdistance%3A%20%5Bconan%2C%20nefertiti%5D%2C%20metres%3A%200.7%7D%0A%20%20-%20%7Bface%3A%20conan%2C%20toward%3A%20nefertiti%7D%0A%20%20-%20%7Bface%3A%20nefertiti%2C%20toward%3A%20conan%7D%0Acamera%3A%20%7Bshot%3A%20%22medium%20two-shot%2C%20on%20conan%20and%20nefertiti%22%7D%0A
```

Change the YAML, open the new link, read the report, fix what it says, open again. A scene too long for a link (about 2,000 characters) goes compressed as `#z=` ([AGENTS.md](AGENTS.md) § 1 has the one-line Python that writes it); plain `#yaml=` is the first choice.

**(b) A shell and the network** (Claude Code, Codex): clone, fetch the CC0 bodies, render, look at the pictures:

```
git clone https://github.com/sheikkinen/aether && cd aether
node tools/fetch-characters.mjs && node tools/fetch-animals.mjs
node render.mjs scene.yaml out --strict
```

The full loop and every error's fix are in [AGENTS.md](AGENTS.md).

**(c) No network and no browser:** not supported. Aether needs its body and animal files from the releases (an attached zip of the repository and the release files works as route (b); see AGENTS.md "No network?").

## What Aether can do

*Checked against the code on 2026-12-23. The scene file is specified once, in [AETHER_USAGE.md](AETHER_USAGE.md) § 3.*

**Scenes and output**
- A scene is one YAML file: 1–4 figures, up to 4 animals, 8 props, 8 close-ups, 32 constraints and 8 beats. Every bookkeeping key has a default, so a working scene is about 12 lines.
- Passes from one camera: RGB, depth (near = white), ink outlines, mask, an OpenPose-style pose pass (18 points) and `keypoints.json`; a background composite and close-up passes when the scene has them.
- Five studio picture sizes (1280×720, 1024×1024, 1536×1024 (the default), 1024×1536, 1920×1080), shared with the headless render.
- A render page for browser agents: `render.html#yaml=<scene>` draws the scene on the CPU and prints its report as text ([For AI agents](#for-ai-agents)).

**Figures and characters**
- A figure with no character is a plain, wingless mannequin. Characters: Mannequin, Angel (wings and halo), Conan, Yasmine, Nefertiti (`human`) and Nefertiti full figure (`human-full`). Conan and the Nefertitis are rigged MakeHuman bodies released as CC0 (`node tools/fetch-characters.mjs`). A character whose file is missing stands in as the mannequin, with a one-line warning.
- A child, a mermaid and a female centaur (B-39): `child` (a dressed girl of nine), `mermaid` (a fish tail that bends with the legs' pose) and `centaur` (a woman on a horse: `horse: {clip: Gallop, time: 0.3}` plays the horse's clip while her own pose or `motion:` moves her).
- 25 joints, eight pose presets, the Quaternius move library or any BVH/glTF/GLB move, looks (mannequin, bare, textured) and skins. `height:` 1.4–2.1 m scales a figure about the floor, so he can stand a head taller than she.

**Animals and props**
- Thirteen CC0 animals with their clips and posable joints; props (a fallen Triceratops, a wooden cross, a hill) with contact points (`pin`, `rest`, `grip`).

**Composing from relations**
- `constraints:` instead of angles: `pose`, `on_ground`, `distance`, `left_of`, `face`, `look_at`, `reach`, `contact`, `attach`, `sit_on` (astride a horse or on a seat), and the qualities `sag`, `twist`, `arch`, `slump`. The report says each one is met or missed by how much.
- Hands (B-25): `elbow:`, `knee:` and `palm:` words on a reach, grips (`hands: {right: point}`: fist, point, grasp, pinch, open, interlaced, flat), `hold_hands` (clasp, interlaced or round a wrist, also between riders), `overlap:` report lines for figures placed by hand (clear, touch or how deep; `--strict` fails past 3 cm), close-ups on a body part (`close-up, on seraph.rightHand and devil.leftHand`) and `render.mjs --solve-only` (no pictures, under 2 s; a pair word on skinned bodies up to about a minute).
- Praying hands (B-27): `contact` on a figure's own two hands presses them flat, palm to palm, fingers up, heels and fingertips together, and the line says by how much (`met (0.0 cm, palms 1°, fingers 1° from up, 0° apart, tips 1.1 cm, thumbs in)`); new hand points `leftFingertips`, `leftHeel`, `leftThumb`, and `leftHand` is the palm on every body; `fingers: up|forward|down` on any hand contact. Hand close-ups hold the whole hand, full shots the body as posed (kneeling too), a lone figure gets its `overlap:` line, and the render page draws each named close-up.
- Two figures (B-32 to B-38): `embrace`, `kiss` and `carry` place a pair. Each body is filled with balls fitted inside its own skin; every placement reads one ball distance with one limit (0.5 cm), each pair word names the parts it brings together, and one clearing pass after the pair words lowers what still overlaps. The report's `skin:` lines judge the result on the real skin ([AGENTS.md](AGENTS.md), Two figures).
- A hand prop (B-26): `props: [{prop: hand, joint: wristR}]` gives any figure (the mannequin, the Angel, Yasmine, a body from a file) a hand with fingers, Nefertiti's, mirrored for the left, so every grip and `hold_hands` shows on it.

**Camera and shot lists**
- Film shots in words (`camera: {shot: "medium two-shot, low angle, on conan and nefertiti"}`): extreme close-up to extreme wide, two-shots (medium, close, cowboy (knees up) or full), over the shoulder; angles, sides and lenses. A two-shot's sides are measured from the pair's own line, so both faces show. A low or worm's-eye angle that the floor would flatten moves in with the wide lens, so it still looks up.
- `beats:` is a shot list of up to 8 pictures of one set and cast, each with its shot, narration flag and own constraints, and `node render.mjs scene.yaml out/ --beats` renders them all. It follows a cut-scene plan's frames ([docs/cutscene-to-aether.md](docs/cutscene-to-aether.md)).

**Studio and tools**
- The studio edits all of it, including the Constraints, Viewpoints and Beats cards. It can draw through a running ComfyUI and open your own props and rigged characters from disk ([docs/studio.md](docs/studio.md)).
- Errors print as one line and a hint (`--debug` for the stack). 52 fast test files (`npm test`); no downloads or GPU needed.

## Minimal scene

```yaml
figures:
  - {name: Conan, character: conan}
  - {name: Nefertiti, character: human}
constraints:
  - distance: [conan, nefertiti]
    metres: 0.7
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

## Props

A scene has two kinds of props. **Figure props** are held or worn: they go in a figure's own `props:` list, at most 8,
and follow its pose. **Scene props** stand on their own: they go in the scene's top-level `props:` list, at most 8, each
needing `model`, `position`, `turn` and `size` (`size: 1` for a prop with contact points, such as the cross). Constraints name them as `prop:<model>` (or `prop1`..`prop8`).

```yaml
figures:
  - character: conan
    position: [0, 0, 0]
    preset: standing
    props:
      - prop: knife                    # on its default joint (wristR), in the right hand
      - {prop: sword, joint: wristL}   # any figure prop may name another joint; offset, turn, scale where listed
      - {prop: horns, shape: ram}
      - {prop: tail, shape: curl, tip: plain, color: '#3a1010'}
props:
  - {model: cross, position: [-1.6, 0, -0.8], turn: 0, size: 1}
  - {model: local:bench.glb, position: [1, 0, 0], turn: 90, size: 1}   # your own .glb beside the scene
constraints:
  - {attach: conan.leftWrist, to: prop:cross.leftNail}
```

**Reference.** "Code" means Aether builds the prop itself and needs no file; a release is where its model comes from
(`node tools/fetch-characters.mjs` fetches the character and prop models; `props-cc0` holds the scene props). A prop
whose model is missing is skipped with one warning.

| Prop | Kind | Attaches to (default) | Options | Model |
|---|---|---|---|---|
| `halo` | figure | `head` | `joint`, `offset`, `turn`, `scale` | code |
| `sword` | figure | `wristR` | `joint`, `offset`, `turn` (default `[150, 0, 0]`: blade down and forward), `scale` | code |
| `knife` | figure | `wristR` | as `sword`: a long plain knife, grip and blade, no guard | code |
| `wings` | figure | `wingL` + `wingR` on the back | `offset` (both roots, x mirrored), `scale`; posed by `joints.wingL/wingR` | code |
| `arms` | figure | a second pair of shoulders | none; posed by `shoulder2L`, `elbow2L`, `wrist2L` and the right side's | code (copies the body's arms) |
| `hand` | figure | `wristR` (`wristL`, `wrist2L`, `wrist2R`) | `joint`, `scale`; takes the figure's `hands:` grip | `characters-cc0` (`hand.json/.bin`) |
| `horns` | figure | the skull at the temples | `shape`: `curved`, `ram`, `straight`; `color`; `scale` | `props-cc0-2` (`horns.json/.bin`), draft |
| `tail` | figure | the lower back | `shape`: `hang`, `curl`, `raise`, `wrap`; `tip: plain`; `color`; `scale` | `props-cc0-2` (`tail.json/.bin`), draft |
| `genitals` | figure | `root` (the pelvis) | `pose`: `hang`, `lift`, `rise`, `curve-left`, `curve-right`; `offset`; `scale`; wears the body's skin colour | `props-cc0-2` (`genitals.json/.bin`), draft |
| `triceratops` | scene | its points `skull`, `hornTip`, `frill`, `ribcage`, `pelvis`, `tail` | `position`, `turn`, `size` | `props-cc0` |
| `cross` | scene | its points `leftNail`, `rightNail`, `feetNail` (pins), `footrest` (rest), `top` | `position`, `turn`, `size` | `props-cc0` |
| `hill` | scene, terrain | its point `crest`; `on_ground` stands things on its surface | `position`, `turn`, `size` | `props-cc0` |
| `local:<file>` | scene | named `points:` you give it | `position`, `turn`, `size`, `points` | your own `.glb` |

Not a scene word: the **breast add-on**
(`breast-addon-cup1.npz`, `props-cc0-2`) is laid on a body when the body is built (game-engine
`explorations/aether-breast-prop/breast_prop.py`); `lyra-big.glb` in `characters-cc0-2` is one such body. Every
option in full, with each prop's placement rules: [AETHER_USAGE.md](AETHER_USAGE.md) § "Props" (figure props) and
§ "Constraints" (scene props and their points). In the studio, scene props are in the **Add…** menu; figure props are
written in **Scene YAML → View / edit scene**.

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
