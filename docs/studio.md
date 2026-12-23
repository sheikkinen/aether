# The Aether studio and its extras

*Moved here from the README on 2026-12-23 (B-23), unchanged, so the README and [AGENTS.md](../AGENTS.md) stay on the agent path. The scene file itself is specified once, in [AETHER_USAGE.md](../AETHER_USAGE.md) § 3.*

## Quick start

Requirements: Node.js 18 or newer and a modern browser.

From a checkout of this repository:

```bash
npm start
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080).

Optional downloads, all CC0 and kept out of the repository: `node tools/fetch-characters.mjs` (Conan, Nefertiti and Nefertiti full figure, 59 MB, from the `characters-cc0` release, into `dist/models/` and `dist/references/`), `node tools/fetch-motions.mjs` (the library of human moves, 15 MB, into `dist/motions/`) and `node tools/fetch-animals.mjs` (twelve Quaternius animals, 12 MB, into `dist/models/animals/`). The standing Triceratops (CC0, Smithsonian) is not on Poly Pizza: `gh release download animals-cc0 -R sheikkinen/aether -p triceratops-standing.glb -D dist/models/animals`. Without them the move menu offers only imported files and the animal menu shows every animal as missing.

There is no dependency installation step: Three.js and js-yaml are bundled in `dist/vendor/`. The frontend is a static application served by a small local HTTP server. The server binds to loopback by default.

## Interactive composition editor

- **Pose:** 25 joints (`dist/rig.js` `JOINTS`), including the root, waist (spine), chest, neck, head, limb joints, two independent wings and a second pair of arms (shown only on a figure that wears them). The chest bends the trunk above the waist, so a back can curve or arch. Each joint has local X, Y and Z rotation controls.
- **Mannequin:** procedural plate armour, clothed limbs, draped gown, paired feathered wings and optional broken halo.
- **Presets:** standing Guardian, axial Reclining, Flight, Carrying, Fetus, and three floor poses: Kneeling, On all fours and Jack-O (the chest-down, hips-up crouch). Each is a file in `dist/poses/`.
- **Camera:** orbit, pan, zoom, perspective and orthographic projection, field-of-view control and six predefined viewpoints.
- **Inspection:** RGB, depth and pose preview modes; optional floor grid and joint markers.
- **Scene files:** export, import, edit and validate YAML scene specifications. Every field is described in one place: [AETHER_USAGE.md § 3](../AETHER_USAGE.md#3-scene-contract-version-2).
- **Moves:** any figure can take one of 86 library moves (walk, sword attack, kneeling, sitting...) and be scrubbed through it with a *Moment* slider; see [Moves and moments for figures](#moves-and-moments-for-figures).
- **Animals:** up to four animals (horse, deer, wolf and nine more), each posed by its own moves at a moment; see [Animals](#animals).
- **Pose import:** *Import* also takes a BVH, glTF or GLB file (Mixamo, CMU, Daz and Poser, SMPL, Unreal and Rigify skeletons): the selected figure takes its pose and keeps the file as its motion, so its moves join the move menu; `tools/pose-import.mjs` does the same from the command line and `tools/openpose-fit.mjs` reads OpenPose keypoints. See `docs/openpose-to-aether.md`.
- **Exports:** individual PNG files or one ZIP containing the aligned image passes and scene YAML. Preview-only helpers are excluded from the exported images. *Save view* in the viewport toolbar saves the pass on screen (RGB, depth or pose) as a PNG at the output size, as it shows: with the background behind an RGB view and the overlay at its fade when it is on (the plain pass exports leave them out).

Try **Reclining · axial** followed by the **Head-end** camera preset to reproduce the composition study that motivated this project. Switch to Top or Side to inspect the geometry before rendering.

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

Until then a prop shows in the menu as "(model missing)". Plan: [docs/props-plan.md](props-plan.md).

The wooden cross (contact points for `attach`, B-20) and the hill (terrain: `on_ground` stands things on its surface,
B-21) are built in Blender and are in the `props-cc0` release. A prop with contact points keeps size 1. Constraints,
pose qualities (`sag`, `twist`, `arch`, `slump`) and the readability warning are described in
[AETHER_USAGE.md](../AETHER_USAGE.md) § 3.

## Props and characters from files

**Prop file…** and **New character…** (under *In the scene*) open a `.glb` or `.gltf` from your disk, with no code
and no upload. A prop file becomes a prop like the built-in ones, and *Add point* gives it contact points. A rigged,
skinned body (a MakeHuman/MPFB `game_engine`, Mixamo, Daz Genesis, SMPL, Unreal or Rigify skeleton, found by the bone
maps) becomes a character that poses, solves and settles like the others and wears its own picture. The scene names
them `local:<file name>`; a scene opened without the files still opens. The studio first tries its own served
`models/props/` and `models/` (a copy placed in `dist/models/props/` opens with no prompt), and **Find file…** asks
for the rest. Details:
[AETHER_USAGE.md](../AETHER_USAGE.md), "Props and characters from files".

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

