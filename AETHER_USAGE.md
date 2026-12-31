# AETHER_USAGE.md — agent operating instructions

## 0. Intent and scope

Aether is a deterministic intermediate representation and renderer for spatial composition, not an image generator. Use it when the desired pose, camera, alignment, attachment or foreshortening is difficult to reliably express through text prompting.

Repository candidate: `https://github.com/sheikkinen/aether`. If unavailable, obtain the standalone Aether export from the user's saved files. Do not assume the repository is reachable, the default branch is known, or the source still matches this document. Inspect the checked-out implementation first. These instructions describe the initial v1 standalone export created on 2026-12-19.

Preferred operating mode: **headless Node.js CLI**, with programmatic scene generation and verification. Browser interaction is optional and is usually unnecessary for an agent.

Relevant implementation:

- `dist/rig.js`: `JOINTS`, `PRESETS`, `defaultState()`, `createRig()`, `posePoints()`, `POSE_KEYS`, `POSE_EDGES`.
- `dist/scene.js` and `dist/build-scene.js`: the scene file (`readScene`, `newScene`) and its 3D scene and camera (`buildScene`, `sceneCamera`), shared by every headless tool.
- `dist/camera/`: viewpoints (B-19): `shots.js` the shot names and `readCamera`, `frame.js` `solveShot`/`applyShot`, `roll.js` `rollCamera` used by every camera.
- `node/passes.mjs` and `node/png-write.mjs`: the pictures `render.mjs` writes, one function each, and the PNG writer.
- `render.mjs`: the command: reads a scene or preset, frames a preset's camera, writes every picture.
- `dist/software.js`: CPU rasterizer, projection, z-buffer and depth interpolation.
- `dist/animals.js`: animals from glTF (`ANIMALS`, `loadAnimals`, `createAnimal`, `placeAnimal`, `animalClips`, `animalBounds`), posed by their own clips; `dist/animal-rig.js`: their joints (`ANIMAL_JOINTS`, `animalJointsOf`, `poseAnimalJoints`), turned on top of the clip.
- `dist/import/motion.js` and `dist/motion-library.js`: a figure's motion (`readMotion`, `poseFigureAt`) and the library of human moves (`MOTION_LIBRARY`, `loadMotionLibrary`, `moveLabel`).
- `dist/app.js` and `dist/editor/`: the browser editor (start-up in app.js; viewport, figures, panels and files in editor/).
- `examples/reclining.yaml`: complete resolved example.
- `tests/rig.test.mjs`: executable geometric assertions.
- `dist/vendor/three.module.js`: bundled Three.js; import this exact module when inspecting or modifying scenes.
- `dist/vendor/js-yaml.mjs`: bundled YAML parser/serializer.

## 1. Operating sequence

1. Extract the actual spatial requirements from the artistic brief. Express them as geometric invariants rather than adjectives.
2. Select the closest preset. Materialize a complete scene.
3. Set joint transforms, root height and camera in scene YAML. Do not use prose as the canonical pose specification.
4. Instantiate the rig in Node.js. Compute joint world positions, mesh bounds, and projected landmarks. Check required invariants.
5. Render a low-cost draft and inspect the actual RGB, depth and pose images.
6. If geometry fails, modify the scene, not the downstream image prompt. Iterate deterministically.
7. Render at final resolution and preserve the resolved scene alongside the output passes.
8. Pass the appropriate reference(s) to the downstream image model. Verify the generated composition against the deterministic render.
9. If the image model fails despite correct reference geometry, diagnose the conditioning mechanism or downstream model. Do not discard the correct scene.

Use independent output directories per iteration. The CLI writes fixed filenames and will overwrite existing outputs in its selected directory.

## 2. CLI invocation

Requires Node.js >=18. All JS dependencies are vendored. No npm installation, graphics context, API credentials or network connection is required **after obtaining the source**.

From the project root:

~~~sh
npm test
node render.mjs --help
node render.mjs standing /tmp/aether-baseline
node render.mjs /tmp/aether-baseline/posed.yaml /tmp/aether-replay
~~~

Acceptable first arguments: a pose in `dist/poses/` (`standing`, `reclining`, `flight`, `carrying`, `fetus`,
`kneeling`, `on-fours`, `jack-o`), or a path to a complete YAML scene. Optional second argument: output directory;
default `output`.

Successful execution produces (one function each in `node/passes.mjs`):

~~~text
<output>/
  aether-rgb.png      colour
  aether-depth.png    depth, near white and far dark
  aether-ink.png      the colour picture with ink outlines where the depth jumps
  aether-mask.png     white wherever anything is drawn
  aether-scene.png    the colour picture over the scene's background picture (only when it has one)
  aether-pose.png     OpenPose skeletons, one per figure
  keypoints.json      each figure's OpenPose points in pixels
  scene.yaml          the resolved scene
  aether-flat.png, aether-uv.bin   with AETHER_FLAT=1: the unlit skin and each pixel's skin coordinate
~~~

`node tools/shadow-pass.mjs <scene.yaml> <out> [--light x,y,z]` adds the shadow on the floor and the contact shadow
(`aether-shadow.png`, `aether-contact.png`) of the same scene.

It prints the constraint report once, one line per constraint (stderr), then a JSON summary to stdout, with
`constraints.missed` (the count) when the scene has constraints:

~~~json
{"output":"/absolute/output/path","resolution":[1280,720],"passes":["rgb","depth","ink","pose"],"renderer":"cpu"}
~~~

Use the exit code, output files, decoded PNG dimensions and pixel content to confirm success. The existence of a JSON summary alone does not establish geometric correctness.

**Options (B-23).** `--strict` exits 1 when a constraint is missed or the size is not a studio size; `--beats` renders
each of the scene's beats into its own folder (Beats, § 3); `--debug` adds the stack to an error. Every error is one
`Error:` line, most with a `Hint:` line saying what to write instead (`node/hints.mjs`), and exit code 1.

**Characters (B-23).** Conan's and Nefertiti's bodies come from the `characters-cc0` release: `node
tools/fetch-characters.mjs` (skips files already there; `--force` fetches again). A scene naming a body that is not
fetched still renders, as the plain mannequin, with one warning naming that command.

A scene with `animals:` needs their models in `dist/models/animals/` (`node tools/fetch-animals.mjs`); without them the
render stops and names the command. A figure's `motion:` is not needed to render: its joints are used.

## 3. Scene contract (version 2)

This is the one reference for the scene file; the README says how to use each part in the editor. Generate a complete
scene with `newScene(preset, character)` (`dist/scene.js`), or render a preset and load its resolved `scene.yaml`, which
keeps the preset's automatically framed camera. `dist/scene.js` `readScene` is the validator: a field it does not read
is dropped, and a field it rejects stops the render with the reason.

**Important:** `node render.mjs <preset> ...` frames the camera on the figure (from the front right and above; the
Reclining preset from its head end); a YAML input uses its camera verbatim, whatever its figures' `preset`.

Required: `figures` (1 to 4) (B-23). Everything else has a default (`dist/scene-defaults.js`): `version` 2,
`active` 0, `halo` and `floor` true, `skeleton` false, `resolution` [1536, 1024], `camera` an extreme-wide shot of the
whole scene (a camera without a shot: perspective, fov 42, orthoScale 3.6), each figure's `character` the mannequin,
`position` spread along x (1.2 m apart, y 0.99) and `joints` {}. The smallest scene:

~~~yaml
figures:
  - {character: conan, name: conan}
  - {character: human, name: nefertiti}
camera: {shot: "medium two-shot, on conan and nefertiti"}
~~~

Files written by `render.mjs` and the studio leave the defaults out (`sceneForFile`), so they stay short; a file that
writes them all reads the same.

