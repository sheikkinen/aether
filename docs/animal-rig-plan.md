# Plan: animals posed joint by joint, like the mannequin (B-14)

Operator, 2026-12-22, backlog B-14: "rigging animal shapes, mannequin level rig"; and, the same day, "start B14 -
delegate".

## Goal

An animal in a scene can be posed joint by joint, the way a figure is: choose a horse (or any animal) in the scene
list, pick its neck, head, a leg or its tail, and turn it with X, Y and Z sliders. Until now an animal could only
stand in one of its own clips, so a horse could not lower its head or lift a hoof to fit a scene.

Done when, in the operator's terms: select a horse (or any animal) in the scene, then turn its neck, head, legs and
tail joint by joint with the same kind of controls the mannequin has. The pose is saved in the scene YAML and comes
back on Import, and the RGB and depth renders show it. Starting from one of the animal's own moves and then adjusting
joints works too.

## What the files hold

All twelve Quaternius animals (horse, white horse, donkey, cow, bull, alpaca, deer, stag, wolf, fox, husky,
Shiba Inu) share one skeleton, read from their GLB skins on 2026-12-22:

    Body > Back > Torso > Torso2 > Torso3 > Neck1 > Neck2 > Neck3 > Head > Ear1..Ear4 (.L, .R)
    Torso2 > FrontShoulder > FrontUpperLeg > FrontLowerLeg          (.L, .R)
    Back   > BackShoulder > BackLeg > BackUpperLeg > BackLowerLeg   (.L, .R)
    Back   > Tail1 .. TailN
    Armature > IKFrontLeg > FF   and   Armature > IKBackLeg > FFB   (.L, .R): the hooves and paws

Only two things differ: the tail has 3 to 8 bones, and the cow, bull and stag have no ear bones. In every file the
animal faces +Z with its left side on +X and up on +Y (checked on the horse: Head at z 1.05, Tail1 at z -0.59,
FrontShoulder.L at x +0.09). So **one map fits them all**; a joint whose bones a model lacks (ears) is simply not
offered for that model.

The hooves and paws are skinned to the IK bones, which hang from the armature, not from the legs. The clips bake each
foot's place, so a clip pose looks whole; but turning a leg bone alone would leave its hoof behind. The rig carries
each foot with its leg (below).

## The joint set

Twenty joints, each a chain of the model's bones; a joint's turn is shared evenly along its chain, so a neck or tail
bends in a curve instead of a kink.

| Joint (id)                | Label                 | Bones                       |
|---------------------------|-----------------------|-----------------------------|
| spine                     | Spine                 | Torso, Torso2               |
| neck                      | Neck                  | Neck1, Neck2, Neck3         |
| head                      | Head                  | Head                        |
| earL, earR                | Left / Right ear      | Ear1..Ear4 (.L / .R)        |
| tail                      | Tail                  | Tail1..TailN (all there are)|
| frontShoulderL/R          | Front left/right shoulder | FrontUpperLeg               |
| frontKneeL/R              | Front left/right knee | FrontLowerLeg               |
| frontFootL/R              | Front left/right foot | IKFrontLeg                  |
| hipL/R                    | Hind left/right hip   | BackLeg                     |
| kneeL/R                   | Hind left/right knee  | BackUpperLeg                |
| hockL/R                   | Hind left/right hock  | BackLowerLeg                |
| hindFootL/R               | Hind left/right foot  | IKBackLeg                   |

