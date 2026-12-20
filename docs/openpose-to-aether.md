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

**Prototype.** `tools/openpose-fit.mjs <keypoints.json> [out.yaml] [--view front|side|quarter|<yaw>]` reads
OpenPose's JSON (`people[0].pose_keypoints_2d`) or a bare list of 18 points, and writes a pose file in the
`dist/poses/` format. The prose description is left for a person to write. It takes about 4 s on the CPU. The test is
in `tests/poses-floor.test.mjs`: keypoints projected from Kneeling at a three-quarter view fit back with a close 2D
error, and the knee bends.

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

**Next steps**, in order of value:
1. Fit two views at once (front plus side keypoints of one pose). This removes most mirror flips.
2. Add per-joint angle limits (shoulder, hip and neck ranges) on top of the hinge rule.
3. Add an editor button, "Fit to the pose pass": the current pose becomes the starting pose, and the operator corrects
   a flipped limb by hand.
4. For true 3D, use a body model that predicts depth from the image (SAM 3D Body, below), and retarget its joint
   rotations rather than 2D points.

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
