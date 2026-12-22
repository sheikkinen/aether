# AETHER_USAGE.md — agent operating instructions

## 0. Intent and scope

Aether is a deterministic intermediate representation and renderer for spatial composition, not an image generator. Use it when the desired pose, camera, alignment, attachment or foreshortening is difficult to reliably express through text prompting.

Repository candidate: `https://github.com/sheikkinen/aether`. If unavailable, obtain the standalone Aether export from the user's saved files. Do not assume the repository is reachable, the default branch is known, or the source still matches this document. Inspect the checked-out implementation first. These instructions describe the initial v1 standalone export created on 2026-12-19.

Preferred operating mode: **headless Node.js CLI**, with programmatic scene generation and verification. Browser interaction is optional and is usually unnecessary for an agent.

Relevant implementation:

- `dist/rig.js`: `JOINTS`, `PRESETS`, `defaultState()`, `createRig()`, `posePoints()`, `POSE_KEYS`, `POSE_EDGES`.
- `render.mjs`: CLI, camera creation, depth normalization, software rendering, pose projection, PNG encoding.
- `dist/software.js`: CPU rasterizer, projection, z-buffer and depth interpolation.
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
node render.mjs /tmp/aether-baseline/scene.yaml /tmp/aether-replay
~~~

Acceptable first arguments: `standing`, `reclining`, `flight`, or a path to a complete YAML scene. Optional second argument: output directory; default `output`.

Successful execution produces:

~~~text
<output>/
  aether-rgb.png
  aether-depth.png
  aether-pose.png
  scene.yaml
~~~

It emits a JSON summary to stdout:

~~~json
{"output":"/absolute/output/path","resolution":[1280,720],"passes":["rgb","depth","pose"],"renderer":"cpu"}
~~~

Use the exit code, output files, decoded PNG dimensions and pixel content to confirm success. The existence of a JSON summary alone does not establish geometric correctness.

## 3. Scene v1 contract

Generate a complete scene by calling `defaultState(preset)` or loading the resolved YAML from a preset render. Prefer the latter when reusing the preset's automatically framed camera.

**Important:** `defaultState('reclining')` sets the reclining joint angles but still uses generic camera defaults. `node render.mjs reclining ...` computes a specific head-end camera. A YAML input uses its camera verbatim; it is not reframed automatically merely because `preset: reclining` is present.

Complete example schema, abbreviated:

~~~yaml
version: 1
preset: reclining
name: composition-example
rootY: 0.45
joints:
  root: [-90, 0, 0]
  spine: [0, 0, 0]
  neck: [0, 0, 0]
  head: [-25, 42, 0]
  # Must include ALL 18 joint entries; see JOINTS below.
halo: true
floor: false
skeleton: false
resolution: [1280, 720]
camera:
  position: [0, 1.05, -3.0781530149438656]
  target: [0, 0.48, -0.06235147006562114]
  fov: 42
  projection: perspective
  orthoScale: 3.6
~~~

`JOINTS` enumerates 18 transforms, including attachments:

~~~text
root
├── spine
│   ├── neck
│   │   └── head
│   ├── shoulderL → elbowL → wristL
│   ├── shoulderR → elbowR → wristR
│   ├── wingL
│   └── wingR
├── hipL → kneeL → ankleL
└── hipR → kneeR → ankleR
~~~

The 18 rig transforms are not the same as the 18 exported human pose landmarks.

Validation constraints:

- `version === 1`.
- `rootY` finite, 0..3 scene units (roughly metres).
- Every joint must have a finite numeric array `[x,y,z]`, in degrees. Use -180..180 for browser compatibility; the CLI only checks finiteness.
- `resolution: [width,height]` integers, 64..4096 each in the CLI; the browser importer accepts its predefined output resolutions only.
- `camera.position` and `camera.target`: finite world-space 3-vectors, separated by >0.1 unit. Browser input has additional coordinate bounds.
- `projection`: `perspective` or `orthographic`.
- `fov`: vertical field of view, in degrees, 15..95.
- `orthoScale`: positive vertical span; use 0.6..12 to preserve browser compatibility.
- `halo`, `floor`, `skeleton`: boolean. CLI exports the figure and halo selection, but omits preview floor and joint-marker helpers regardless of the latter two flags.

