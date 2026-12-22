# OpenPose to Aether: reading a pose from a 2D skeleton (brief 948, 2026-12-20)

The operator: "explore conversion of openpose to aether. check available sources for poses."

Aether already goes from a pose to an OpenPose skeleton: `posePoints` in `dist/rig.js` gives the 18 COCO points
(`POSE_KEYS`, in OpenPose's own order), and the pose pass draws them. This note covers the other direction, from a
skeleton to Aether's joint angles. It also lists where skeletons and poses can come from.

## 1. The method

**What a skeleton holds.** OpenPose and DWPose give 18 points (nose, neck, shoulders, elbows, wrists, hips, knees,
ankles, eyes, ears) as image x, y and a confidence. There is no depth. Aether needs X, Y, Z angles for 16 joints and a
root height.

**Depth ambiguity.** Each bone's 2D length fixes how far it leans toward or away from the camera, but not which way.
A forearm pointing at the camera and one pointing away project the same. With n bones, 2^n mirror images fit the
picture equally well, and twist about a bone's own axis does not show at all. So a 2D fit needs something more to
decide:
- a **prior**, a pull toward ordinary angles (the fitter pulls toward zero, the standing pose);
- **joint limits**: elbows and knees bend only one way (the fitter turns them on X only);
- the **floor**: no joint below y = 0;
- a **good starting pose**: the fit only takes small turns, so a body lying down cannot be reached from standing.

**Fitting.** Choose a camera (front, side, three-quarter, or a yaw angle). Project the rig's `posePoints` through it.
Normalise both point sets (centre on the confident mean, scale to unit spread), so image size and framing drop out.
Then turn the joints to bring the projected points onto the keypoints, minimising
`Σ confidence · distance² + prior + floor penalty`.
The prototype uses coordinate descent: step each joint's angle up or down, keep what lowers the cost, and halve the
step (24° down to 1.5°). It starts from every pose file in `dist/poses/` in turn and keeps the closest fit. Finally it
sets `rootY` so that the lowest joint stands on the floor.

**The tool.** `tools/openpose-fit.mjs <keypoints.json> [out.yaml]` with `--view front|side|quarter|<yaw>`,
`--person N`, `--second <keypoints.json> --second-view <view>`, `--name` and `--character`. It reads OpenPose's JSON
(`people[N].pose_keypoints_2d`) in COCO-18, BODY_25 or COCO-17 / COCO-WholeBody order (COCO-17 has no neck: the
shoulders' middle stands in), ComfyUI's POSE_KEYPOINT list, or a bare list of points, and writes a pose file in the
`dist/poses/` format. The prose description is left for a person to write. During the fit only the joints are turned
(no body refresh), so a fit from all nine starts takes under a second (it was about a minute). Joint limits (spine,
chest, neck, head, elbows, knees, hips, ankles, wrists) keep the fit from stepping into a broken neck or a backward
knee. Tests: `tests/poses-floor.test.mjs` and `tests/pose-import.test.mjs`.

**How well it works.** Keypoints were projected from a known pose, then fitted with that pose's own file left out of
the starting poses. 2D error is in normalised units. 3D error is the mean joint distance from the true pose in metres,
with both skeletons centred on the neck.

| pose      | front 2D / 3D | three-quarter 2D / 3D | side 2D / 3D |
|-----------|---------------|-----------------------|--------------|
| kneeling  | 0.012 / 0.13  | 0.011 / 0.07          | 0.010 / 0.09 |
| on-fours  | 0.017 / 0.03  | 0.035 / 0.06          | 0.034 / 0.15 |
| jack-o    | 0.097 / 0.23  | 0.046 / 0.11          | 0.043 / 0.14 |
| carrying  | 0.023 / 0.16  | 0.029 / 0.10          | 0.049 / 0.13 |

What the table shows:
- The picture is matched closely. The depth is not: 7 to 16 cm of mean joint error even when the 2D fit is close.
  This is the ambiguity above.
- The three-quarter view recovers the most depth.
- Folded poses seen straight on (jack-o from the front) fail without a nearby starting pose.
- When the right pose file is among the starts, every case fits to 1 to 6 cm. A library of starting poses is worth as
  much as the optimiser.

**Two views** (added 2026-12-21). A second picture of the same moment from another side settles the depth. Same
test, pose file held out of the starts, 3D mean joint error in metres:

| pose      | one view (40°) | front + side |
|-----------|----------------|--------------|
| kneeling  | 0.068          | 0.027        |
| on-fours  | 0.060          | 0.029        |
| jack-o    | 0.261          | 0.061        |
| carrying  | 0.227          | 0.032        |

**Still open:** an editor button that fits to the pose pass with the current pose as the start; and for true 3D from
one picture, a body model that predicts depth (SAM 3D Body, below).

## 2. Pose sources

| source | what | where / state here | licence |
|---|---|---|---|
| **SDPose** (ComfyUI core node `SDPoseKeypointExtractor`) | image → 133 whole-body keypoints (COCO-WholeBody), drawn as OpenPose | **installed** on the local ComfyUI (`sdpose_wholebody_fp16.safetensors`, detector `rt_detr_v4-x-hgnet_fp16.safetensors`) | MIT per the upstream model cards; RT-DETR Apache-2.0. The Comfy-Org repository's own file is not yet checked. |
| **SAM 3D Body** (ComfyUI core nodes `SAM3DBody_*`, `BuildPoseFile`) | image → 3D body pose; `BuildPoseFile` writes BVH or GLB | nodes present, **model not downloaded** (the loader lists none); downloading it needs the operator's yes | SAM License (Meta): royalty-free, commercial use allowed, some uses barred; check the text on the gated model card |
| **DWPose / OpenPose preprocessors** (comfyui_controlnet_aux) | image → 18-point OpenPose skeleton plus hands and face | **not installed** (no custom node pack); SDPose covers this | DWPose Apache-2.0. The original CMU OpenPose is non-commercial only. |
| **CMU Graphics Lab Motion Capture Database** | about 2,500 mocap clips (walk, sit, kneel, crawl, fight); BVH conversions by cgspeed (Bruce Hahne) | mocap.cs.cmu.edu; BVH via cgspeed / github mirrors | Free for research and commercial use, credit asked. Not resellable as data. |
| **Mixamo** (Adobe) | rigged animations, FBX | free with an Adobe account | Royalty-free in projects; the raw files may not be redistributed |
| **100STYLE** | mocap in 100 walking styles, BVH | public download | CC BY 4.0 |
| **Bandai Namco Research Motion Dataset** | stylised mocap, BVH | GitHub | CC BY-NC-ND 4.0 (non-commercial, no derivatives): not for the books |
| **AMASS, Human3.6M** | large mocap / 3D pose sets | registration | Research-only: not for the books |
| **COCO keypoints, MPII** | photos with 2D skeletons | public | COCO annotations CC BY 4.0, but each image has its own Flickr licence; MPII simplified BSD. Use the skeletons, not the pictures. |
| **OpenPose pose packs** (Civitai and similar) | ready skeleton PNGs and JSON | web | Each uploader's own terms: check per pack |
| **Aether's own passes** | every staged scene exports its pose pass | here | ours |

**What fits the workflow best:**
- **2D skeletons from a picture:** SDPose on the local ComfyUI. It is already installed and costs €0. A small workflow
  file would turn its keypoints into the JSON `openpose-fit.mjs` reads: the first 17 COCO-WholeBody points map onto
  OpenPose's 18, with the neck as the midpoint of the shoulders.
- **3D poses:** CMU BVH clips, which may be used commercially with credit. A BVH importer would read one frame's joint
  rotations onto Aether's joints. There is no depth guessing there, but the skeletons differ (CMU has more spine and
  neck joints), so rotations are composed, not copied.
- **Image to 3D in one step:** SAM 3D Body (BVH out), once the operator agrees to the model download.

Sources consulted for licences (2026-12-20): huggingface.co/facebook/sam-3d-body-dinov3,
github.com/facebookresearch/sam-3d, docs.comfy.org (SDPose tutorial), huggingface.co SDPose-Wholebody model cards,
mocap.cs.cmu.edu and the cgspeed BVH release notes.

## 3. New floor poses (same brief)

Kneeling, On all fours and Jack-o were added to `dist/poses/`. Jack-o was redone twice on the operator's word ("jack-o
challenge looks wrong", then a reference picture). It is now the Jack-O challenge crouch as in that picture: feet on
the floor behind, legs nearly straight, hips the highest point, the back curved down through the new `chest` joint
to the chest and chin on the floor, arms flat forward. Its hip height is 0.64 of the leg length (the reference's is
about 0.67). With the chest on the floor, the length of the lower trunk caps the hip height. Their angles were iterated
with `tools/pose-contacts.mjs`, which gives the lowest point of each body part per character, and checked with
`tools/pose-views.mjs`, which renders front, side and three-quarter views on a floor. Each pose fits its own character;
the others land within about 3 cm, because the characters share one root height but have different limb thickness.

**The chest joint** (`dist/bend.js`): a joint 0.2 m above the spine joint. The neck, shoulders and wings hang from it.
Every body part on the spine bends toward it, blended smoothly across the waist (±0.12 m), so the trunk curves without
a gap. At zero chest rotation nothing moves. All 147 renders of the poses that did not change (five older poses plus
kneeling and on all fours; three characters; mannequin and bare looks) are byte for byte as before. Old scene and pose
files read the chest as 0.

Two limits stay:
- The Angel's robe passes into the floor in all three poses.
- Conan's scabbard, which hangs from the pelvis, goes 31 cm into the floor when he kneels. His bare and textured looks
  hide it.

## 4. Importing poses from other tools (2026-12-21)

Poses made in other tools come in as skeleton files: BVH (the CMU motion library, PoseMy.Art, Blender) and glTF/GLB
(Mixamo, Sketchfab, Daz and Blender exports). The importer reads them exactly, with no depth guess.

**Use.** In the editor, *Import* takes a scene (YAML) or a pose file (BVH, glTF, GLB); a pose file poses the selected
figure and keeps its wings. On the command line:

    node tools/pose-import.mjs <pose.bvh|.gltf|.glb> [out.yaml] [--frame N] [--animation N --time S] [--up z]
        [--map NAME|FILE] [--keep-heading] [--character ID] [--name NAME]

**How.** `dist/import/`: `bvh.js` and `gltf.js` read the skeleton at a frame or animation time, with its rest pose
(BVH: no turns; glTF: the nodes under an animation, or the skin's bind pose). `bone-maps.js` names the bones of the
common skeletons: Mixamo and CMU, Daz Genesis 3/8/9, SMPL, Unreal and Blender Rigify; the map that names the most bones
is used, or a map file `{point: [bone names]}` for any other. `retarget.js` aims each Aether bone along its source
bone; a bent elbow or knee takes its turn about the limb from the bend, a straight one from the source bone's own turn
since its rest pose, so a T, A or arms-down rest pose gives the same result. Feet are aimed at the toes, hands at the
middle finger, the head at its top and turned by the eyes when the file has them. The figure is turned to face front
(its hip line along X) and stood on the floor, or kept at its height when it is in the air.

**Tested** (`tests/pose-import.test.mjs`, no downloads): every pose file written as another tool's skeleton (other
bone names, rest poses, a 70° to 150° turn, inches or centimetres, Y or Z up; BVH, glTF and GLB; animated, skinned or
posed nodes) comes back with every joint, eye, toe and fingertip within 0.3 cm of its place, and the root height
within 2 cm (the difference is the pose files' own floor contact). A file without arms names the missing bones.

**Real files** (2026-12-21, downloaded with the operator's yes, kept out of the repository): CMU motion capture
01_01 and 49_08 (cgspeed BVH conversions), three.js's `pirouette.bvh` (Poser names), and three.js's Mixamo-rigged
`Xbot.glb` and `Soldier.glb` (several animations). Twelve poses; after the fixes below every bone points within 3° of
the file's, and a separate checker found all six drawn poses the same as their file skeletons. The fixes:
- CMU puts its top spine bone on the neck and its finger base on the wrist (zero-length bones): a point that sits on
  its neighbour takes the next bone in the map, or is done without.
- CMU's fingertip hangs from the finger base, which turns by itself: a hand or foot now starts from its own turn and is
  then aimed at its tip.
- Poser and Genesis 1 names (hip, abdomen, chest, neck, lShldr, leftEye) joined the Daz map; a file that repeats a bone
  name (two `rThumb`) maps the first and still reads.
Finger poses are not read: Aether's hands have no fingers.

**Limits the checker found** (round-trip sheet, 2026-12-21):
- *Facing.* A figure is faced front by its hip line. A pose lying curled on its side (Fetus) has no clear front, so it
  comes in turned (273° in the test) though its shape is the same. Use `--keep-heading` when the file's turn matters,
  or turn the root in the editor.
- *Wings.* Skeleton files have no wings. The editor keeps the selected figure's wings; the command writes them folded.

## 5. Motions and the move library (2026-12-22)

An imported file is no longer used once and forgotten: it stays as the figure's *motion*, and every move in it (a glTF's
animations; a BVH has one) joins the figure panel's move menu, with a *Moment* slider that reads the pose again
through the same importer. The scene records `motion: {file, clip, time}` beside the joints; the joints stay what a
render uses. `dist/import/motion.js` holds it: `readMotion` lists a file's moves (leaving out Blender's doubled
"Armature|Move" copies and the "Move_RM" root-motion copy of a move that also comes in place) and `poseFigureAt`
poses a figure at its moment, wings and second arms kept.

**The library.** `node tools/fetch-motions.mjs` fetches Quaternius's Universal Animation Library 1 and 2, Standard (CC0,
from OpenGameArt's zips; only the GLB in each is kept) into `dist/motions/`: 86 moves on Conan or any figure. Library
1 uses a lighter Rigify rig (`DEF-hips`, `DEF-neck`, `DEF-head`), whose names joined the Rigify map; library 2 uses
Unreal names, which the map already had. All 86 read at their start and middle.

**Tested** (`tests/figure-motion.test.mjs`, no downloads): a two-frame BVH and a glTF written from Aether's own poses
pose a figure at the nearest frame or time exactly as the importer reads it, with wings kept; scene files carry the
motion; the move names in words, the root-motion copies and the zip reader. By hand: Conan given walk, sword attack,
kneeling and sitting from the library, each judged a believable pose of its move by a separate checker.

