# AGENTS.md: staging a scene with Aether

This page is the whole path for an agent: write a short YAML scene, render it, read the report, fix and render again.
Every field is specified in [AETHER_USAGE.md](AETHER_USAGE.md) § 3; you should not need it for ordinary scenes.

## 1. The loop

```bash
node tools/fetch-characters.mjs            # once per clone: Conan and Nefertiti (CC0) into dist/models/
node render.mjs scene.yaml out/ --strict   # solve, frame the shot, write the pictures
```

1. Write the scene (section 2). Say *where things are* with constraints, never joint angles.
2. Render with `--strict`. Standard error has one line per constraint, `met (0.4 cm)` or `MISSED by 12.0 cm`, and
   any `readable:` warning; the exit code is 1 when anything is missed.
3. Look at `out/aether-rgb.png`. Fix the scene (section 8), not the picture, and render again into a fresh folder.

Output: `aether-rgb.png` (shaded colour), `aether-depth.png` (near is white), `aether-ink.png`, `aether-mask.png`,
`aether-pose.png` (OpenPose), `keypoints.json`, and `scene.yaml`: the solved scene, which renders the same again.

## 2. Minimal scene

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

Everything else has a default: `version` 2, `active` 0, `resolution` [1536, 1024], `halo`/`floor` true, `skeleton`
false, `joints` all at rest, `projection` perspective. Figures without a `position` stand 1.2 m apart along x, feet on
the floor, facing +z (the camera's usual side). No `camera` at all frames the whole scene. Write a key only to change it.

## 3. Characters

| `character` | Who | Notes |
|---|---|---|
| (none) or `mannequin` | plain wooden mannequin | no wings, no halo |
| `conan` | huge muscled man | rigged MakeHuman body, nude; without the fetch, his hand-built hero mannequin |
| `human` | Nefertiti, slender woman | rigged body, nude; without the fetch, the mannequin and a one-line warning |
| `human-full` | Nefertiti, fuller figure | as `human` |
| `angel` | armoured angel | wings and a broken halo |
| `yasmina` | Yasmine | hand-built |

`look: textured` puts a body's baked skin on (`skin: realistic` for Conan's second skin); the default look is plain grey
or flesh, which depth and pose models prefer. Any other person (Olgerd, a guard) is a `mannequin` with that `name`.

## 4. Names and points

- A figure answers to its `name` (any case), to its character when only one figure has it, or to `figure1`..`figure4`.
- An animal answers to its model (`horse`) when only one has it, else `animal1`..; a prop to `prop:<model>`, else `prop1`...
- A point is `name.point` or a world point `[x, y, z]` in metres (y up; the floor is y 0).
- Figure points: `head`, `face`, `neck`, `chest`, `back`, `belly`, `pelvis`, `leftShoulder`, `leftElbow`, `leftHand`,
  `leftWrist`, `leftHip`, `leftKnee`, `leftFoot`, `leftAnkle`, `leftSole`, the same with `right`, and `centre`, `top`.
  Left and right are the figure's own.
- Animal points are its joints: `head`, `neck`, `spine`, `tail`, `frontFootL`, `hindFootR`, ...
- Prop points: the cross has `leftNail`, `rightNail`, `feetNail` and `footrest`; the fallen Triceratops `skull`,
  `hornTip` and `ribcage`; the hill `crest`.

## 5. Constraints

One kind per item. `within:` (cm, or degrees for `face`/`look_at`) changes the tolerance of 2 cm / 5°. `offset: [x, y,
z]` is metres in the target's own frame: +x its left, +y up, +z its front.

| Kind | Form | What moves |
|---|---|---|
| `pose` | `{pose: who, base: kneeling}` | every joint, from a preset: standing, reclining, flight, carrying, fetus, kneeling, on-fours, jack-o, or `rest` |
| `on_ground` | `{on_ground: who}`, `feet: both` | the height (also on the hill); with `feet: both` a raised leg too |
| `distance` | `{distance: [a, b], metres: 1.2}` | the second along the line between them, else the first; props never move |
| `left_of` | `{left_of: [a, b]}`, `gap: 0.25` | a on the picture's left of b, as the camera sees it |
| `face` | `{face: who, toward: point}` | the whole figure or animal turns about the vertical |
| `reach` | `{reach: who.rightHand, target: point}` | that arm or leg; a target out of reach is missed by the distance |
| `contact` | `{contact: [p, q], at: point}` | both hands/feet named move to meet at `at`, else halfway |
| `look_at` | `{look_at: who, target: point}` | neck and head only |
| `attach` | `{attach: [who.leftWrist, who.rightWrist], to: prop:cross.leftNail}` | the body fitted to fixed points |
| `sit_on` | `{sit_on: who, on: horse}` or `on: prop:<model>.<point>` | seated astride an animal's back, or on a prop's rest point; faces its front |
| `sag`, `arch`, `slump` | `{slump: who, strength: 0.6}` | the trunk, by a strength 0-1; `sag` may take `side` |
| `twist` | `{twist: who, side: left, strength: 0.5}` | the trunk turns |

The solve runs in a fixed order: pose, placement (`on_ground`, `distance`, `left_of`, `face`), `sit_on`, limbs, qualities,
`look_at`, `on_ground` again. A step that would break a met constraint is undone and reported missed.

## 6. Shots

