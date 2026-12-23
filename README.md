# Aether — 3D Composition Studio

**A deterministic 3D composition editor and headless rendering tool for AI-assisted artwork.**

Aether lets artists and automated workflows specify *where things are* before asking an image model to decide *what they look like*. It constructs a procedural articulated mannequin, poses it in three dimensions, and exports camera-aligned reference, depth and pose images for use in downstream image-generation workflows.

The application runs locally, entirely in JavaScript. No image-generation API, external model, account, CDN or build process is needed to use it.

> Geometry is deterministic. Artistic rendering is generative.

**Try it online:** [sheikkinen.github.io/aether](https://sheikkinen.github.io/aether/) (the studio with the CC0 animals, props and moves; private character bodies are loaded from your own disk).

## What Aether can do

*Checked against the code on 2026-12-23. Details and limits: [AETHER_USAGE.md](AETHER_USAGE.md).*

**Scenes and output**
- A scene is one YAML file (version 2; version 1 still opens): 1–4 figures, up to 4 animals, 8 props, 8 close-ups and 32 constraints.
- Passes from one camera: RGB, depth (near = white), ink outlines, mask, an OpenPose-style pose pass (18 points) and `keypoints.json`; a background composite and close-up passes when the scene has them.
- Five studio picture sizes (1280×720, 1024×1024, 1536×1024, 1024×1536, 1920×1080), shared with the headless render.
- The studio exports each pass, All passes as a ZIP, Save view and the scene YAML, and edits the YAML in place.

**Figures, moves and looks**
- Characters: Angel, Conan, Yasmine, Nefertiti and Nefertiti (full figure); skinned bodies when their files are present.
- 25 joints with X/Y/Z sliders, including wings and a second pair of arms; eight pose presets.
- Moves: the Quaternius move library, or any BVH, glTF or GLB move with automatic bone maps (Mixamo/CMU, Daz Genesis, SMPL, Unreal, Rigify, custom); any moment of a move.
- Looks: mannequin, bare or textured (eight drawn views or a baked skin); several skins per character (`skin:`).
- Props carried on joints: halo, sword, wings, a second pair of arms.

**Animals and props**
- Thirteen CC0 animals (twelve Quaternius animals and a standing Triceratops skeleton), each with its clips and posable joints (`joints:`).
- Scene props: a fallen Triceratops skeleton, a wooden cross and a hill (terrain), each placed, turned and sized.
- Contact points on props: `pin`, `rest` or `grip`, with a facing; Add point by clicking on a prop.

**Composing from relations**
- `constraints:` instead of angles: `pose`, `on_ground` (also on the hill's slope), `distance`, `left_of`, `face`, `look_at`, `reach`, `contact`, `attach`. Solve poses everyone; `constraint_report:` gives each constraint as met or missed by how much.
- `attach` fixes a wrist, ankle, sole, hand or foot to a prop's point; the body is fitted to all its points and settles under its own weight (no simulation).
- Pose qualities with a strength: `sag`, `twist`, `arch`, `slump`.
- Joint limits per skeleton; elbows and knees bend one way; fingers are never changed.
- A collision report (clear, touches, or how far inside a prop) and a warning when a head turn or pose change is too small to see in the chosen shot.

**Camera**
- Perspective or orthographic, orbit, zoom, pan, roll, named views.
- Film shots by name (`camera.shot`): extreme close-up to extreme wide, two-shot, over the shoulder; eye level, high, low, bird's eye, worm's eye, Dutch; front, three-quarter, profile, behind; wide, normal or telephoto lens. The Viewpoints card applies them at once.

**Pictures, close-ups and drawing**
- An overlay with fade and a background picture.
- Close-ups kept at their own camera; the render lays a close-up's drawn picture back onto the body part it shows.
- The Draw card sends the passes to a running ComfyUI (z-image depth or pose, klein reference, z-image text), with a second chained step, seeds and the exact workflow saved with each result; `node draw.mjs` does the same from the command line.

**Your own files and the command line**
- Import a scene with its pictures and moves, or a single move file; Character files… and Character folder… load bodies, skins and drawn views from disk into the tab only.
- **Prop file…** turns any `.glb`/`.gltf` into a prop (with Add point for contact points); **New character…** turns a rigged, skinned body (MakeHuman/MPFB, Mixamo, Daz, SMPL, Unreal, Rigify) into a character that poses, solves and settles like the others. Scenes name them `local:<file name>`; **Find file…** asks for a missing one.
- `node render.mjs` (scene or pose id, `--closeup`, `--strict`), `node draw.mjs`, pose import, OpenPose fitting, floor contacts, pose views and a shadow pass.
- 25 fast test files (`npm test`) with stand-ins for ComfyUI, animals, props and skeletons; no downloads or GPU needed.

## Quick start

Requirements: Node.js 18 or newer and a modern browser.

From a checkout of this repository:

```bash
npm start
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080).

Optional downloads, both CC0 and kept out of the repository: `node tools/fetch-motions.mjs` (the library of human moves, 15 MB, into `dist/motions/`) and `node tools/fetch-animals.mjs` (twelve Quaternius animals, 12 MB, into `dist/models/animals/`). The standing Triceratops (CC0, Smithsonian) is not on Poly Pizza: `gh release download animals-cc0 -R sheikkinen/aether -p triceratops-standing.glb -D dist/models/animals`. Without them the move menu offers only imported files and the animal menu shows every animal as missing.

There is no dependency installation step: Three.js and js-yaml are bundled in `dist/vendor/`. The frontend is a static application served by a small local HTTP server. The server binds to loopback by default.

## Interactive composition editor

- **Pose:** 25 joints (`dist/rig.js` `JOINTS`), including the root, waist (spine), chest, neck, head, limb joints, two independent wings and a second pair of arms (shown only on a figure that wears them). The chest bends the trunk above the waist, so a back can curve or arch. Each joint has local X, Y and Z rotation controls.
- **Mannequin:** procedural plate armour, clothed limbs, draped gown, paired feathered wings and optional broken halo.
- **Presets:** standing Guardian, axial Reclining, Flight, Carrying, Fetus, and three floor poses: Kneeling, On all fours and Jack-O (the chest-down, hips-up crouch). Each is a file in `dist/poses/`.
- **Camera:** orbit, pan, zoom, perspective and orthographic projection, field-of-view control and six predefined viewpoints.
- **Inspection:** RGB, depth and pose preview modes; optional floor grid and joint markers.
- **Scene files:** export, import, edit and validate YAML scene specifications. Every field is described in one place: [AETHER_USAGE.md § 3](AETHER_USAGE.md#3-scene-contract-version-2).
- **Moves:** any figure can take one of 86 library moves (walk, sword attack, kneeling, sitting...) and be scrubbed through it with a *Moment* slider; see [Moves and moments for figures](#moves-and-moments-for-figures).
- **Animals:** up to four animals (horse, deer, wolf and nine more), each posed by its own moves at a moment; see [Animals](#animals).
- **Pose import:** *Import* also takes a BVH, glTF or GLB file (Mixamo, CMU, Daz and Poser, SMPL, Unreal and Rigify skeletons): the selected figure takes its pose and keeps the file as its motion, so its moves join the move menu; `tools/pose-import.mjs` does the same from the command line and `tools/openpose-fit.mjs` reads OpenPose keypoints. See `docs/openpose-to-aether.md`.
- **Exports:** individual PNG files or one ZIP containing the aligned image passes and scene YAML. Preview-only helpers are excluded from the exported images. *Save view* in the viewport toolbar saves the pass on screen (RGB, depth or pose) as a PNG at the output size, as it shows: with the background behind an RGB view and the overlay at its fade when it is on (the plain pass exports leave them out).

Try **Reclining · axial** followed by the **Head-end** camera preset to reproduce the composition study that motivated this project. Switch to Top or Side to inspect the geometry before rendering.

## Headless rendering

The same mannequin and rendering logic are available from the command line:

```bash
node render.mjs reclining output/
```

Or render a saved scene:

```bash
node render.mjs examples/reclining.yaml output/
```

The first argument is a pose id from `dist/poses/` (`standing`, `reclining`, `flight`, `carrying`, `fetus`, `kneeling`, `on-fours`, `jack-o`) or the path to a scene YAML file (version 1 or 2). The optional second argument specifies the output directory; `--closeup <name>` renders from a close-up's camera and `--strict` refuses a size the studio lacks and fails on a missed constraint.

```text
output/
├── aether-rgb.png
├── aether-depth.png
├── aether-ink.png          ink outlines where depth jumps
├── aether-mask.png
├── aether-pose.png
├── keypoints.json          each figure's 18 pose points in pixels
├── scene.yaml              the scene as rendered (solved constraints and camera written in)
├── aether-scene.png        only with a background picture
└── aether-closeups.png     only with close-up pictures (and aether-closeups-mask.png)
```

`AETHER_FLAT=1` also writes `aether-flat.png` and `aether-uv.bin`.

| Pass | Purpose |
| --- | --- |
| RGB | A shaded composition reference for image-to-image generation |
| Depth | An 8-bit, scene-normalized linear camera-space depth image; near is white, background is black |
| Pose | OpenPose-style visualization of 18 projected human keypoints |
| YAML | Reproducible scene state, including the exact camera and joint settings |

The CLI uses the software rasterizer and emits a JSON summary on standard output, including the output directory, resolution and available image passes. It does not require WebGL, a browser or native graphics dependencies.

RGB shading may differ from the interactive WebGL renderer. All three PNG exports use the specified output resolution and the same camera.

## Scene specification

A scene is a versioned YAML document with local joint rotations (Euler angles in degrees), the root elevation, camera parameters, output resolution and display flags.

This is an illustrative excerpt; use `examples/reclining.yaml` or export a complete scene from the editor for actual rendering.

```yaml
version: 1
preset: reclining
name: Reclining
rootY: 0.45
joints:
  root: [-90, 0, 0]
  spine: [0, 0, 0]
  neck: [0, 0, 0]
  head: [-25, 42, 0]
  shoulderL: [0, 0, 80]
  shoulderR: [0, 0, -80]
  # Remaining joint values are omitted in this excerpt.
halo: true
floor: true
skeleton: false
resolution: [1280, 720]
camera:
  position: [0, 1.05, -3.0781530149438656]
  target: [0, 0.48, -0.06235147006562114]
  fov: 42
  projection: perspective
  orthoScale: 3.6
```

This document is the reusable description of the scene. The image passes are derived artifacts, not the authoritative source of the composition.

## Importing poses

The editor's *Import* button takes a scene YAML, or a BVH, glTF or GLB file, whose first frame (or first animation's
start) poses the selected figure. It keeps the figure's character, wings and place, and faces it front. The command
line picks any frame and writes an Aether pose file (put it in `dist/poses/` and list it in `index.yaml` to make it a preset):

```bash
node tools/pose-import.mjs walk.bvh pose.yaml --frame 500 --character yasmina
node tools/pose-import.mjs model.glb pose.yaml --animation 3 --time 0.4
node tools/openpose-fit.mjs front.json pose.yaml --view front --second side.json --second-view side
```

Options of `pose-import.mjs`: `--frame N` (BVH), `--animation N` and `--time S` (glTF), `--up z` for Z-up files,
`--keep-heading` to keep the file's facing, `--map NAME|map.yaml` when the skeleton's bone names are not recognised
(an error names the missing ones), `--character` to stand the pose on that body's feet, and `--name`. The skeleton is
matched by aiming each Aether limb along the file's bone, so a file's proportions and rest pose do not matter.
`openpose-fit.mjs` fits a pose to OpenPose keypoint JSON (COCO-18, BODY_25, COCO-17 or whole-body); one view leaves
depth a guess, a second view of the same moment settles it. Method, sources and measured accuracy are in
`docs/openpose-to-aether.md`.

## Moves and moments for figures

Any figure can take a move from the library: with the figure chosen in the scene list, the *Move* menu lists 86 moves of Quaternius's Universal
Animation Library 1 and 2 (CC0): walk, jog, sprint, sword attacks and blocks, punches, sitting, kneeling, crouching,
dances, deaths, spells, farm work, zombie moves... and a **Moment** slider in seconds: drag it and the figure plays
through the move in place, its feet kept on the floor, as an animal does. The library is not part of the repository:

```bash
node tools/fetch-motions.mjs
```

puts its two files (15 MB) in `dist/motions/`. Your own BVH, glTF or GLB files work too: importing one onto a figure
adds its moves to the menu. Joint edits made afterwards stay until the moment is
moved again; *Clear motion* keeps the pose and forgets the file. The scene file records it beside the joints:

```yaml
motion: {file: walk.glb, clip: Walk, time: 0.4}
```

The joints remain what a render uses, so a headless render needs no motion file. When a scene is loaded again the
editor finds its motion file the way it finds pictures: one already open (the library always is), one chosen together
with the scene, else `dist/motions/` (put your own motion files there too).

## Animals

A scene can hold up to four animals beside its figures (added from the *In the scene* menu; `animals:` in the scene
file). An animal
is posed by its own moves rather than by Aether's joints: each entry names the model, one of its moves (`clip`) and a
moment in it in seconds, plus a place, a turn about the vertical in degrees and a size against its natural one:

```yaml
animals:
  - {model: horse, clip: Gallop, time: 0.3, position: [1.2, 0, 0], turn: 90, size: 1}
```

Animals show in the RGB and depth passes and in Draw's prompt ("A brown horse galloping."); the pose pass leaves them
out, since OpenPose has no animal skeleton. The twelve models (horse, white horse, donkey, cow, bull, alpaca, deer,
stag, wolf, fox, husky, Shiba Inu; twelve or thirteen moves each: walk, gallop, jump, eat, idle, kick, headbutt,
death...) are Quaternius's Ultimate Animated Animal Pack, CC0. They are not part of the repository:

```bash
node tools/fetch-animals.mjs
```

puts them in `dist/models/animals/`. Until then an animal shows in the menu as "(model missing)".

The **Triceratops skeleton** (`triceratops-standing`) is a thirteenth animal with its own rig: the Smithsonian scan
(CC0) re-posed standing in game-engine `content/models/triceratops-standing/`, 20 bones, 28,000 triangles, wearing
its scan picture. It has no moves: its one clip, `Stand`, is the pose it was built in, and it is shaped through its
joints: neck, skull, tail (the four tail bones share the turn), and each leg's shoulder or hip, elbow or knee and foot,
with the farm animals' ids (`neck`, `head`, `tail`, `frontShoulderL`, `frontKneeL`, `frontFootL`, `hipL`, `kneeL`,
`hindFootL` and the same with `R`). It is not fetched by `tools/fetch-animals.mjs`; copy `triceratops-rigged.glb` to
`dist/models/animals/triceratops-standing.glb`. The fallen skeleton stays a prop.

```yaml
animals:
  - {model: triceratops-standing, clip: Stand, time: 0, position: [3, 0, 0], turn: 90, size: 1,
     joints: {neck: [-30, 0, 0], frontShoulderL: [-35, 0, 0]}}
```

## Props

A scene can hold up to eight props: fixed meshes with no moves, placed, turned and sized (added from the *In the scene*
menu; the scene file's top-level `props:`, apart from a figure's own `props:`, which are things it carries). Size 1 is
the thing at its own size; it stands centred on the floor and wears its own base-colour picture:

```yaml
props:
  - {model: triceratops, position: [3.2, 0, 0], turn: 0, size: 1}
```

Props show in the RGB and depth passes and in Draw's prompt ("A fallen triceratops skeleton lying on its side."); the
pose pass leaves them out. The first is a fallen Triceratops skeleton scanned by the Smithsonian Institution, National
Museum of Natural History (Smithsonian Open Access, CC0 1.0), reduced to 28,000 triangles. The files are not part of
the repository: the page takes them from the `props-cc0` release, and a local copy gets them with

```bash
gh release download props-cc0 -R sheikkinen/aether --dir dist/models/props
```

Until then a prop shows in the menu as "(model missing)". Plan: [docs/props-plan.md](docs/props-plan.md).

The wooden cross (contact points for `attach`, B-20) and the hill (terrain: `on_ground` stands things on its surface,
B-21) are built in Blender and are in the `props-cc0` release. A prop with contact points keeps size 1. Constraints,
pose qualities (`sag`, `twist`, `arch`, `slump`) and the readability warning are described in
[AETHER_USAGE.md](AETHER_USAGE.md) § 3.

## Props and characters from files

**Prop file…** and **New character…** (under *In the scene*) open a `.glb` or `.gltf` from your disk, with no code
and no upload. A prop file becomes a prop like the built-in ones, and *Add point* gives it contact points. A rigged,
skinned body (a MakeHuman/MPFB `game_engine`, Mixamo, Daz Genesis, SMPL, Unreal or Rigify skeleton, found by the bone
maps) becomes a character that poses, solves and settles like the others and wears its own picture. The scene names
them `local:<file name>`; a scene opened without the files still opens, and **Find file…** asks for them. Details:
[AETHER_USAGE.md](AETHER_USAGE.md), "Props and characters from files".

## Workflow integration

Aether is designed to be an upstream geometry stage in an image-generation pipeline, rather than a replacement for an image model.

```mermaid
flowchart TD
    A["Artistic brief or agent-generated scene"] --> B["Scene YAML"]
    B --> C["Aether: rig, attachments, camera"]
    C --> D["RGB reference"]
    C --> E["Depth map"]
    C --> F["Pose map"]
    D --> G["Image generation with compatible conditioning"]
    E --> G
    F --> G
    G --> H["Inspect composition"]
    H --> I{"Geometry correct?"}
    I -->|Yes| J["Finished artwork"]
    I -->|No| B
```

For example, a YAMLGraph workflow can write a scene specification, execute Aether as a CLI tool, and pass the resulting images to an appropriate ComfyUI workflow or image-editing API. No YAMLGraph or ComfyUI dependency is built into Aether.

Not every image model supports the same conditioning inputs. RGB references can work with image editing or image-to-image generation; depth and pose require compatible model conditioning. The pose image is a direct projection of the mannequin's joints, not the output of the OpenPose detector, and does not encode wings.

## Drawing through ComfyUI

Aether can send its passes to a [ComfyUI](https://github.com/comfyanonymous/ComfyUI) that is already running and show
what comes back. It never starts, stops or reconfigures ComfyUI and takes no lock on the graphics card: its jobs wait
in ComfyUI's own queue like any other.

```bash
COMFY_URL=http://127.0.0.1:8199 node serve.mjs     # the page reaches ComfyUI through /comfy/, no CORS change needed
```

- **Pictures** (left panel): load any picture as an **overlay** over the viewport with a fade slider, to see which
  joint a drawing missed, or as the **background** behind the mannequin. Scene YAML keeps their file names and the
  overlay's fade (`overlay: {file, opacity, shown}`, `background: {file}`). Loading a scene finds its pictures by file name:
  the picture already open when the new scene names the same file, a picture chosen together with the scene in Import,
  or a picture of that name in `dist/pictures/` (kept out of git). Only a picture found none of these ways is loaded again.
- **Draw** (right panel): choose a workflow and optionally a second one to run on its result; set each picture
  slot's source (depth, pose or RGB pass, the step before, the character's reference, the background, the overlay,
  a file); write the prompt; choose seeds or *Quick* (one seed, half size). Results appear as a strip: click one to
  lay it over the mannequin, or make it the background. Each job is saved with the pictures sent and the exact graph
  for every result (`*.api.json`, which ComfyUI opens), into a folder you pick, else as one zip download.
- **Workflows** are files in `dist/workflows/`: a ComfyUI graph saved with *Export (API)* and a small YAML sidecar
  naming the nodes Aether fills (`prompt`, `seed`, `width`, `height`, `pictures`, `numbers`); `index.yaml` lists the
  ones the panel offers. Tweak a workflow in ComfyUI, export it again over the `.api.json`, and Aether uses it. The
  bundled ones are z-image with depth control, klein edit with a reference picture, and z-image by text for places.
- **Characters** are one file each in `dist/characters/` (`angel.js`, `conan.js`, `yasmina.js`, listed in
  `index.js`): the menu name, a description, the size against the Angel, the path of the reference picture klein
  copies the likeness from (`references/<id>.png`, beside `index.html`, not part of the repository; *Reference…*
  replaces it for the session), the base prompt every drawing of the character begins with (untick *Begin with the
  character's prompt* to leave it out; place workflows leave it out), and the body's shapes.
- **In the scene:** one list holds every figure (up to four) and every animal (up to four). Choose a person or an
  animal in the menu under it and press *Add*; *Remove* takes away the chosen row (the last figure stays). Click a
  row to edit it: the *Place* block (X/Y/Z in metres; an animal also turn and size) and the *Move* block (a figure:
  the move library and imported motions; an animal: its own moves; each with a *Moment* slider) act on that one
  alone. A chosen figure also shows its look, character, pose menu and joints; a chosen animal hides them. Scene
  YAML version 2 keeps `figures`, `active`, `animals` and `props`; version 1 files open as one figure. Every pass shows all
  figures, the pose pass one skeleton each. Draw's prompt names each figure with its words and pose; klein's reference
  is the edited figure's.
- **Poses** are one YAML file each in `dist/poses/` (listed in menu order in `dist/poses/index.yaml`): name, menu
  label, optional character, joint rotations and a `description` in prose. Draw adds the description to the end of
  every step's prompt ("Describe the pose"; `--no-pose-prompt` on the command line), which tells klein what the
  figure is doing: a carried person, say, that the depth pass cannot show. A saved scene keeps its description.
- **Command line:** `node draw.mjs <scene.yaml|preset> <out> --prompt "..." [--then klein-edit.yaml --reference conan.png] [--seeds 2] [--quick]`.

## Looks and textures

Each character figure has a *Look* (figure panel; `look:` in the scene file): **Mannequin** as built, **Bare** with the
clothing hidden and flat skin, and **Textured**, bare and wearing drawn pictures of the character. The pictures are
drawn views of the body in a fixed capture pose (arms 45° out, palms forward, legs 10° apart), seen by eight cameras
framed to it, one every 45° around it. Of the poses measured, T- and X-poses included, this one leaves the least skin
that only a glancing view reaches:

1. `node texturing/capture.mjs <character> <out>` writes `<out>/<view>.yaml` for each view and prints the cameras.
2. Draw each view from its capture scene (`draw.mjs`, depth and klein with the character's reference), and put the
   picked pictures in `dist/references/<character>-<view>.png`. They are not part of the repository.
3. The character file's `texture` entry names each view's picture and camera (from step 1) and a flat skin colour.

A character's `fit` entry (`{joint: [across, depth, forward]}`, side joints without L or R) scales and moves the skin
on a joint, to match the body's width and depth to drawn front and side views.

Every point of the body keeps its place in the capture pose, so the pictures move with the joints. Per pixel, the
view drawn from nearest the direction the figure is seen from now wins, so one render comes almost whole from one
drawing and no eye or nipple shows twice; a view counts not at all where another part hid the point in it, and a
point no view reaches takes the colour of the nearest point one did. The side views paint only the head: drawn from
the side, arms held out hang down instead. The front picture is needed; a missing other view is left out. Hands are open, so the drawings paint their fingers. The look is unlit: the drawings carry their own shading. Folds and parts that move far from the capture pose
(a raised arm's armpit, say) show stretched texture: the look is a reference for drawing, not a finished picture.

## The skinned human body

The **Nefertiti** character (id `human`) is a rigged body made in Blender rather than built from spheres and cylinders: one skin
with bone weights, so hips, waist and shoulders bend as one surface. Aether poses it with its own joints, so every
pose file and scene works unchanged. Each named bone (Pelvis, Spine, Chest, Neck, Head, and UpperArm, Forearm, Hand,
Thigh, Shin, Foot on each side) takes its joint's turn from rest, after one fixed turn that lays the limb along
Aether's segment. The body keeps its own proportions and is sized to Aether's legs (`dist/skinned.js`). Depth, pose
and the CPU renderer all follow the posed skin.

The model is not part of the repository. Export one from a rigged .blend whose bones carry those names, such as a
MakeHuman/MPFB body (CC0), into `dist/models/`:

```powershell
blender -b --factory-startup --disable-autoexec body.blend --python tools/export-human.py -- dist/models/human "<armature>" "<body mesh>" [<more meshes>]
```

Without `dist/models/human.json` and `human.bin` the character shows in the menu as "(model missing)" and cannot be
chosen. It has the mannequin and bare looks, and the textured look wears its baked skin (`models/human-skin.png`,
made with `texturing/bake-skin.mjs`) when that file is present.

## Architecture

```text
.
├── dist/                   The browser app and the shared core (Node uses the same modules)
│   ├── index.html          Browser UI
│   ├── style.css           Editor styling
│   ├── app.js              Editor start-up: loads poses and models, wires the controls
│   ├── editor/             The editor, in layers that import only the ones above them:
│   │   ├── context.js      shared editor state (the scene, the selection)
│   │   ├── view.js         3D viewport: renderer, camera, RGB, depth and pose passes
│   │   ├── figures.js      one rig per figure, posed and dressed in its look; the animals and props
│   │   ├── animal-panel.js a chosen animal's place, turn, size, move and moment
│   │   ├── prop-panel.js   a chosen prop's place, turn and size
│   │   ├── motion-panel.js a figure's motion file, move and moment
│   │   ├── panels.js       the scene list (people, animals and props), joint list, inspector, presets
│   │   ├── cards.js        collapsible cards (Render & export and Draw start folded)
│   │   ├── files.js        scene YAML, pose import, exports, overlay and background
│   │   ├── constraints-panel.js  the Constraints card: list, Add by click, Solve
│   │   ├── contact-points.js the Contact points list on a chosen prop
│   │   ├── viewpoints-panel.js   the Viewpoints card under Camera
│   │   └── scene-pictures.js  which open or chosen picture a loaded scene gets
│   ├── constraints/        Declarative constraints: names and points, placement, two-bone IK, attach and settle,
│   │                       pose qualities, ground, collision report, readability warning, the solve order
│   ├── camera/             Film shots (shots.js), framing on landmarks (frame.js) and roll (roll.js)
│   ├── joint-limits.js     Per-skeleton joint ranges used by the solver
│   ├── resolutions.js      The studio's picture sizes, shared with render.mjs
│   ├── bend.js, wings.js, second-arms.js  Trunk bending, wing pairs and the second pair of arms
│   ├── rig.js              Procedural geometry, FK hierarchy, pose points
│   ├── scene.js            Scene files: figures, camera, validation
│   ├── build-scene.js      A scene file's 3D scene and camera, for every headless tool
│   ├── characters.js       Character registry; characters/ holds one file each (angel, conan, yasmina, human, human-full)
│   ├── skinned.js          Skinned bodies from Blender, posed by Aether's joints
│   ├── animals.js          Animals from glTF, posed by their own clips
│   ├── scene-props.js      Props from glTF: fixed meshes wearing their own picture
│   ├── motion-library.js   The library of human moves and their names in words
│   ├── software.js         CPU triangle rasterizer and depth buffering
│   ├── texture.js          Looks: bare and textured figures
│   ├── draw-panel.js       Drawing through ComfyUI (with comfy.js and workflows/)
│   ├── poses/              One YAML file per pose preset, menu order in index.yaml
│   ├── import/             Pose import: BVH and glTF readers, glTF to three.js objects, bone maps, retargeting, motions
│   └── vendor/             Bundled Three.js, OrbitControls and js-yaml
├── node/                   Node loaders and writers for the command line: poses, body models, textures, PNG reader
│                           and writer, and the render passes (passes.mjs, one function per picture)
├── texturing/              The textured look: capture.mjs, bake-skin.mjs, relief.mjs, review-character.mjs
├── tools/
│   ├── pose-import.mjs     BVH, glTF or GLB pose to an Aether pose file
│   ├── openpose-fit.mjs    OpenPose keypoints (one or two views) fitted to an Aether pose
│   ├── pose-views.mjs      Front, side and top renders of a pose for checking
│   ├── pose-contacts.mjs   Where a pose touches the floor
│   ├── fetch-animals.mjs   Download the animal models (CC0) into dist/models/animals/
│   ├── fetch-motions.mjs   Download the library of human moves (CC0) into dist/motions/
│   └── export-human.py     Blender export of a skinned body
├── examples/
│   └── reclining.yaml      Complete reproducible example scene
├── tests/                  Unit tests (npm test), skeleton-fixtures.mjs writes test BVH and glTF
├── render.mjs              Headless rendering command
├── draw.mjs                Drawing from the command line through ComfyUI
├── serve.mjs               Local static HTTP server
└── package.json
```

### Geometry

Three.js supplies scene graph transforms, geometric primitives and projection mathematics. The mannequin is assembled programmatically rather than loaded from a character mesh. Child joints inherit parent transforms through forward kinematics; each wing is anchored to the torso. Gown geometry follows the leg-joint configuration.

### Rendering

The browser prefers WebGL2. When a WebGL context cannot be created, a custom JavaScript CPU rasterizer renders the same scene graph and camera into a 2D canvas using triangle rasterization and a depth buffer.

The headless CLI uses this CPU renderer, a small in-memory canvas adapter and a PNG writer implemented with Node.js standard-library facilities. It has no additional rendering service dependencies.

### Verification

Run the included tests:

```bash
npm test
```

Tests check joint hierarchy, fixed limb segment lengths, finite geometry, the reclining pose's central axis, camera-space projection and wing transform inheritance; floor poses resting on the floor; and pose import, where every preset written out as BVH, glTF and GLB (several skeleton naming schemes, rest poses, turns, units and up axes) comes back to its joint places within a few millimetres.

The initial development session also verified:

- RGB, depth and pose previews in the browser using the software renderer.
- Individual wing editing and application of scene YAML.
- ZIP export, archive integrity and 1280 × 720 dimensions of the three image passes.
- Local HTTP serving of the editor and bundled modules.
- Headless CLI rendering and scene replay: in the test environment, all three images produced by replaying the exported YAML were byte-identical to their original CLI outputs.

The WebGL renderer was implemented but could not be visually tested in that session because the test browser did not provide a usable WebGL context.

---

## Backgrounder — how Aether came into existence

**19 December 2026 · A practical experiment in AI-assisted art production**

### 1. An artistic problem

The session started with a discussion of a dark Romantic painting of a fallen angel. The desired alternative was to remove the victorious figure altogether and let the angel stand as a work of art in her own right: a solitary armoured celestial warrior, lying on the floor of a ruined cathedral, with an ivory gown, two white wings and a broken halo.

The requested composition was specific: landscape format, a low view from the head end, a central body axis receding into depth, a turned head in the foreground, and both wings extending beneath the corresponding arms.

This was not primarily a problem of generating attractive imagery. It was a problem of controlling three-dimensional spatial relationships.

### 2. Prompting reached its limit

Several image-generation attempts produced visually compelling paintings, but repeatedly drifted away from the requested composition. The body rotated diagonally across the frame, one wing was obscured or omitted, and the camera reverted to a conventional side view.

More detailed natural-language instructions did not reliably resolve the issue. Two-dimensional sketches and manually placed SVG shapes clarified the intention, but they were not true perspective projections and did not impose the anatomy or attachment geometry needed for a reliable result.

A distinction emerged:

- A prompt expresses artistic intent.
- A spatial specification establishes geometry.
- A renderer produces an unambiguous view of that geometry.

The proposed remedy was to build an articulated 3D mannequin and use rendered conditioning images rather than asking the image model to solve the pose from prose.

### 3. From experiment to tool

Rather than create another one-off drawing, we built a small application around the underlying process.

The first version used Three.js and procedural geometry: joints, limb segments, armour, drapery, head, paired wings and halo. The camera became an explicit position and target instead of a descriptive phrase. Scene YAML became the interface between human editing, agent-generated specifications and deterministic rendering.

The first browser preview exposed an unexpected engineering problem: WebGL initialization failed in the test environment. Rather than abandon the interactive editor, a software rasterizer was implemented as a fallback. It also enabled headless image generation from Node.js without requiring a graphics context.

Geometry tests and live browser checks were used to validate the editor. The resulting application was initially hosted privately, then exported as a self-contained JavaScript project with a local server, CLI, examples and tests.

### 4. Closing the loop

Finally, Aether's actual reclining mannequin was rendered to a PNG and supplied directly to the image generator as a visual reference. The image generator was asked to replace the stylized mannequin with a realistically rendered, fully clothed angel in a dark, ruined cathedral.

The result retained the principal spatial relationships that the previous prompt-only attempts had lost: the head-end viewpoint, receding central body axis, bilateral arm placement and both wings beneath the arms.

It was not a pixel-exact reconstruction. The artistic model reinterpreted the drapery and facial presentation, and extended the wings to the image edges. No dedicated ControlNet interface was available in that image-generation experiment; the RGB reference alone was used.

Nevertheless, the experiment demonstrated a useful improvement in this particular case: first solve the composition in deterministic geometry, then let the image model supply the artistic interpretation.

### 5. The general lesson

Aether is a small example of a broader production principle: when generative systems repeatedly fail to respect a spatial constraint, consider moving that constraint into a deterministic intermediate representation.

The image model's job is not to prove that a wing is correctly attached, that a camera is looking along an axis, or that a scene can be reproduced. Those properties can be expressed, rendered and checked before any image-generation call takes place.

That makes the composition a reusable artifact rather than an accidental outcome of a successful prompt.

## Scope and next steps

Aether is a proof of concept, not a fully featured character rigging or 3D animation package.

Current limitations:

- Geometry is stylized and procedural, not a medically or anatomically precise human mesh.
- No collision solver or cloth simulation. (Since 2026-12, B-18 to B-21: declarative constraints with two-bone IK and
  joint limits, contact points with a collision report, pose qualities and film shots; see AETHER_USAGE.md § 3.)
- Manual poses may produce intersections; a constraint solve reports, but does not solve, a body inside a prop.
- Wings are articulated attachments but are not encoded in the standard human pose map; an imported pose keeps the figure's wings as they were.
- Pose import reads one frame of the body: fingers, face and props in the file are not read, and the figure is turned to face front unless told to keep the file's heading.
- Depth is normalized 8-bit output, not metric depth or a floating-point depth buffer.
- Compatibility with particular ControlNet models must be tested separately.
- The CPU renderer's shading is deliberately simplified.

Potential directions:

- Arbitrary props (four figures, four animals and eight props are in the contract today).
- Containment constraints and a collision solve (contact, alignment, distance, IK, joint limits and a collision report
  are in, B-18 to B-21).
- Object segmentation, normal maps and line-art render passes.
- Automated composition verification and model-specific conditioning adapters.
- A stable scene contract suitable for agent-generated production pipelines.

## Third-party components

Three.js and js-yaml are bundled with their MIT license notices in `dist/vendor/`. The original project archive does not yet include a separate root license for Aether's own code. Public availability alone should not be treated as an open-source license; add the project's chosen license before distributing it as open source.