**Axes.** X, Y and Z turn a joint about the animal's own axes, not the bone's: X about its side-to-side line
(positive lowers the head, swings a leg back), Y about the vertical (positive turns toward the animal's left), Z about
its nose-to-tail line. The same numbers mean the same thing on every bone and every animal, whatever way Blender laid
the bone; degrees -180 to 180, the order X, Y, Z, as the mannequin's.

**On top of the clip.** The clip at its moment poses the animal first; the joint turns are added after. A scene
animal with no joint turns is posed exactly as before.

**Feet carried.** Before the turns are added, each leg's last bone and its foot are noted; after, the foot is moved
by the same change as the leg's last bone, so the hoof stays on the leg however the spine, shoulder, hip or knee turn.
The foot's own turn comes after that.

## Scene file

An animal entry gets an optional `joints:` map, joint id to `[x, y, z]` degrees, e.g.

    animals:
      - model: horse
        clip: Idle
        time: 0
        position: [1.2, 0, 0]
        turn: 90
        size: 1
        joints:
          neck: [40, 0, 0]
          frontKneeL: [-90, 0, 0]

Absent or empty means no turns; an unknown joint id or an angle outside -180..180 is refused with the animal's number.
Export writes it, Import reads it back. Older scenes read as before.

## Editor

Choosing an animal in the scene list fills the left panel's joint list with that animal's joints (heading
"ANIMAL · joints") and shows the Inspector's X, Y, Z sliders and Reset joint for the chosen joint, as for a figure.
Its place and move blocks stay as they are; changing the move keeps the joint turns. The joint count under the
viewport counts the animal's joints.

## Passes

RGB and depth show the posed animal (the animal is built by the same `placeAnimal` in the editor and in the headless
`build-scene.js`); the pose pass leaves animals out, as now. The prompt's words for an animal are unchanged.

## Code

- `dist/animal-rig.js` (new): the joint table, which joints a built animal has, and adding the turns with the feet
  carried. `placeAnimal` in `dist/animals.js` calls it after the clip.
- `dist/scene.js`: `readAnimal` reads and checks `joints`.
- `dist/editor/animal-joints.js` (new): the animal's joint list and inspector sliders; `panels.js` calls it when an
  animal is chosen.
- Every file at 500 lines or under, no function worse than radon grade C, names that say what they are for, a
  one-line doc comment on every exported function.

## Checks

- Unit tests in `npm test` (`tests/animal-rig.test.mjs`, on the tiny animal of the animals test widened with a neck,
  a leg and a foot bone): a turn moves the chain; a chain shares its turn; the foot follows its leg; no turns leaves
  the clip pose untouched; `joints` is read, refused when wrong, and survives a write-read round trip.
- A reviewer subagent that wrote nothing reviews the branch.
- A checker subagent that wrote nothing sees, at play size in the editor, a horse with its head lowered and one
  foreleg raised and a wolf with its tail turned, in RGB and depth, before and after Export / Import. Browser tabs are
  closed after.

## Not in scope

New animal models (B-16), the human mannequin, IK (dragging a hoof to a spot), and joint markers for animals in the
pose pass.

## Addendum, 2026-12-22, while building

- The rig's unit tests build their small skeleton directly in three.js (named like the Quaternius bones, facing +Z)
  instead of widening the glTF tiny animal of `tests/animals.test.mjs`: the rig needs only an animal's actor, body
  group and named nodes, and the clip path is already covered there. The real models were checked by rendering a
  horse (neck and head lowered, front left leg raised) and a wolf (tail turned) with `render.mjs`.
- The joint list keeps each limb's joints together, left side first (front left shoulder, knee, foot; then front
  right; hind left hip, knee, hock, foot; then hind right), as the mannequin lists its arms. The ids are those of the
  table above.

## Addendum, 2026-12-22, the Triceratops (operator: "when rigging is done, create similar controls as to farm animals. intent is to adjust the triceratops pose in aether")

- The rigged standing Triceratops (game-engine `content/models/triceratops-standing/triceratops-rigged.glb`) is the
  animal `triceratops-standing`, rig `triceratops`. Its joint set is `TRICERATOPS_JOINTS` in `animal-rig.js`: one bone
  per joint (the tail's four bones share its turn), no IK feet, ids reused from the farm animals' table. The right
  shoulder-blade bone is left out of the front right shoulder joint, so both shoulders turn alike.
- A scene's animal joints are checked against its model's rig (`jointIdsOfRig`), so an ear on a Triceratops is refused.
- A model without clips stands in a clip named `Stand`, of no length: its pose as built.
- An animal wears its first material's base-colour picture when the page can decode it, as a prop does (the farm
  animals have none; a node render keeps the base colour).
- The fallen skeleton stays the prop `triceratops`, unchanged.
- Tests: `tests/triceratops-rig.test.mjs`, with a three.js skeleton named like the Triceratops and a clip-less glTF
  written in the test.
- Not done: the Pages workflow counts exactly twelve files from the animals-cc0 release; adding the Triceratops to a
  release needs that count changed too, and the operator's yes.
- Done the same day on the operator's "Push with the triceratops in the release": `triceratops-standing.glb` and its
  licence paragraph are in the animals-cc0 release, and the workflow counts thirteen files.