`camera: {shot: "<size>, <angle>, <side>, <lens>, on <subject>"}`. Words are split by commas; only the size and the
subject are needed. `on <name>` may also follow the size without a comma: `close-up on olgerd`.

- **Sizes:** `extreme-close-up`, `close-up`, `medium-close-up`, `medium`, `cowboy`, `full`, `wide`, `extreme-wide`
  (frames the whole scene; no subject needed); for two subjects `two-shot` (full figures), `medium two-shot` (heads to
  waists), `close two-shot` (heads to chests), `over-the-shoulder` (from behind the first, at the second's face).
- **Angles:** `eye-level` (default), `high`, `low`, `birds-eye`, `worms-eye`, `dutch` (`dutch 25 left`).
- **Sides:** `front` (default), `three-quarter-left`, `three-quarter-right`, `profile-left`, `profile-right`, `behind`.
  On one subject they are measured from its own facing. On a two-shot they are measured from the pair: `front` and both
  profiles look across the line between them, so both faces show; three-quarter turns 30° off it.
- **Lenses:** `normal` (default), `wide lens`, `telephoto`.
- **Two subjects:** `on conan and nefertiti`. When the two face each other, the first is on the picture's left.

## 7. Animals and props

```yaml
animals:
  - {model: horse, clip: Idle, time: 0, position: [0, 0, 0], turn: 90, size: 1}   # turn 0 faces +z; 90 faces +x
props:
  - {model: cross, position: [0, 0, -1], turn: 0, size: 1}
```

Animals: horse, horse-white, donkey, cow, bull, alpaca, deer, stag, wolf, fox, husky, shiba-inu, triceratops-standing.
Their clips include Idle, Walk, Gallop, Eating; an unknown clip is refused with the list. A rider:
`{on_ground: horse}` then `{sit_on: conan, on: horse}`. Props: triceratops, cross, hill.

Your own `.glb` prop or body is `model: local:<file name>`. `render.mjs` looks for the file beside the scene, then in
`dist/models/`, `dist/models/props/` and `dist/models/animals/`. The studio first fetches its own served
`models/props/<file>`, then `models/<file>`, so a copy in `dist/models/props/` opens with no prompt; only a file
in neither place is asked for with **Find file…**.

## 8. Beats (shot lists for cut scenes)

A scene may carry `beats:`, up to 8 pictures of the same set and cast. Each beat is `{name, shot, narration?,
constraints?, animals?}`. It starts from the scene as written, takes its own shot, and its constraints are added to
the scene's, or replace the scene's constraint of the same kind on the same target (`face: conan` replaces
`face: conan`). Its animals change the scene's animal of the same model (`{model: horse, clip: Gallop}`).

```yaml
beats:
  - {name: the-grab, shot: "medium two-shot, profile-left, on olgerd and conan", narration: true}
  - name: the-snap
    shot: close-up on olgerd
    constraints:
      - {reach: conan.rightHand, target: olgerd.leftWrist}
```

`node render.mjs scene.yaml out/ --beats --strict` writes `out/<beat>/` (every pass and the solved scene) for each beat
and `out/beats.json` (each beat's name, shot, narration flag, pass files and misses).

**From a game-engine cut-scene plan** (`plan.frames` in a book's `cutscenes/<id>.yaml`):

| Plan | Aether |
|---|---|
| `plan.cast` (ids) | `figures`, one per person: a known character (`conan`, `human`) or `mannequin`, a short `name` |
| `plan.place` | nothing: Aether stages bodies, not places (a prop when one matters) |
| frame `id` | beat `name` |
| frame `shot` (free words) | beat `shot` in Aether's words (`medium` with two people → `medium two-shot`; `close on X` → `close-up on x`) |
| frame `positions` and `hands` | the scene's constraints for what holds in every frame, the beat's for what changes |
| frame `narration: true/false` | beat `narration` |
| frame `beat`, `changed` | read them to choose the constraints; they are not written |

A worked example, the-broken-arm in three beats: [docs/cutscene-to-aether.md](docs/cutscene-to-aether.md).

## 9. Errors and fixes

Errors print as `Error: <message>` and one `Hint:` line; add `--debug` for the stack.

| You see | Fix |
|---|---|
| `"medium shoot" is not a shot size` | use the words in section 6, comma-separated, `on <name>` last |
| `a two-shot needs two subjects` | end the shot with `on <a> and <b>` |
| `no figure, animal or prop called x; names are ...` | use one of the names listed (section 4) |
| `model ... is missing: run node tools/fetch-animals.mjs` | run the command it names (characters: `node tools/fetch-characters.mjs`) |
| `Beat 2 (look): ...` | the message after the colon is about that beat's scene |
| `reach ...: MISSED by 30 cm` | the target is out of arm's length: bring the figures closer with `distance` |
| `contact ...: MISSED` | give `at:` a point in front of the bodies, or use two `reach`es to one point |
| `left_of` met but the picture is the other way round | the shot's side flips it: for a pair, the shot's first subject is on the left |
| `readable: ... turn reads as 14 px` | a closer shot, or a stronger turn |
| `warning: resolution ... will not open in the studio` | use one of 1280x720, 1024x1024, 1536x1024, 1024x1536, 1920x1080 |

Keep figures 0.5 m or more apart unless they touch; nothing stops a hand inside a body. A scene file name and every
file it names (backgrounds, `local:` bodies) are relative to the scene's folder.