`resolution` must be one of the studio's five sizes (`dist/resolutions.js`): `[1280, 720]`, `[1024, 1024]`,
`[1536, 1024]`, `[1024, 1536]` or `[1920, 1080]`. Any other size will not open in the studio ("Unsupported output
dimensions"). `render.mjs` draws any size from 64 to 4096 but warns about one the studio lacks, and `--strict` refuses it.

~~~yaml
version: 2
active: 0                     # the figure the editor edits
figures:                      # 1 to 4
  - character: conan          # mannequin (default), angel, conan, yasmina, human (Nefertiti), human-full, hyborian-woman,
                              # hyborian-man, hyborian-man-plain, child, mermaid or centaur (CHARACTER_LIST)
    horse: {clip: Gallop, time: 0.3}   # a centaur only (B-39): model (horse, horse-white), clip, time, joints; see below
    skin: conan-ivory         # optional: one of the character's skins (default its first): human-full realistic,
                              # conan-ivory, conan-bronze; the Hyborians realistic, drawn
    preset: standing          # the pose it started from, or custom
    name: Guardian
    description: ...          # optional: the pose in prose, added to Draw's prompt
    look: bare                # optional: mannequin (default, absent), bare or textured
    position: [0, 0.99, 0]    # metres: x and z -5..5, y (the root's height) 0..3
    height: 1.62              # optional (B-24): 1.4..2.1 metres; scales the body about the floor from its natural height
    joints:                   # degrees [x, y, z], each -180..180; a missing joint is [0, 0, 0]
      root: [0, 0, 0]
      # ... every joint of JOINTS below
    props:                    # optional, at most 8: see Props
      - prop: sword
    motion:                   # optional: where the joints were read from (see Figure motion)
      file: quaternius-ual1.glb
      clip: Walk_Loop
      time: 0.4
animals:                      # optional, at most 4: see Animals
  - {model: horse, clip: Gallop, time: 0.3, position: [1.2, 0, 0], turn: 90, size: 1}
  - model: wolf
    clip: Idle
    time: 0
    position: [-1.5, 0, 0.5]
    turn: 90
    size: 1
    joints: {neck: [40, 0, 0], tail: [0, 60, 0]}   # optional: joint turns on top of the clip
halo: true                    # the Angel's own halo
floor: false                  # editor helpers only; renders leave floor and markers out
skeleton: false
resolution: [1280, 720]       # one of the studio sizes: [1280, 720], [1024, 1024], [1536, 1024], [1024, 1536], [1920, 1080]
camera:
  position: [0, 1.05, -3.08]  # each -30..30, more than 0.1 from the target
  target: [0, 0.48, -0.06]
  fov: 42                     # vertical, 15..95 degrees
  projection: perspective     # or orthographic
  orthoScale: 3.6             # vertical span 0.6..12
  roll: 15                    # optional: degrees about the view axis, -45..45; positive turns the picture counter-clockwise
  shot: close-up, low angle, on kali   # optional: a named viewpoint solved into the numbers above (Viewpoints, below)
overlay: {file: sketch.png, opacity: 0.5, shown: true}   # optional: a picture over the viewport (editor); opacity 0..1
background: {file: room.png}  # optional: behind the figures; render.mjs writes aether-scene.png with it
# file names are kept to 200 characters
~~~

A version 1 file (one figure: `rootY`, `joints` and the scene fields at the top level) still opens, as one figure at
x = z = 0 and y = `rootY`; its figure is the Angel unless it names another. The mannequin is the plain articulated
body with no wings and no halo.

`JOINTS` (`dist/rig.js`) enumerates 25 transforms, attachments included:

~~~text
root
├── spine → chest
│   │       ├── neck → head
│   │       ├── shoulderL → elbowL → wristL      (shoulder2L → elbow2L → wrist2L: the arms prop)
│   │       ├── shoulderR → elbowR → wristR      (shoulder2R → elbow2R → wrist2R)
│   │       ├── wingL
│   │       └── wingR
├── hipL → kneeL → ankleL
└── hipR → kneeR → ankleR
~~~

The rig transforms are not the same as the 18 exported human pose landmarks (section 8).

**Figure motion.** `motion: {file, clip, time}` records the BVH, glTF or GLB file (a name ending .bvh, .gltf or
.glb, at most 200 characters) a figure's joints were read from,
the move (`clip`, a glTF animation name; omitted for a BVH) and the moment in seconds (0..600). Renders use `joints`
only, so a render needs no motion file; the editor uses `motion` to read the joints again when the moment moves
(`dist/import/motion.js` `readMotion`, `poseFigureAt`), finding the file among open ones (the move library, fetched by
`node tools/fetch-motions.mjs`, always is), files chosen with the scene, and `dist/motions/`.

**Child, mermaid and centaur** (B-39). `child` is a dressed MakeHuman girl of nine (`height:` 0.9–1.6 m). `mermaid` is
the Hyborian woman's body from the hips up on a fish tail made from her own measurements (dist/characters/mermaid-tail.js):
every ring of the tail hangs from both legs' bones, half each, so her poses and motions bend it, straight when standing,
curled when kneeling, the fluke flicked by the feet; it keeps its sea green under every look. `centaur` is the same
woman from the hips up on a horse whose neck and head are folded away: the figure's `horse:` (`model` horse or
horse-white, `clip` one of its clips, `time`, `joints` as an animal's; each optional, the rest clip by default) poses the
horse, while her joints, pose words and `motion:` pose her. Her root rides the base of the horse's neck, turns about the
vertical as her root does (the horse with her), and pitches with the horse's chest; a motion's lean of the root is not
hers. The figure's root height lifts the whole creature, so `on_ground` stands it on its hooves. Her pose points leave
out the knees and ankles. Both use the Hyborian woman's model and need no file of their own; the centaur also needs its
horse's file.

**Animals.** Each entry is `{model, clip, time, position: [x, y, z], turn, size}`. `model` is one of `dist/animals.js`
`ANIMALS` (horse, horse-white, donkey, cow, bull, alpaca, deer, stag, wolf, fox, husky, shiba-inu, and the standing
Triceratops `triceratops-standing`, from the `animals-cc0` release); `clip` (required,
at most 100 characters) names one of the model's own moves (`animalClips(id)`: Idle, Walk, Gallop, Eating, ...); `time` is seconds into it, held at its
end (0..60); `turn` is degrees about +Y (0 faces +Z, -360..360 in the file; the studio's slider covers -180..180); `size` is 0.25..4 times the animal's natural height in
metres. At `position` y 0 an animal stands on the floor. Animals show in every picture but the pose picture and its
keypoints. Their models come from `node tools/fetch-animals.mjs`; a model that is missing stops a render with that
command, and a scene naming a clip its model lacks is refused on import with the model's clips.

**Animal joints** (`docs/animal-rig-plan.md`). An animal entry may carry `joints:`, a map of joint id to
`[x, y, z]` degrees (-180..180), turned on top of the clip at its moment. The ids (`dist/animal-rig.js`
`ANIMAL_JOINTS`) are the same for every model: `spine`, `neck`, `head`, `earL`, `earR`, `tail`, `frontShoulderL/R`,
`frontKneeL/R`, `frontFootL/R`, `hipL/R`, `kneeL/R`, `hockL/R`, `hindFootL/R`; the cow, bull and stag have no ears.
X, Y and Z turn about the animal's own axes, not the bone's: X its side-to-side line (positive lowers the head, folds
a knee back), Y the vertical (positive turns toward the animal's left), Z its nose-to-tail line. A neck, spine, ear or
tail joint shares its turn along all its bones; each hoof or paw is carried with its leg. An unknown joint id is
refused on import.

Unsupported schema additions must not be presumed functional: there is no collision solver (collisions are
reported, § 3, not solved),
independent dress control, or rendered sequence of frames. Extend the code deliberately if required. One builder
(`dist/build-scene.js` `buildScene`, `sceneCamera`) turns a scene into its 3D objects and camera for every headless
tool, so a new kind of scene content is added there once.

### Constraints (B-18)

A scene may say *where things are and what touches what* instead of joint numbers. `constraints:` is solved into the
figures' `joints` and `position` and the animals' `joints`, `position` and `turn`; the file keeps the constraints as
the source, and `constraint_report:` says, one line per constraint, whether each was met or by how much it was missed.
`node render.mjs` solves, prints the report and writes the solved scene (`scene.yaml`, with its constraints, solved again
when drawn) and `posed.yaml` (the same pose with no constraints, which draws unchanged; drawn alone it has no skin
judge, only the `overlap:` estimate); `--strict` exits 1 when any constraint is missed. A solved `scene.yaml` drawn again is solved again and can move a lot (978-R1-07); draw `posed.yaml` to keep the pose.

```yaml
figures:                      # place them roughly: x, z give the starting layout, joints may be {}
  - {character: conan, name: Conan, position: [0, 0.99, 0], joints: {}}
  - {character: human, name: Octavia, position: [0.6, 0.99, 0], joints: {}}
constraints:                  # optional, at most 32
  - {pose: conan, base: standing}                          # start pose: a pose in dist/poses/ or rest
  - {on_ground: conan}                                     # lowest point on the floor, nothing below it
  - {on_ground: octavia, feet: both}                       # ...and both soles down
  - {distance: [conan, octavia], metres: 0.55}             # pelvis to pelvis on the floor plane
  - {left_of: [conan, octavia], from: camera}              # Conan on the picture's left (gap: 0.25 m by default)
  - {face: conan, toward: octavia}                         # turns the whole figure about the vertical
  - {reach: conan.rightHand, target: octavia.leftShoulder} # the arm (shoulder and elbow) brings the hand there
  - {contact: [kali.leftHand, kali.rightHand], at: kali.chest, offset: [0, 0, 0.2]}   # two hands meet 20 cm before her chest
  - {look_at: conan, target: octavia.head}                 # neck and head only
  - {sit_on: conan, on: horse}                             # astride an animal, or on a prop's point (B-23)
constraint_report:            # written by the solve
  - "7. reach: conan.rightHand, target: octavia.leftShoulder: met (0.3 cm)"
```

**Sitting (B-23).** `{sit_on: <figure>, on: <animal>}` sets the figure astride the animal's back, on the saddle
found from its spine and skin, legs spread to the width of its body, turned the way the animal faces; give the animal
`on_ground` first and do not give the rider one. `{sit_on: <figure>, on: prop:bench.seat}` sits it on a prop's point
(the prop's first point when none is named), thighs level, facing the prop's way. The report gives the miss from the
seat in centimetres.

**Names.** A figure is named by its `name` (any case), by its character when only one figure has it, or as `figure1`
to `figure4`; an animal by its model when only one has it, or as `animal1`..; a prop as `prop:<model>` when only one
prop has that model, else as `prop1` to `propN` in the order of the scene's `props:` (three crosses are `prop1`,
`prop2`, `prop3`; `prop:cross` is then refused, naming the choices).
A point is `name.point`, or a world point `[x, y, z]` in metres. A name alone means the entity's own place (a figure's
pelvis, an animal's or prop's foot point on the floor).

**Points.** A figure: `head` (middle of the head), `face`, `neck`, `chest` (front of the chest), `back`, `belly`,
`pelvis`, `leftShoulder` / `rightShoulder` (the top of the shoulder), `leftElbow`, `leftHand` (the palm), `leftHip`,
`leftKnee` (the front of the knee), `leftFoot` (the sole), the right side's, and every joint id of the rig (section 4).
Left and right are the figure's own. An animal: its joint ids (`head`, `neck`, `tail`, `frontFootL`, ...). A prop: its
named points (`prop:triceratops`: `skull` (the upturned side of the skull near its edge, knee high), `hornTip`,
`lowerHornTip`, `frill`, `ribcage` (its top), `pelvis` (its top), `tail`). Every entity also has `centre` and `top`
(of its box). The fallen triceratops at size 1 and turn 0 is 2.8 m wide (x), 1.7 m high and 5.9 m long (z), centred on
its `position`, skull at +z (the skull point at x -0.8, z 2.3 from it) and tail at -z; to stand beside the skull, start
a figure at about x -1.4, z 2.3 from the prop and give `distance: [conan, prop:triceratops.skull], metres: 0.55`.

**Kinds.** Each constraint names one kind; `within:` (cm, or degrees for face and look_at) overrides the tolerance of
2 cm or 5°.

| Kind | Form | Moves |
|---|---|---|
| `pose` | `{pose: who, base: kneeling}` | every joint of a figure, from a pose file (`standing`, `kneeling`, `reclining`, ...) or `rest` |
| `on_ground` | `{on_ground: who, feet: both}` | the height; with `feet: both` also a raised leg |
| `distance` | `{distance: [a, b], metres: 0.6}` | the second's entity along the line between them, else the first's; a prop never moves |
| `left_of` | `{left_of: [a, b], from: camera, gap: 0.25}` | one of the two along the camera's right |
| `face` | `{face: who, toward: point}` | the whole figure's or animal's turn about the vertical |
| `reach` | `{reach: who.leftHand, target: point, offset: [x, y, z]}` | that arm or leg (two-bone solve); an animal's foot by its leg |
| `contact` | `{contact: [p, q], at: point, offset: [x, y, z], gap: 0.03}` | the hand(s) or foot (feet) named: they meet at `at`, else halfway |
| `look_at` | `{look_at: who, target: point}` | the neck and head |
| `sag`, `twist`, `arch`, `slump` | `{sag: who, strength: 0.8}`, `{twist: who, side: left, strength: 0.6}` | pose qualities (B-21, below) |

`offset` is metres in the target's own frame: +X its left, +Y up, +Z its front (so `offset: [0, 0, 0.2]` on
`kali.chest` is 20 cm in front of her chest); on a world point it is world metres. `contact` takes a pair `[p, q]`
with a hand or foot on at least one side (a hand or foot on a fixed point is `reach`); without `at` it meets halfway
between the two points as they stand, so for hands joined in front of the body give `at`. A figure's own two hands
in contact are pressed palm to palm, fingers up (praying hands): the forearms twist and the wrists bend for it, both
hands take the `flat` grip, and the line reports the press (Hands and holding, below).

**Order.** Start poses first, then placement (`on_ground`, `distance`, `left_of`, `face`), then limbs (`reach`,
`contact`), then pose qualities, then heads (`look_at`), then `on_ground` again. Within each step, file order; a constraint never breaks
one already met: the later one is undone and reported missed. Reorder or change the numbers to fix a miss; a reach
that is out of arm's length is missed by the distance still to go (move the figures closer).

**Limits.** Each joint a solve writes is held to its skeleton's range (`dist/joint-limits.js`): elbows and knees bend
one way only, and a pose past a limit is clamped and reported as missed. Fingers are never changed, and a hand keeps
the turn it had (its base pose's) except when two hands are pressed together. There is no collision solve: a hand can
enter a body or a foot a prop, so aim at the named surface points and keep figures clear of props by `distance` (a
figure attached to a prop gets a collision line in the report, B-20). The trunk bends only by a pose quality (`twist`,
`arch`, `slump`, B-21); without one a push reads by the arm alone. The `camera:` entry needs every field (`position`, `target`,
`fov`, `projection`, `orthoScale`), a perspective camera too, unless it names a `shot:` (Viewpoints, below).

### Contact points and attach (B-20)

A prop's named point may be a **contact point**: where a body part is fixed, with a kind and the way its surface faces.

| Kind | Meaning |
|---|---|
| `pin` | the part is fixed at the point (a nail through the wrist); a pinned hand's palm turns out along the facing, the back of the hand on the wood |
| `rest` | the part sits on the surface and may not pass below it (a footrest under the soles); a sole lies flat on it |
| `grip` | the hand is brought there and closes on it as it is (fingers are never changed) |

Points come from the prop's registry entry (`dist/scene-props.js`); a scene's prop entry may add points or move them
for that scene under `points:` (at most 16), as `[x, y, z]` (a plain point) or `{at: [x, y, z], kind: pin, facing:
[0, 0, 1]}`, metres in the prop's own frame at size 1 (it turns and grows with the prop). The studio's prop panel
lists them under **Contact points**; **Add point** takes one click on the prop (the facing is the surface normal
there), and a model point whose kind is changed is copied into the scene's `points:`.

**The cross** (`prop:cross`, size 1, turn 0): a rough wooden Latin cross 3.0 m high, facing +Z, its upright 0.22 m
wide, the crossbeam 1.7 m long at 2.02-2.24 m, a footrest (suppedaneum) with its top at 0.58 m and a title board
above. Its points: `leftNail` [0.66, 2.13, 0.02] and `rightNail` [-0.66, 2.13, 0.02] (pins facing +Z; a figure hung on
it faces +Z, so its own left wrist goes to `leftNail` at +X), `feetNail` [0, 0.7, 0.07] (a pin before the upright,
over the footrest), `footrest` [0, 0.58, 0.18] (a rest facing up) and `top`. The points suit Conan's body at size 1.

**New figure points**: `leftWrist`, `rightWrist`, `leftAnkle`, `rightAnkle` (the joints, where a nail goes) and
`leftSole`, `rightSole` (the foot's lowest point, where a footrest takes it).

**attach** fixes one figure's wrist, ankle, sole, hand or foot to a point; the point's kind says how (a world point or
a plain point is a pin). A list of up to four parts of one figure goes side by side across the point, `gap` apart
(default 0.1 m), each left part on the figure's own left:

```yaml
props:
  - {model: cross, position: [0, 0, 0], turn: 0, size: 1}
constraints:
  - {attach: conan.leftWrist, to: prop:cross.leftNail}                    # a pin: the wrist nailed there
  - {attach: [conan.leftSole, conan.rightSole], to: prop:cross.footrest}  # a rest: both soles side by side on it
  - {attach: conan.rightHand, to: [0.3, 1.8, 0.5]}                        # a world point is a pin
```

**Body fit and settle (gravity without physics).** Before the limbs, a figure pinned at two or more parts is turned
to face out along its pins' facing and centred between them, its back clear of the surface; then it **settles**: its
root drops to the lowest height at which every pinned, gripped and resting part can still be reached with no limb
past 97 % of its length. That is the rest state gravity gives a body hung from its wrists (the arms in a shallow Y,
the knees bent by what is left). It is worked out in closed form, the same on every machine; there is no simulation.
`settle: false` on a figure keeps the height it was given (moved only into the reachable band): a figure standing
tied to a post. Where the figure starts does not matter; give it a free spot near the prop.

**Order with attach**: start poses, placement, then body fit and settle, then limbs (`reach`, `contact`, pin and grip
attaches), then rests, then heads, then `on_ground` again (leave `on_ground` out for a hanging figure). An attach is
met when each part is within 2 cm of its spot (a rest: within 2 cm of the surface and on it). After the constraint
lines the report gives one **collision** line per figure and prop it is attached to: `clear`, `touches the prop near
<joint>` (up to 2 cm) or `the body is N cm inside the prop near <joint>`, measured against each of the prop's meshes'
own boxes, turned with the prop (B-21: world-axis boxes gave a turned cross a false collision), away from the nails (a
fixed hand or foot may lie on the wood). It is reported, never solved.

**Size.** A prop with contact points (pin, rest or grip; the cross) keeps `size: 1`: another size is refused when the
scene is read, "Prop 2 (cross): size must be 1: contact points do not scale with the body", since the points would
move with the prop and the body held on them would not (B-21). Rank between crosses comes from position, not scale.
A prop with plain points only (the triceratops, the hill) scales.

### Pose qualities (B-21)

A pose quality says how a body carries itself, as a relation with a strength 0–1, not as joint numbers. They are met
after the limbs and rests and before the heads turn, spread over the joints the figure already has within the
joint-limit tables (no new bones; fingers untouched). Each keeps every met attach met: a held figure is settled again on
its attaches afterwards; a quality that would break one is tried at 3/4, 1/2 and 1/4 of its strength, and the report
says by how much it was missed. A figure takes each quality once, and not both `arch` and `slump`.

| Quality | Form | What it does |
|---|---|---|
| `sag` | `{sag: who, strength: 1, side: left}` | gravity. A held body hangs lower on straighter arms (settle's 97 % stretch rises toward 99.5 %: the shallow U of bent elbows becomes a V), its knees yield to its pinned feet, its head drops; with `side` the knees fall to the figure's own left or right, which reads from the front where a forward knee bend does not. A free body bends its knees and hips and its head drops; `on_ground` then keeps its soles down. Met (in cm) when its straightest held arm is at the stretch asked, or (free) the knees bent by 30° × strength. |
| `twist` | `{twist: who, side: left, strength: 0.6}` | the chest turns against the hips about the spine, up to 50° at strength 1, toward the figure's own side. |
| `arch` | `{arch: who, strength: 0.6}` | the back bends backward, up to 36°. |
| `slump` | `{slump: who, strength: 0.6}` | the spine folds forward, up to 44°, and the neck drops. |

On a held body the arms hold the chest where it is, so `twist`, `arch` and `slump` turn the hips under it instead: a
nailed thief's twist wrenches his hips and legs away, his arch pushes his belly out from the wood. The trunk
qualities are met in degrees (spine plus chest against the turn asked). A `look_at` met after a quality turns the head
again, so give the head's direction by `look_at`.

### Terrain: the hill (B-21)

`hill` is a terrain prop: a low mound about 8 m across and 1.2 m high at size 1 (it scales: size 1.2 is about 9.6 m by
1.44 m), centred on its `position`, with a plain `crest` point. Where a hill lies under a figure, animal or prop,
`on_ground` stands it on the hill's surface instead of the floor (with `feet: both`, each sole on the ground under it),
and its measure reads that surface; beyond the hill it is the floor. A cross given `on_ground` stands on the slope, and
the body attached to it is placed and settled on the cross where it then stands. The file (`models/props/hill.glb`) is
built in Blender (game-engine `tools/aether/constraints/make_hill.py`) and, like the cross, is not yet in the props
release.

### Props

A figure may carry props on its joints, so they follow its pose (`dist/props.js`):

```yaml
props:
  - prop: halo                # halo, sword, knife (a long plain knife: grip and blade, no guard), wings, arms, hand, horns, tail or genitals
  - prop: sword
    joint: wristR             # optional: the prop's own joint is the default (halo: head, sword: wristR)
    offset: [0, -0.07, 0.01]  # optional: metres in the joint's frame (each -2..2), at the Angel's size
    turn: [150, 0, 0]         # optional: XYZ degrees in the joint's frame, each -180..180 (sword: 150, the default, points the blade down and forward from a
                              # hanging hand; 90 points it straight forward, 180 down the forearm)
    scale: 1                  # optional: 0.1 to 5
```

`wings` is a pair, one on each wing joint, posed by `joints.wingL` and `joints.wingR` as on the Angel; it takes no
joint or turn, and its offset moves both roots (x mirrored) in the chest's frame. On a skinned body the roots find the
back by themselves: below and inside the shoulders (10 cm below, 0.12 of their width out, so the tapering feathers show from the shoulder blade), on the
back's surface there, and the pair is sized to the body's shoulder width against the Angel's. A figure wearing wings
shows its wing joints in the editor.

`arms` gives a skinned body (the Human, Conan) a second pair of arms: its own arms, copied onto a second set of
shoulders 6 cm below and 1 cm behind the first, with the same skin and texture. They are posed by their own joints,
`shoulder2L`, `elbow2L`, `wrist2L` and the right side's, which every scene stores; the editor lists them (under
Attachments) for a figure wearing the prop. A prop can hang on them too (`joint: wrist2R`). The prop takes no joint,
offset, turn or scale, and does nothing on the Angel. From behind, a soft edge shows where the copied shoulder skin
begins.

`hand` (B-26, `dist/hand-prop.js`) puts a hand with fingers on a wrist (`joint:` `wristR` by default, `wristL`,
`wrist2L`, `wrist2R`; one prop per hand) in place of the figure's own: a body of shapes hides its hand shapes on that
joint, a skinned body shrinks its hand bone into the wrist. The model is Nefertiti's right hand cut from the CC0 `human`
body with its 20 bones (`node tools/cut-hand.mjs` writes `dist/models/hand.json` and `hand.bin`; released with the
bodies, never in git); the left is the same model mirrored. It is laid in the wrist's frame (fingers down the arm, the
palm where the figure's palm is), sized by the figure's forearm against hers, times `scale:`; it takes no offset or turn.
The finger finder (`fingerChains` with the prop's root) gives its fingers the figure's `hands:` grip, so grips, palm
words, `hold_hands` and the overlap lines work on it as on a rigged body. It is drawn in the hidden hand's material, or
with `look: textured` in Nefertiti's skin. A scene with the prop loads the model only then; without the file the prop
is skipped with one warning and the grip is reported not shown.

`horns` and `tail` (B-30, `dist/devil-props.js`) make any figure a devil:
`props: [{prop: horns, shape: ram}, {prop: tail, shape: curl}]`. Both are placed by measuring the figure's own surface,
so they take no offset or turn: the horns (on `head`) stand on the skull at the temples above the hairline, sized by the
skull's width, and follow the head; `shape:` is `curved` (the default), `ram` or `straight`. The tail (on `root`) grows
from the middle of the back a third of the way from the hips to the spine, is 0.85 of the leg long, and has ten bones a
word bends: `shape:` `hang` (the default), `curl`, `raise` or `wrap` (round the left hip; a hanging left hand is in its
way and the overlap line says so); `tip: plain` drops the spade. Both are a flat dark red unless `color: '#rrggbb'`, and
take `scale:`. The overlap lines check the tail against its own body (past where it grows) and the other figures. A shot
that frames the crown frames the horns too. The models are built in Blender (`blender -b --python
tools/make-devil-props.py` writes `dist/models/horns.json/.bin` and `tail.json/.bin`); like the hand they are kept with
the bodies, never in git, and without them the prop is skipped with one warning.

`genitals` (B-29, `dist/genital-prop.js`) puts a penis and scrotum on the pelvis (`joint: root` only), for instance on
`hyborian-man-plain`, the Hyborian man built without his own: `props: [{prop: genitals, pose: rise}]`. It has five
bones of its own: a fixed base on the body, the shaft's root, middle and tip, and the scrotum. `pose:` is a word, not
angles: `hang` (the default), `lift`, `rise`, `curve-left`, `curve-right`; the base and the scrotum keep their place,
the shaft bends above them. It follows the pelvis's bone, is sized by the figure's leg against the Hyborian man's,
times `scale:`, and moved by `offset:` (metres in the pelvis's frame); it takes no turn. It wears the body's own skin:
one colour, the middle tone of the skin round its root, so it changes with `look` and `skin`. On a body whose model
marks its own genitals (`hyborian-man`) it lays them flat while it is on. The model is the Hyborian man's own, cut by
`node tools/cut-genitals.mjs` (CC0 MakeHuman proxy; `dist/models/genitals.json` and `.bin`, never in git; also in the
`props-cc0-2` release, fetched with the bodies by `node tools/fetch-characters.mjs`); without it
the prop is skipped with one warning. `node tools/genital-fit.mjs <scene.yaml>` says per figure whether any prop point
lies inside the body and how far its seam stands off it.

At most 8 per figure. A prop grows with its character's scale. On a skinned body (Conan, the Human) the prop stands on
the body's own bone, turned as the joint is, since the bones sit apart from the rig's joints. Props show in the colour
and depth passes, not in the pose pass. The scene-wide `halo` switch is still the Angel's own halo.

### Props and characters from files (B-22)

Two buttons under *In the scene* open files from disk; nothing is uploaded, and the files stay in the tab.
- **Prop file…** takes a `.glb` or `.gltf`. It becomes a scene prop named `local:<file name>`, placed, turned and sized
  like the built-in ones, shown in the RGB and depth passes and left out of the pose pass. It has no points of its own:
  *Add point* (Contact points, under Move) gives it some, and they are written to the entry's `points:`.
- **New character…** takes a rigged, skinned `.glb` or `.gltf` with a MakeHuman/MPFB `game_engine`, Mixamo, Daz Genesis,
  SMPL, Unreal or Rigify skeleton. The bone maps (`dist/import/bone-maps.js`) find its pelvis, spine, chest, neck, head
  and limbs; those bones are posed by Aether's joints and the rest (fingers, toes, extra spine bones) follow. It joins
  the Character and Add menus under its file's name as `local:<file name>`, poses, solves and settles like the built-in
  figures, and its base-colour picture is its textured look. Its size against the Angel comes from its leg length (a
  file in centimetres is read as such). A skeleton that matches no map is refused with the missing points and the bone
  names each map wanted; points held by no bone of the body (Blender's `neutral_bone`) are counted in its description
  and ride the pelvis.

```yaml
figures:
  - {character: local:dismas.glb, name: dismas, look: textured, position: [-2.3, 1, -0.8], joints: {}}
props:
  - model: local:golgotha-hill.glb
    position: [0, 0, 0.4]
    turn: 0
    size: 1                     # a prop with points keeps size 1
    points:
      slope: {at: [-1.0, 0.421, 2.2], kind: rest, facing: [-0.15, 0.92, 0.35]}
```

A scene naming a `local:` file that is not open still opens. The prop is built empty and listed as
"golgotha-hill.glb (file missing)"; the figure stands as the Angel's mannequin, listed the same way and not choosable.
Before it asks, the studio fetches each missing file once from its own served `models/props/`, then `models/` (B-23):
a copy placed in `dist/models/props/` opens with no prompt. **Find file…** shows while anything is still missing (its
tooltip names the files) and takes them, several at once. `node render.mjs` finds `local:` files beside the scene file
first, then in `dist/models/`, `dist/models/props/` and `dist/models/animals/`, and stops with the places it
looked when one is missing. A body to open is made with `tools/aether/make_body.py` in game-engine
(`docs/cookbook-aether-custom-figures.md`).

### Close-ups

A scene may keep close-ups: detail pictures, each with the camera it was seen from, so a full picture can be built up
from them (`dist/scene.js` readCloseups, `node/closeups.mjs`):

```yaml
closeups:                    # optional, at most 8
  - name: face               # 1-40 characters, unique in the scene
    file: closeups/face.png  # optional until the picture exists: a path from the scene file's folder
    camera: {position: [-0.27, 0.41, 0.91], target: [0.03, 0.65, -0.04], fov: 40}   # perspective
```

- `node render.mjs <scene> <out> --closeup face` renders all passes from that close-up's camera at the scene's
  resolution: picture 1 for drawing the close-up.
- A plain render of a scene whose close-ups have pictures also writes `aether-closeups.png`: the render (or
  `aether-scene.png` with its background) with each close-up's picture laid onto the surfaces its camera sees, and
  `aether-closeups-mask.png`, white where a close-up was used. A point the close-up does not see (hidden, facing away
  or seen edge-on) keeps the render; a close-up fades out over the last 8 % of its frame; transparent pixels (a
  cut-out's backdrop) are never laid on.
- The figures must keep the pose the close-up was drawn on: the landing place follows the 3D surface, so a moved
  figure takes its close-ups with it, and a drawing whose body differs from the model's lands only where the two agree.
- In the studio, Pictures > Close-ups: "Add this view" keeps the current camera as a close-up; each row's View looks
  through it again, Picture… names its file, Remove drops it. Export and Import keep them. A close-up's camera may
  carry a `roll` (one kept from a Dutch angle), which its passes honour.

### Hands and holding (B-25)

All keys are optional; a scene without them solves and renders as before.

```yaml
figures:
  - {name: Conan, character: conan, hands: {right: point, left: fist}}   # or hands: fist (both)
constraints:
  - {reach: conan.rightHand, target: nefertiti.face, elbow: down, palm: down}          # palm: {toward: <point>} too
  - {hold_hands: [seraph.rightHand, devil.leftHand], grip: interlaced, at: [0, 1.3, 0.2], elbow: down}
camera: {shot: "close-up, front, on seraph.rightHand and devil.leftHand"}
closeups:
  - {name: hands, shot: "close-up, front, on seraph.rightHand and devil.leftHand"}
```

- `elbow:` / `knee:` on `reach` and `contact`: `out`, `down`, `back`, `forward`, `in`, `up`, in the figure's frame
  (`out` away from its body). The word sets the hinge's lean; the solve blends it toward the natural lean when the word
  alone would miss (`dist/constraints/hands.js`).
- `palm:` on `reach` and `contact`: `down`, `up` (the world's), `forward`, `back`, `in`, `out` (the body's), or
  `{toward: <point>}`. Met needs the palm within 20°; the report gives the angle (`met (0.0 cm, palm 15°)`).
- `hands:` grips (`dist/grips.js`): `relaxed` (default; fingers straight, fanned a little), `open` (spread wide, bent
  slightly back), `flat` (straight and together, the thumb alongside; B-27), `fist` (curled into the palm, the thumb
  over them), `point` (a fist with the index straight out), `grasp` (half closed, as round a bar or a wrist), `pinch`
  (a little curled, index and thumb toward each other), `interlaced` (spread wide and bent, to lace with another hand).
  Finger chains are found by structure (five three-bone chains under each hand; the thumb nearest the wrist), never by
  bone names; a grip turns only the three chain bones (`dist/fingers.js`). A body where they are not found reports
  `hands: <Name>: <grip> not shown (...)`, unless the figure wears the `hand` prop on that wrist (Props).
- `mouth:` a mouth shape (`dist/mouth.js`), the letters lip sync uses: `A` closed (M, B, P), `B` teeth nearly together
  (K, S, T, EE), `C` open (EH, AE), `D` wide open (AA), `E` rounded (AO, ER), `F` puckered (OO, W), `G` lower lip under
  the teeth (F, V), `H` tongue up (L), `X` at rest. Shown on a skinned body with a mouth file beside its model
  (`<model>.mouth.json`: the shapes as sparse point moves made from the body's own face keys, so no seam; optionally
  `lining`, the skin's triangles inside the mouth drawn in their own colour, and `parts`, teeth and tongue held by the
  head bone with their own moves per shape). A body without one reports `mouth: <Name> has no mouth shapes, so mouth D
  is not shown`, never refused. The Nefertiti bodies' files are made outside Aether (game-engine `tools/nefertiti/mouth_morphs.py`).
  `{name: Nefertiti, character: human-full, look: textured, mouth: D}`.
- `hold_hands: [a.<hand>, b.<hand or wrist>]`, `grip:` `clasp` (default, `grasp` on both hands), `interlaced`, or
  `wrist` (the first hand closes round the second figure's wrist; only the first arm moves). It sets the grips unless a
  figure names its own, is met within 2 cm past touching and 20°, and runs in the limbs phase (`dist/constraints/hold.js`).
  A hold sets its two hands apart from each hand bone's middle and turns them in the frame they had before the hand
  points were measured (`points.js` `GRIP_POINTS`, not scene words): from the measured palm, a curled grip's fingers
  went through the other hand (B-27).
- Hand points (B-27 addendum, `dist/hand-points.js`): on a hand with finger bones (a skinned body's, or the hand prop
  on that wrist) everything is measured by structure from its finger chains (`dist/fingers.js`) in the posed bones and
  skin: `leftHand` is the middle of the skin owned by the hand bone and every bone under it that is not a finger chain
  (Conan's hand bone; the Nefertitis' metacarpals, where the hand bone alone owns only a strip at the wrist);
  `leftFingertips` the middle finger's farthest skin along its last bone; `leftThumb` the same on the thumb;
  `leftHeel` the palm point moved back half the palm's length (wrist to the middle knuckle). All four are reach and
  contact ends of the arm (`LIMB_OF`). A hand without finger bones (the mannequin, the Angel) keeps the points of
  `refs.js` `FIGURE_POINTS`.
- Hand axes (`palmAxes`): on a hand with finger bones, the line from the wrist to the four knuckles and the palm's
  normal across the knuckles, from the posed bones, whatever the grip, so `palm:` words turn the hand the picture
  shows; a hand without them hangs its fingers down, the palm forward (shapes) or toward the thigh (a skin).
- Praying hands (`dist/constraints/praying.js`): `contact` on a figure's own `leftHand` and `rightHand` gives both
  hands `flat` (an explicit `hands:` wins) and presses them flat together along their length: each hand's line from
  heel to middle fingertip (`pressAxes`) turned up the chest, the palms facing, the palm points as far apart as puts
  the fingertips 1 cm apart (`pressGap`: the skin of the palm stands off that line, so the palm points may meet). The
  solve tries the elbow leans (`elbow:` first) and keeps the best. Met when: the palm points within 1 cm of that gap;
  the palms facing within 15°; the finger lines within 25° of the chest's up and within 15° of each other; the middle
  fingertips within 1.5 cm; each thumb tip nearer the chest than its palm; each wrist above its elbow and below its
  fingertips. The line: `met (0.0 cm, palms 1°, fingers 1° from up, 0° apart, tips 1.1 cm, thumbs in)`; a miss leads
  with what is over: `MISSED by tips 3.3 cm (0.0 cm, palms 4°, ...)`, `MISSED by wrists 2.1 cm below the elbows (...)`,
  `a thumb 2.2 cm out from the chest`. A hand without finger bones is measured without its thumb.
- `fingers: up|forward|down` on `contact` and `hold_hands` turns the hands so their fingers point that way (`up` and
  `down` the world's, `forward` the first figure's front); own-hands `contact` defaults to `up`, others have none.
- Overlap report (`dist/constraints/overlap.js`): each body is a set of capsules round its segments (radius: the median
  distance of its own surface points). One `overlap:` line per pair: `clear` (over 0.5 cm apart), `touch near ...`
  (2 cm or less inside), or `X's <part> is n cm inside Y near the <part>`; held hands and hand-on-forearm pairs of a
  `hold_hands` or a `contact` are left out. A forearm or hand more than 4 cm inside its own trunk gets its own line; a
  lone figure with none says `overlap: <Name>: clear`.
  Overlaps are never solved. `render.mjs --strict` exits 1 past 3 cm; the render page shows the same lines.
- Close-up on a part: `close-up` or `extreme-close-up` `on <figure>.<point>` or `on a.<point> and b.<point>`, in
  `camera:`, a beat's `shot`, or a close-up's `shot:` (its camera is solved when the scene is staged). A hand is
  framed from the wrist to the fingertips (along its own fingers, `HAND_LENGTH` 0.19 m at the Angel's size) with a
  margin, so it is whole in the picture (B-27). The render page draws each named close-up after the main pictures, and
  `render.html#closeup=<name>&yaml=…` only that one.
- Full, wide and two-shots of figures fit each figure's drawn surface as posed (`frame.js` surfaceOf), not its box's
  corners: a kneeling, sitting or lying body is centred and fills the frame (B-27).
- `node render.mjs scene.yaml out/ --solve-only` writes `scene.yaml`, `keypoints.json` and `report.txt` without
  pictures, in under 2 s.

### Two figures (B-32)

Three pair words place two figures together and pose what touches; each is `{<word>: [a, b]}` with a figure on each
side (two different figures), and its own words, the first listed the default:

- `embrace` (`how: front | from_behind`, `arms: both | one`) runs in the placement phase (turn the pair, close the
  roots until the trunks press 1 cm, then step back until they press no more than 1.5 cm under the skin) and in the
  limbs phase (each hand laid on the partner: a ray from a trunk axis point out to the skin, the hand put on the skin
  by `reachFigure` with each elbow word, the one whose hand lies within 3 cm with its arm least under the partner's
  skin kept; a's hands first). Met when every hand is within 3 cm of the partner's skin and the trunks within 2 cm.
  B-33: the elbow words are followed by eight elbow leans swung round the shoulder-to-hand line (`lay-hand.js` SWING,
  `hands.js` takes a caller's `pole`); a way is done when the hand lies within 3 cm and no part of the arm (upper arm,
  forearm, hand, each read on its own: `asked.js segmentPress`) is over 1.5 cm under the partner's skin, no partner's
  arm is inside it (`armCross`, by capsule) and it is no deeper in its own trunk than resting (`overlap.js ownDepth`).
  All hands are laid twice (the second round only those the other arms moved). After a pose quality, `look_at`, a
  kiss or `on_ground` moves a figure of a met embrace, the embrace is held again (`pairs.js holdEmbraces`: the pair
  stepped together if the trunks came apart, then each hand not lying well laid again), before the solve checks the
  met constraints, so a quality inside an embrace is kept.
- `kiss` (`tilt: right | left`): placement as above unless an embrace or a carry of the same pair places them; after
  `look_at`, a coordinate search over both necks and heads (and a carried figure's spine and chest) lowers the lips'
  gap, noses closer than 2.5 cm, a tilt short of 16° its way, a tilt past 35° and the degrees turned. Met within
  1.5 cm at the lips, noses 1.5 cm apart, each head 8° its way. Inside an embrace of the same pair, a figure with no
  trunk quality (`twist`, `arch`, `slump`) of its own also bends spine and chest in the search (B-33).
- `carry` (`how: cradle | over_shoulder`): in the placement phase a stands on the floor and takes the word's arms;
  b takes the word's pose, is turned so its two supports run along a's arms (or its trunk hangs 50° back from
  straight down over a's shoulder), slid where it presses least into a's trunk and upper arms, held, settled onto the
  arms until its supports touch, turned about the touching support until the other touches, and held again where a
  hand presses. The shapes are in `dist/constraints/carry-shapes.js`. Met when each support rests within 3 cm and a's
  feet are on the floor.

Partner points (`dist/constraints/partner-points.js`): `lips`, `nose`, `leftCheek`, `rightCheek` from the nose tip in
the head's frame; `nape`, `leftWaist`, `rightWaist`, `lowerBack`, `buttocks`, `leftThigh`, `rightThigh` as the skin
along a ray from a joint, 8 skin vertices kept per point and followed as the body moves; on a body with no skin, the
joint plus an offset (`figure-points.js`).

Asked contact (`dist/constraints/asked.js`): the segment pairs a word asks to touch (embrace: arms, trunk, head and
thighs; kiss: heads; carry: all) are judged against the real skin, read along the line from the segment's axis
through the point (15000 surface points): within 3 cm one line `overlap: A and B: contact (asked), n cm into the skin
at most near ...`; past it `... is n cm under B's <part>'s skin (past an asked contact)`, which `--strict` fails.

Arm contact (B-33, `dist/constraints/arm-contact.js`): for each pair a pair word joins, one `arms:` line, every upper
arm, forearm and hand of both figures read on its own against the partner's skin (its 60 deepest points by capsule,
each measured along the line from the capsule's axis): the parts over 1.5 cm (judged to the millimetre, as printed),
deepest first, with the partner's part they are under, or `arms: A and B: clear (within 1.5 cm of the skin)`. The
asked-contact line reads the deepest points of all parts together, where hands lying on a back can hide a forearm
through the chest; the arms line does not. `--strict` fails past 3 cm.

The library in `pairs/` (CC0, made with these words): `kiss`, `embrace`, `embrace-from-behind`, `kiss-embrace`,
`carry-cradle`, `carry-shoulder`, `conan-yasmina-kiss`, `conan-carries-yasmina`; each clean with `--strict`.

### Viewpoints (B-19)

A scene may name its camera as a film shot instead of numbers (`dist/camera/shots.js` reads it, `dist/camera/frame.js`
solves it). Load and render frame the shot on the subject's own landmarks (a figure's eyes, chin, crown, chest, waist,
mid-thigh and feet; an animal's or prop's box and head) after any constraint solve, and write `position`, `target`,
`fov` and `roll`; the numbers may be left out. Export writes both. The figures never move.

```yaml
camera:
  shot: close-up, low angle, three-quarter left, telephoto, on kali   # one line of words, or the fields below
  # shot: {size: close-up, subject: kali, angle: low, side: three-quarter-left, lens: telephoto}
  projection: perspective
  orthoScale: 3.6
```

| Field | Choices (default first where optional) |
|---|---|
| `size` | `extreme-close-up` (the eyes), `close-up` (chin to crown), `medium-close-up` (chest up), `medium` (waist up), `cowboy` (mid-thigh up), `full` (the whole figure with a little room), `wide` (the figure small), `extreme-wide` (the whole scene, small), `two-shot` (two subjects, both whole), `medium-two-shot` (two subjects, crown to waist), `close-two-shot` (two subjects, crown to chest), `cowboy-two-shot` (two subjects, crown to knees; B-24), `over-the-shoulder` (behind A's shoulder at B) |
| `subject` | a figure, animal or prop name as in constraints (`kali`, `horse`, `prop:triceratops`); `[a, b]` or `on a and b` for two-shot and over the shoulder; none for extreme-wide frames the whole scene from the front |
| `angle` | `eye-level` (the camera at the subject's eyes), `high` (30° down), `low` (30° up), `birds-eye` (straight down), `worms-eye` (from the floor, up to 75° up), `dutch` (eye level, rolled) |
| `dutch` | with `angle: dutch`: the roll in degrees, 15 by default; positive left (counter-clockwise), negative right; words: `dutch 25 right` |
| `side` | `front`, `three-quarter-left`, `three-quarter-right`, `profile-left`, `profile-right`, `behind`: turned from the subject's own facing toward its left or right (over the shoulder: which shoulder of A) |
| `lens` | `normal` (fov 40), `wide` (fov 70), `telephoto` (fov 20); the distance follows from size and lens, so a telephoto close-up stands further back and flattens the face |

Words may be split by commas or by spaces alone (`wide eye-level front on kali`, B-23); a line with commas is quoted,
since YAML ends an unquoted value at a comma inside `{...}`, and a camera with such stray keys is refused with the quoted
line to write. Short forms are read too (`CU`, `ECU`, `MCU`, `OTS`, `bird's eye`, `wide lens`; `wide` alone is the shot size).
A misspelt word, a missing subject or an animal or prop without a head for an (extreme) close-up is an error naming
both. A shot frames the same span on every studio size; seen straight down or from the floor, the span is measured as
if from the side. Other figures may stand between the camera and the subject: the shot does not avoid them (pick
another side). In the studio, Camera > Viewpoints (folded at first) has the same menus: any change moves the camera at
once and shows the line for the scene file; dragging the view, the FOV or Roll slider, or a named view drops the shot
and keeps what is on screen; the shot is framed again when the picture size changes or Solve moves the figures. "Add
this view" keeps a viewpoint as a close-up, roll included.

**Two-shots (B-23).** A two-shot of any size frames both subjects with the first on the picture's left and the
second on the right. Its `side` is turned from the pair, not from one figure: `front` looks at the line between them
from the side they face, `three-quarter-left` and `-right` turn 30° from there, `profile-*` sees them side by side,
`behind` from the far side. Write the subject last: `medium two-shot, three-quarter left, on conan and nefertiti`
(`on` may follow another word without a comma). Short forms: `medium-two`, `close-two`, `tight-two-shot`,
`full-two-shot`.

**Readable at this shot (B-21).** A `look_at` or a pose quality can be met and still not show. When a scene with a
`shot` is solved, the report adds a warning for each one whose landmarks (the face for a look; the head, chest, pelvis
and knees for a quality) move less than 1.5 % of the frame height at the output size, as framed by the shot:
`readable: gestas look_at: turn reads as 6 px at wide shot (under 15.4 px); use a closer shot or a stronger turn`. It
is a warning, never a miss; `render.mjs` prints it and writes it into `constraint_report:`, and the studio's Solve
shows it in the status line.

### Beats (B-23)

A cut scene is one scene with `beats:`, at most 8: the set, the cast and the shared constraints are written once, and
each beat says only what changes.

```yaml
beats:
  - name: the-grab                       # letters, digits, - and _; at most 40
    shot: medium two-shot, profile-left, on olgerd and conan
    narration: true                      # optional: the cut scene's narration line plays over this beat
    constraints:                         # optional: added to the scene's, or replacing one of the same kind and target
      - {reach: conan.rightHand, target: olgerd.leftWrist}
    animals:                             # optional: replaces the scene's entry with the same model
      - {model: horse, clip: Gallop, time: 0.3, position: [1.2, 0, 0], turn: 90, size: 1}
  - name: the-snap
    shot: close-up, on olgerd
```

A beat's constraint replaces the scene's constraint of the same kind and first name (`reach: conan.rightHand`,
`look_at: conan`); any other is added. `node render.mjs scene.yaml out --beats` solves each beat from the scene's
figures and writes `out/<beat>/` with the usual pictures and report, and `out/beats.json`:
`{beats: [{name, shot, narration, passes, missed, report}]}`; `--strict` exits 1 when any beat misses. Without
`--beats` the scene renders as written, beats unused. A beat's error names it: `Beat 2 (the-snap): ...`. In the
studio, Camera > Beats lists the beats: View shows a beat's shot, Add this beat keeps the current shot as one, Remove
drops it. How a game-engine cut-scene plan becomes beats: `docs/cutscene-to-aether.md`.

### Composing from relations: Golgotha (B-18 to B-21)

The worked example is game-engine `poses/scene-golgotha-v2.yaml` ("three men crucified, crosses positioned like on a
hill"); it holds no joint numbers. What a composer writes, in order:

1. **The set.** `props:` a `hill` and three `cross`es (`prop2`..`prop4`, as same-model props are numbered), and
   `on_ground` for each cross: Christ's on the crest, the thieves' lower on the slope, turned in. Rank comes from
   position (scaled crosses are refused).
2. **The bodies.** A start pose for each figure, then `attach` each wrist to a nail, the ankles to `feetNail` and the
   soles to `footrest`. Fit and settle hang each body below its wrists; no `on_ground` on a hanging figure.
3. **Weight and character.** `sag` on all three (strongest on Christ, his knees to one side); on the penitent thief
   `sag` and `slump`; on the other `sag`, `twist` and `arch`, so the three bodies contrast.
4. **Heads.** `look_at` for each, last: Christ's falls toward the penitent thief, who looks to him; the other thief
   throws his head back and away.
5. **The shot.** `camera: {shot: ...}`. Render, read the report (every relation met or missed by how much; collision
   lines; readability warnings), and frame closer or turn harder where a warning says a change does not show.

The first version (`scene-golgotha.yaml`, before B-21) met all its relations and still read as stiff standing men:
the qualities, the hill and the warning are what that picture asked for. Notes: game-engine
`docs/research/golgotha/README.md`.

**Lights (B-34).** `lights: {key: {from, strength, colour}, fill: {from, strength, colour}, ambient: {strength,
colour}}`, every part optional (`dist/lights.js`). `from` is a world direction: words `left` (-x), `right` (+x),
`above` (+y), `below` (-y), `front` (+z), `behind` (-z) joined by `-` or spaces, or `[x, y, z]` not all 0. `strength` is
0 to 4 and multiplies that light (1: as before). `colour` is `'#rrggbb'` or `white`, `warm` (`#ffe6be`), `cool`
(`#b6d5ff`), `fire` (`#ff9a3c`), `moon` (`#9fb4ff`). The CPU renderer shades a face `ambient + key·max(0, n·key) +
fill·max(0, n·fill)` per channel, from the weights .51, .46 and .23 times strength times colour; with no lights, or
every value at its default, it is the same pixels as before B-34. The studio's WebGL view sets its sky lamp from
ambient and its first two lamps from key and fill. An unknown light, word, colour or key is refused with the list of
allowed ones; the scene keeps the lights as written when saved; the report prints one `lights:` line.

## 4. Coordinate system and FK

Three.js right-handed coordinates. Unrotated mannequin:

- +Y up, floor Y=0.
- +Z anterior (face/front).
- -Z posterior (wing roots).
- +X anatomical left (suffix L).
- -X anatomical right (suffix R).

The scene origin is approximately below the pelvis; a figure's `position[1]` (version 1's `rootY`) is the pelvis elevation, not the head height. Root rotations rotate the entire subtree about the pelvis.

For all joints, `rig.apply(state)` uses `rotation.set(...angleDegrees.map(rad), 'XYZ')`. Three.js local Euler XYZ convention is authoritative. Do not interpret rotations as independent world-axis movements or assume changing the order has no effect.

For a child joint:

~~~
M_world(child) = M_world(parent) · M_local(child)
p_world(child) = M_world(child) · [0, 0, 0, 1]^T
~~~

The parent-relative anatomical offsets are hard-coded in `createRig()`.

| Segment | Offset in parent-local coordinates |
|---|---|
| root → spine | [0, .13, 0] |
| spine → neck | [0, .49, 0] |
| neck → head pivot | [0, .105, 0] |
| spine → shoulder L/R | [±.218, .395, 0] |
| shoulder → elbow | [0, -.285, 0] |
| elbow → wrist | [0, -.25, 0] |
| root → hip L/R | [±.105, -.045, 0] |
| hip → knee | [0, -.41, 0] |
| knee → ankle | [0, -.41, 0] |
| spine → wing L/R | [±.14, .32, -.13] |

The pivot is not necessarily the mesh centre. For face framing, use `posePoints(rig)[0]` (nose landmark) or transform a specific head-local point.

Useful initial rotations:

- `shoulderL: [0,0,+90]`, `shoulderR: [0,0,-90]` extend arms laterally from their default downward direction.
- Root `[-90,0,0]` maps actor +Y to world -Z and anterior +Z to world +Y (supine).
- In local coordinates, negative hip X rotation lifts the thigh anteriorly from rest; positive knee X rotation bends the shin posteriorly relative to the thigh. World-space effects depend on the complete ancestor chain.
- Left and right wings have mirrored base geometry but independently adjustable transforms.

Compute rather than assume the effect of combined rotations. For a desired direction, transform the world-space direction into the parent's local coordinates using the inverse parent quaternion. For a limb with rest direction -Y, construct a local quaternion with `setFromUnitVectors(restDirection,targetLocalDirection.normalize())`; extract XYZ Euler angles and convert radians to degrees. This solves an orientation, not a reachable end-effector target or roll constraint. Preserve twist when necessary by applying an explicitly chosen roll. Do not globally rotate a wing or limb without accounting for ancestors.

There is no physical solver. Changing root height or rotations can generate ground penetration, intersections, unstable or unrealistic poses. Wings and cloth remain kinematic; the dynamically reconstructed gown mesh follows limb joint positions, not cloth physics.

## 5. Camera mathematics

Use world-space camera position C and look-at target T. Three.js camera forward is local -Z; default up is +Y.

For perspective:

~~~
f = normalize(T - C)
r = normalize(f × worldUp)
u = r × f
d = (P - C) · f
x_cam = (P - C) · r
y_cam = (P - C) · u
t = tan(verticalFOV/2)
a = W/H
x_ndc = x_cam / (d * t * a)
y_ndc = y_cam / (d * t)
x_pixel = (x_ndc + 1) * W/2
y_pixel = (1 - y_ndc) * H/2
~~~

Angles in trigonometric functions are radians. For orthographic projection, replace the perspective denominators with `orthoScale*a/2` and `orthoScale/2`, respectively. Prefer Three.js `point.clone().project(camera)` in executable checks.

Camera near/far are fixed at 0.01/100 in the CLI. Require positive forward depth, preferably ample margin from the near plane.

Position determines perspective relationships. Changing FOV alone changes framing, not the relative size ratio of near and far features at fixed camera position. For strong foreshortening, move toward the foreground landmark and widen FOV as needed to retain framing. For a flatter view, increase distance and narrow FOV. Orthographic removes depth-dependent scale.

To frame a point set at a given orientation, translate the camera backward along -f until for all points:

~~~
d_i > near
abs(x_cam_i) <= (1-margin) * d_i * tan(FOV/2) * aspect
abs(y_cam_i) <= (1-margin) * d_i * tan(FOV/2)
~~~

Use a 5–10% NDC margin unless intentional crop is specified. Project actual visible vertices for accurate coverage, not only joint points. AABB corner projection is a conservative rough bound and can overestimate necessary framing; Three.js bounding boxes can include invisible descendants, so filter visibility where required. For head-end compositions, ensure world-axis alignment and image-space alignment independently. The nose can move off-axis when the head turns; measure neck, spine and pelvis as the body axis instead.

Avoid a camera direction exactly parallel to up; provide a small horizontal displacement for top views or explicitly define another up vector in code (the scene file's `roll` turns the camera about its view axis after it is aimed; it has no up vector).

## 6. Programmatic scene editing and inspection

**The handle (B-34).** `dist/api.js` `createAether(env)` gives `read(yaml or object)`, `solve()` → `{missed, report}`,
`render({passes, closeup})` → `{width, height, pictures, keypoints}` (passes `rgb`, `depth`, `ink`, `mask`, `pose`;
default rgb, depth, pose; solves first if needed), `report()`, `scene` (as saved), `sceneText()` and `on(stage, fn)` →
a remover, for the stages `built` (`{scene3d, rigs, state}`, before the solve), `solved` (`{missed, report, ...}`) and
`drawn` (`{pass, pixels, width, height, state}`, once per picture; a returned RGBA array of the same size replaces it).
Hooks run in the order added and may be async. `env` gives `prepare(raw)`, `after(state)` and `texturesFor`;
`node/api-node.mjs` `aetherNode({folder})` and `dist/api-page.js` `pageAether()` fill them for Node and the browser.
`window.aether` is set on the render page and in the studio (there with `edit()`, which opens the handle's scene). With
no hooks, the handle's pictures are byte for byte `render.mjs`'s (tests/api.test.mjs).

Example: load the known reclining scene, make a variant, and inspect landmarks, with the same builder the renderer
uses (`dist/build-scene.js`). Run from repository root.

~~~sh
node --input-type=module <<'JS'
import * as T from './dist/vendor/three.module.js';
import {load,dump} from './dist/vendor/js-yaml.mjs';
import {posePoints,POSE_KEYS} from './dist/rig.js';
import {readScene} from './dist/scene.js';
import {buildScene,sceneCamera} from './dist/build-scene.js';
import {loadPosesFromDisk} from './node/poses.mjs';
import {loadModelsFromDisk} from './node/models-node.mjs';
import {readFileSync,writeFileSync} from 'node:fs';

await loadPosesFromDisk();
await loadModelsFromDisk();
const state = readScene(load(readFileSync('examples/reclining.yaml','utf8')), () => true);   // version 1 or 2
const figure = state.figures[0];
figure.name = 'head-end study';
figure.preset = 'custom';
figure.joints.head = [-20,35,0];

const {rigs, bounds} = await buildScene(state);
const rig = rigs[0];
const [w,h] = state.resolution;
const cam = sceneCamera(state.camera, w, h);

const wp = id => rig.joints[id].getWorldPosition(new T.Vector3());
const project = p => {
  const view = p.clone().applyMatrix4(cam.matrixWorldInverse);
  const ndc = p.clone().project(cam);
  return {depth:-view.z, ndc:ndc.toArray(),
          pixel:[(ndc.x+1)*w/2,(1-ndc.y)*h/2]};
};

for (const id of ['root','spine','neck','head','shoulderL','shoulderR',
                  'wingL','wingR','kneeL','kneeR']) {
  const p = wp(id);
  console.log(id,JSON.stringify({world:p.toArray(),...project(p)}));
}
console.log('nose',project(posePoints(rig)[POSE_KEYS.indexOf('nose')]));
console.log('scene box',bounds.min.toArray(),bounds.max.toArray());
writeFileSync('/tmp/aether-custom.yaml',dump(state));
JS
node render.mjs /tmp/aether-custom.yaml /tmp/aether-custom
~~~

**Do not use the example as a substitute for checking the user's actual invariants.**

For exact visible bounds, traverse `rig.actor.traverseVisible`, transform each mesh vertex by `mesh.matrixWorld`, transform to camera space and project. Exclude vertices behind/at the near plane and flag them as potential clipping; projection alone can be misleading for points behind the camera. Mesh-vertex coverage does not prove that individual parts are visible: occlusion is resolved by rasterization.

## 7. Geometry verification contract

Create explicit assertions derived from the brief before rendering. Examples:

- Central axis: world X of neck and pelvis near zero for a centred axial pose; projected X differences below specified pixel tolerance.
- Head-end view: camera positioned beyond head in world -Z for the unmodified reclining root; nose and pelvis have positive depths, nose closer than pelvis; projected nose lower in image than intended distant landmarks.
- Limb lengths: shoulder–elbow .285, elbow–wrist .25, hip–knee .41, knee–ankle .41 (scene units).
- Bilateral wing attachment: each wing's parent is `rig.joints.spine`; anchors on opposite sides in spine-local coordinates. Both wing meshes present; inspect that they are visible beneath their respective arm silhouettes.
- Raised knees: knee world Y greater than respective hip Y for a reclining pose. Check symmetry or asymmetry as specifically requested.
- Ground clearance: check visible mesh minimum world Y; allow explicitly specified contact tolerance, not uncontrolled penetration.
- Frame integrity: projected visible bounds inside required margins; intentional crops explicitly exempt.
- Occlusion: inspect RGB/depth and alternate views, especially for the face and the second wing.
- Finite transforms, finite geometry, valid camera, nonempty RGB/depth/pose foreground.

The shipped `tests/rig.test.mjs` verifies structural invariants, selected limb lengths, preset projection and wing inheritance. It does NOT prove that arbitrary user poses are anatomically plausible, free from intersections, correctly framed, or occlusion-free. Add case-specific assertions.

If composition is wrong, diagnose in this order:

1. Coordinate system / parent-local axes.
2. Root and joint transforms.
3. World-space geometry and attachment points.
4. Camera position, target, FOV and output aspect.
5. Clipping / occlusion and software-renderer limitations.
6. Downstream image generation interpretation.

## 8. Render passes and conditioning

**RGB**: stylized procedural geometry shaded by the software rasterizer, lit by the scene's `lights:` (B-34) when it has them. The material appearance is secondary; encode geometry accurately. CPU RGB differs from WebGL RGB.

**Depth**: 8-bit RGB grayscale image with black background, near white and far dark. It represents linear camera-space forward depth, normalized per scene/camera. In the CLI, the range is calculated by projecting world AABB corners into view space:

~~~
d = -viewSpaceZ
low = max(0.01, minCornerDepth - 0.05)
high = max(minCornerDepth + 0.1, maxCornerDepth + 0.1)
gray = clamp(1 - (d - low)/(high - low), 0, 1)
~~~

Perspective-correct depth interpolation is implemented in `software.js`. This is not a metric depth file; avoid comparing absolute gray values between scenes. An animated sequence requiring temporally consistent depth may need a fixed normalization range added to the renderer.

**Pose**: direct projected joints, with 18 human landmarks and 17 colored connecting edges. Exact order is `POSE_KEYS` in `rig.js`:

~~~text
nose, neck, shoulderR, elbowR, wristR, shoulderL, elbowL, wristL,
hipR, kneeR, ankleR, hipL, kneeL, ankleL, eyeR, eyeL, earR, earL
~~~

This is an OpenPose-style visualization, not an OpenPose detector output or guaranteed pixel-compatible format for every ControlNet. It omits wings, gown, halo and other nonhuman geometry. Projected landmarks may be drawn even when occluded. Use depth and/or RGB for nonhuman attachments and foreshortening. Check target conditioning conventions and invert or adapt depth only if required by the receiving model.

Use the actual PNG bytes as inputs to the downstream generator. A text description of the render is not equivalent to conditioning.

- If the backend accepts image references only, provide RGB reference and request replacement of low-poly materials with desired artistic textures while preserving camera, body axis and attachment silhouettes.
- If dedicated conditioning is available, consider combining compatible depth and pose controls. Do not pretend such controls are exposed when they are not.
- No image model is invoked by Aether itself.
- After generation, compare against the original reference. Report remaining drift. Do not imply pixel-exact preservation.

## 9. Original case: reproduce baseline

~~~sh
node render.mjs reclining output/reclining
node render.mjs output/reclining/scene.yaml output/replay
cmp output/reclining/aether-rgb.png output/replay/aether-rgb.png
cmp output/reclining/aether-depth.png output/replay/aether-depth.png
cmp output/reclining/aether-pose.png output/replay/aether-pose.png
~~~

The original test established byte-identical replay using the same software-renderer implementation and environment. Across Node.js versions and platforms, pixel-level agreement is the more appropriate invariant; PNG compression bytes may differ.

The initial success used **only the RGB pass** as a reference to an image-editing model. The resulting artwork preserved the centered body, head-end camera and two wings considerably better than the prior prompt-only attempts. This is a demonstrated workflow, not a guarantee of matching every future composition.

## 10. Decision boundary

Use Aether as-is when the composition can be described by up to four figures (each posed by joints, a preset or one
moment of a move), their props and wings, up to four animals (each at one moment of one of its own moves, joints turned on top) and one
camera. Aether renders still frames: a move is a source of poses, not an animation to export.

If requirements exceed the scene contract (more figures, arbitrary props, exact facial rig, rigged fingers, cloth, a
rendered sequence of frames), choose one of (2026-12-23: limbs pinned to points, IK and contact constraints are now in
the contract, B-18 to B-21):

- Extend the deterministic scene representation and add geometry tests.
- Switch to a suitable existing 3D tool (e.g. Blender with an appropriate rig).
- Simplify the composition only with user agreement if it changes the brief.

Do not force a complex scene into an unsupported schema or compensate for missing geometry with increasingly elaborate text prompts.

The governing principle: **when composition fails repeatedly, solve the spatial problem in a representation that can be inspected and verified before invoking an image model.**
