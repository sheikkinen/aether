# Aether internals, history and scope

*Moved here from the README on 2026-12-23 (B-23), unchanged. The scene file is specified once, in [AETHER_USAGE.md](../AETHER_USAGE.md) § 3; the scene excerpt below is the version 1 form, kept for history.*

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
│   │   ├── beats-panel.js  the Beats card under Viewpoints (B-23)
│   │   └── scene-pictures.js  which open or chosen picture a loaded scene gets
│   ├── constraints/        Declarative constraints: names and points, placement, two-bone IK, attach and settle,
│   │                       pose qualities, ground, the seat (seat.js, B-23), collision report, readability warning, the solve order
│   ├── camera/             Film shots (shots.js), framing on landmarks (frame.js) and roll (roll.js)
│   ├── joint-limits.js     Per-skeleton joint ranges used by the solver
│   ├── resolutions.js      The studio's picture sizes, shared with render.mjs
│   ├── bend.js, wings.js, second-arms.js  Trunk bending, wing pairs and the second pair of arms
│   ├── rig.js              Procedural geometry, FK hierarchy, pose points
│   ├── scene.js            Scene files: figures, camera, validation
│   ├── scene-defaults.js   The keys a scene may leave out, filled in on reading and left out on writing (B-23)
│   ├── beats.js            Shot lists: a scene's beats, merged into one scene each (B-23)
│   ├── build-scene.js      A scene file's 3D scene and camera, for every headless tool
│   ├── characters.js       Character registry; characters/ holds one file each (mannequin, angel, conan, yasmina, human, human-full)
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
│                           and writer, the render passes (passes.mjs, one function per picture) and error hints (hints.mjs)
├── texturing/              The textured look: capture.mjs, bake-skin.mjs, relief.mjs, review-character.mjs
├── tools/
│   ├── pose-import.mjs     BVH, glTF or GLB pose to an Aether pose file
│   ├── openpose-fit.mjs    OpenPose keypoints (one or two views) fitted to an Aether pose
│   ├── pose-views.mjs      Front, side and top renders of a pose for checking
│   ├── pose-contacts.mjs   Where a pose touches the floor
│   ├── fetch-animals.mjs   Download the animal models (CC0) into dist/models/animals/
│   ├── fetch-characters.mjs  Download Conan and Nefertiti (CC0, the characters-cc0 release) into dist/models/ and dist/references/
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