Unsupported schema additions must not be presumed functional. In v1, there is no actor array, root X/Z translation field, arbitrary prop manifest, IK target, independent dress control, camera roll field or collision solver. Extend the code deliberately if required.

### Props

A figure may carry props on its joints, so they follow its pose (`dist/props.js`):

```yaml
props:
  - prop: halo                # halo, sword, wings or arms
  - prop: sword
    joint: wristR             # optional: the prop's own joint is the default (halo: head, sword: wristR)
    offset: [0, -0.07, 0.01]  # optional: metres in the joint's frame, at the Angel's size
    turn: [150, 0, 0]         # optional: XYZ degrees in the joint's frame (sword: 150, the default, points the blade down and forward from a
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

At most 8 per figure. A prop grows with its character's scale. On a skinned body (Conan, the Human) the prop stands on
the body's own bone, turned as the joint is, since the bones sit apart from the rig's joints. Props show in the colour
and depth passes, not in the pose pass. The scene-wide `halo` switch is still the Angel's own halo.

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
  through it again, Picture… names its file, Remove drops it. Export and Import keep them.

## 4. Coordinate system and FK

Three.js right-handed coordinates. Unrotated mannequin:

- +Y up, floor Y=0.
- +Z anterior (face/front).
- -Z posterior (wing roots).
- +X anatomical left (suffix L).
- -X anatomical right (suffix R).

The scene origin is approximately below the pelvis; `rootY` is the pelvis elevation, not the head height. Root rotations rotate the entire subtree about the pelvis.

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

Avoid a camera direction exactly parallel to up; provide a small horizontal displacement for top views or explicitly define another up vector in code (v1 YAML does not expose up/roll).

## 6. Programmatic scene editing and inspection

Example: load the known reclining state, generate a variant, and inspect landmarks. Run from repository root.

~~~sh
node --input-type=module <<'JS'
import * as T from './dist/vendor/three.module.js';
import {load,dump} from './dist/vendor/js-yaml.mjs';
import {createRig,posePoints,POSE_KEYS} from './dist/rig.js';
import {readFileSync,writeFileSync} from 'node:fs';

const state = load(readFileSync('examples/reclining.yaml','utf8'));
state.name = 'head-end study';
state.preset = 'custom';
state.joints.head = [-20,35,0];
state.floor = false;
state.skeleton = false;

const rig = createRig();
const scene = new T.Scene();
scene.add(rig.actor);
rig.apply(state);
scene.updateMatrixWorld(true);
const [w,h] = state.resolution;
const c = state.camera;
const a = w/h;
const cam = c.projection === 'perspective'
  ? new T.PerspectiveCamera(c.fov,a,.01,100)
  : new T.OrthographicCamera(-c.orthoScale*a/2,c.orthoScale*a/2,
                              c.orthoScale/2,-c.orthoScale/2,.01,100);
cam.position.set(...c.position);
cam.lookAt(new T.Vector3(...c.target));
cam.updateMatrixWorld(true);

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
const box = new T.Box3().setFromObject(rig.actor);
console.log('AABB',box.min.toArray(),box.max.toArray());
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

**RGB**: stylized procedural geometry shaded by the software rasterizer. The material appearance is secondary; encode geometry accurately. CPU RGB differs from WebGL RGB.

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

Use Aether as-is when the composition can be described by a single mannequin, two wing attachments and one camera.

If requirements exceed the scene contract (multiple actors, arbitrary props, exact facial rig, rigged fingers, contact constraints, cloth, motion), choose one of:

- Extend the deterministic scene representation and add geometry tests.
- Switch to a suitable existing 3D tool (e.g. Blender with an appropriate rig).
- Simplify the composition only with user agreement if it changes the brief.

Do not force a complex scene into an unsupported schema or compensate for missing geometry with increasingly elaborate text prompts.

The governing principle: **when composition fails repeatedly, solve the spatial problem in a representation that can be inspected and verified before invoking an image model.**
