# AGENTS.md: staging a scene with Aether

This page is the whole path for an agent: write a short YAML scene, render it, read the report, fix and render again.
Every field is specified in [AETHER_USAGE.md](AETHER_USAGE.md) § 3; you should not need it for ordinary scenes.

## 1. The loop

Three routes, by what you have (the same as README § For AI agents):

- **A browser, no shell:** open `https://sheikkinen.github.io/aether/render.html#yaml=<the scene YAML, URL-encoded>`.
  The page draws on the CPU (no WebGL), shows colour, depth and pose side by side, then prints the report, any
  `readable:` warning and any error with its `Hint:` as text; wait for the line `Status: done…` or `Status: error…`; a done line ends `; no clipping` or `; CLIPPING:` and the worst part over the 0.5 cm skin limit.
  `#beats&yaml=…` renders every beat. Named close-ups (`closeups:`) follow the main pictures, colour, depth and pose
  each; `#closeup=<name>&yaml=…` draws only that one. At most a few links per scene: read the report, fix, open the next link.
  Worked link: `https://sheikkinen.github.io/aether/render.html#yaml=figures%3A%0A%20%20-%20%7Bname%3A%20Conan%2C%20character%3A%20conan%7D%0A%20%20-%20%7Bname%3A%20Nefertiti%2C%20character%3A%20human%7D%0Aconstraints%3A%0A%20%20-%20%7Bon_ground%3A%20conan%7D%0A%20%20-%20%7Bdistance%3A%20%5Bconan%2C%20nefertiti%5D%2C%20metres%3A%200.7%7D%0A%20%20-%20%7Bface%3A%20conan%2C%20toward%3A%20nefertiti%7D%0A%20%20-%20%7Bface%3A%20nefertiti%2C%20toward%3A%20conan%7D%0Acamera%3A%20%7Bshot%3A%20%22medium%20two-shot%2C%20on%20conan%20and%20nefertiti%22%7D%0A`
  A scene too long for a plain link (about 2,000 characters) goes as `#z=`, base64url of raw deflate; this line writes it:
  `python -c "import sys,zlib,base64;c=zlib.compressobj(9,zlib.DEFLATED,-15);print('https://sheikkinen.github.io/aether/render.html#z='+base64.urlsafe_b64encode(c.compress(open(sys.argv[1],'rb').read())+c.flush()).decode().rstrip('='))" scene.yaml`
- **A shell and the network:** the commands below.
- **No network and no browser:** not supported (but see "No network?" below for an attached zip).

```bash
node tools/fetch-characters.mjs            # once per clone: Conan and Nefertiti (CC0) into dist/models/
node tools/fetch-animals.mjs               # once, if a scene has animals
gh release download props-cc0 -R sheikkinen/aether -D dist/models/props   # once, if a scene has props (cross, hill)
node render.mjs scene.yaml out/ --strict   # solve, frame the shot, write the pictures
```

1. Write the scene (section 2), starting from the closest recipe in section 10. Say *where things are* with
   constraints, never joint angles. Start figures near where they should end (`position`): the solve moves little.
2. Render with `--strict`. Standard error has one line per constraint, `met (0.4 cm)` or `MISSED by 12.0 cm`, and
   any `readable:` warning; the exit code is 1 when anything is missed.
3. Look at `out/aether-rgb.png`. Fix the scene (section 9), not the picture, and render again into a fresh folder.

Output: `aether-rgb.png` (shaded colour), `aether-depth.png` (near is white), `aether-ink.png`, `aether-mask.png`,
`aether-pose.png` (OpenPose), `keypoints.json`, `scene.yaml` (the solved scene with its constraints: drawn again it is
solved again, and may move) and `posed.yaml` (the same pose with no constraints: draw this one to get the same picture
again unchanged; drawn alone it has no skin judge, only the `overlap:` estimate).

**No network?** (a sandbox with Node but no internet, such as ChatGPT's): attach
`https://github.com/sheikkinen/aether/archive/refs/heads/main.zip`, unzip it and run `node render.mjs` in the folder; it
needs only Node, no `npm install`. Offline, only the mannequin and the Angel work unless you also attach the bodies from
the `characters-cc0` release (`https://github.com/sheikkinen/aether/releases/tag/characters-cc0`) and put them in
`dist/models/`: `conan.json` and `conan.bin` for Conan, `human.json` and `human.bin` for Nefertiti (add `conan-skin.png`
or `human-skin.png` for `look: textured`). A scene naming a missing body renders it as the mannequin, with a warning.

## 2. Minimal scene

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
camera: {shot: "medium two-shot, on conan and nefertiti"}   # keep the quotes: in {...} a bare comma ends the value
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
| `human-full` | Nefertiti, fuller figure | as `human`; skins `realistic`, `conan-ivory`, `conan-bronze` |
| `hyborian-woman` | lithe strong woman, 1.67 m, dark ponytail | rigged MakeHuman body (B-29), nude; skins `realistic`, `drawn` |
| `hyborian-man` | heavily muscled man, 1.88 m, short dark hair | as `hyborian-woman` |
| `hyborian-man-plain` | the Hyborian man without genitals | for the genital prop: `props: [{prop: genitals, pose: hang}]` |
| `angel` | armoured angel | wings and a broken halo |
| `yasmina` | Yasmine | hand-built |

`look: textured` puts a body's baked skin on (`skin: realistic` for Conan's second skin; `skin: conan-ivory` or
`conan-bronze` for Nefertiti drawn as in the Conan books: `{character: human-full, look: textured, skin: conan-bronze}`;
`skin: drawn` for a Hyborian in the same house style); the default look is plain grey
or flesh, which depth and pose models prefer. Any other person (Olgerd, a guard) is a `mannequin` with that `name`.

**Heights.** At rest: mannequin 1.95 m, Angel 1.95 m to the crown (wings higher), Conan 1.81 m, Nefertiti 1.78 m,
Yasmine 1.68 m. `height: 1.62` (1.4 to 2.1 metres) scales a figure about the floor, so "his head above hers" is
`height: 1.95` on him and `height: 1.62` on her. Constraints, `on_ground` and `sit_on` use the scaled body.

**Figure props: wings, halo, sword, knife, second arms, hands, horns, tail.** Any figure wears them under its own `props:`, and they follow its
pose. An angel is Nefertiti or Conan with `wings` (and a `halo`), never a second figure standing behind:

```yaml
figures:
  - name: Seraph
    character: human
    props: [{prop: wings}, {prop: halo}]      # wings find a rigged body's back by themselves
  - name: Conan
    character: conan
    props: [{prop: sword}]                    # in the right hand, blade down; joint: wristL for the left
  - name: Devil
    character: conan
    props: [{prop: horns}, {prop: tail, shape: raise}]   # a devil: horns at the temples, a tail from the spine's base
```

| Prop | Sits on | Notes |
|---|---|---|
| `wings` | the back | a pair, sized to the shoulders; spread by `joints: {wingL: [...], wingR: [...]}` |
| `halo` | the head | a broken gold ring behind the crown |
| `sword` | `wristR` | `joint: wristL` for the other hand; `turn: [90, 0, 0]` points it forward |
| `arms` | below the shoulders | a second pair of arms on a rigged body (Conan, Nefertiti), joints `shoulder2L`.. |
| `hand` | `wristR` | a hand with fingers in place of the figure's own: `joint: wristL` for the left, one prop per hand; `scale:` only. Grips (`hands:`) show on it, on any figure |
| `horns` | the head | a pair at the temples, sized to the skull; `shape: curved` (default), `ram` or `straight`; `color: '#rrggbb'`, `scale:`; no offset or turn |
| `tail` | the base of the spine | a tail with bones, bent by a word: `shape: hang` (default), `curl`, `raise` or `wrap`; `tip: plain` drops the spade; in the overlap lines |

At most 8 props a figure. Props show in the colour and depth pictures, not the pose picture. Details: AETHER_USAGE.md,
Props.

## 4. Names and points

- A figure answers to its `name` (any case), to its character when only one figure has it, or to `figure1`..`figure4`.
- An animal answers to its model (`horse`) when only one has it, else `animal1`..; a prop to `prop:<model>`, else `prop1`...
- A point is `name.point` or a world point `[x, y, z]` in metres (y up; the floor is y 0).
- Figure points: `head`, `face`, `neck`, `chest`, `back`, `belly`, `pelvis`, `leftShoulder`, `leftElbow`, `leftHand`,
  `leftWrist`, `leftHip`, `leftKnee`, `leftFoot`, `leftAnkle`, `leftSole`, the same with `right`, and `centre`, `top`.
  Left and right are the figure's own. On a hand with fingers (B-27): `leftHand` is the middle of the palm,
  `leftFingertips` the middle fingertip, `leftHeel` the heel of the palm, `leftThumb` the thumb tip (and `right...`);
  each works in `reach`, `contact`, `look_at` and a close-up.
- Partner points (B-32), where another body is touched, read off the skin on a rigged body: `lips`, `nose`,
  `leftCheek`, `rightCheek`, `nape`, `leftWaist`, `rightWaist`, `lowerBack`, `buttocks`, `leftThigh`, `rightThigh`.
  They work in `reach`, `contact`, `look_at` and a close-up (`"close-up, front, on conan.lips and nefertiti.lips"`).
- Anchors: any spot on a figure's surface, picked from a render and named in the scene's `anchors:` (section 10, "A point
  picked from a picture"). An anchor works wherever a figure point does, as `angel.cheekMark`.
- Animal points are its joints: `head`, `neck`, `spine`, `tail`, `frontFootL`, `hindFootR`, ...
- Prop points: the cross has `leftNail`, `rightNail`, `feetNail` and `footrest`; the fallen Triceratops `skull`,
  `hornTip` and `ribcage`; the hill `crest`.

## 5. Constraints

One kind per item. `within:` (cm, or degrees for `face`/`look_at`) changes the tolerance of 2 cm / 5°. `offset: [x, y,
z]` is metres in the target's own frame: +x its left, +y up, +z its front.

| Kind | Form | What moves |
|---|---|---|
| `pose` | `{pose: who, base: kneeling}` | every joint, from a preset: standing, reclining, flight, carrying, fetus, kneeling, on-fours, jack-o, or `rest`; `kneeling` is upright on both knees, thighs and trunk straight up (lean it with `slump` or `arch`) |
| `on_ground` | `{on_ground: who}`, `feet: both` | the height (also on the hill); with `feet: both` a raised leg too. A standing figure is met when each supporting sole (not lifted more than 1.5 cm above the other) is within 1 mm of the ground; the line names each sole (`left sole 0.0 mm, right sole raised 41.8 mm`) |
| `distance` | `{distance: [a, b], metres: 1.2}` | the second along the line between them, else the first; props never move |
| `left_of` | `{left_of: [a, b]}`, `gap: 0.25` | a on the picture's left of b, as the camera sees it |
| `face` | `{face: who, toward: point}` | the whole figure or animal turns about the vertical |
| `reach` | `{reach: who.rightHand, target: point}` | that arm or leg; a target out of reach is missed by the distance |
| `contact` | `{contact: [p, q], at: point}` | both hands/feet named move to meet at `at`, else halfway; a figure's own two hands are pressed palm to palm, fingers up (praying, see Hands) |
| `look_at` | `{look_at: who, target: point}` | neck and head only; to bow the head, aim at the floor in front of the figure (below) |
| `attach` | `{attach: who.leftWrist, to: prop:cross.leftNail}`; both ankles: `{attach: [who.leftAnkle, who.rightAnkle], to: prop:cross.feetNail}` | the body fitted to fixed points; `to` is one point, so each nail gets its own line |
| `sit_on` | `{sit_on: who, on: horse}` or `on: prop:<model>.<point>` | seated astride an animal's back, or on a prop's rest point; faces its front |
| `sag`, `arch`, `slump` | `{slump: who, strength: 0.6}` | the trunk, by a strength 0-1; `sag` may take `side` |
| `twist` | `{twist: who, side: left, strength: 0.5}` | the trunk turns |
| `hold_hands` | `{hold_hands: [a.rightHand, b.leftHand], grip: interlaced}` | both arms (one, for `grip: wrist`); see Hands below |
| `embrace` | `{embrace: [a, b]}`, `how: from_behind`, `arms: one` | both: placed together, arms round each other; see Two figures |
| `kiss` | `{kiss: [a, b]}`, `tilt: left` | both: placed face to face (unless embraced or carried), necks and heads |
| `carry` | `{carry: [a, b]}`, `how: over_shoulder` | both: a stands and holds, b is lifted and laid on a's arms or shoulder |

The solve runs in a fixed order: pose, placement (`on_ground`, `distance`, `left_of`, `face`, and the pair words
placing their pair), `sit_on`, limbs (an embrace's arms here), qualities, `look_at`, a kiss's heads, `on_ground` again. A step that would break a met constraint is undone and reported missed.

- **A figure's height:** `position: [x, y, z]` puts the pelvis y metres up. With `on_ground` the y is only a start:
  the solve lifts or lowers the figure until its lowest point is on the floor, so write 0.99 whatever the pose (a
  kneeling figure ends with its pelvis near 0.52).
- **Bowing a head:** `look_at` the floor in front of the figure, from its own pelvis so it holds wherever it stands and
  faces: `{look_at: who, target: who.pelvis, offset: [0, -1, 1.2]}` standing, `offset: [0, -0.5, 0.9]` kneeling. There
  is no `bow` word: this line is it.

- Every `to`, `target`, `toward` and `at` is **one** point; two hands on two points are two constraints.
- An arm reaches about 0.6 m from the shoulder: for a hand on another body, stand the two 0.4 to 0.7 m apart
  (`distance`); a `reach` that misses by tens of centimetres means they stand too far apart.
- **A tall figure holding a shorter one** (`height:` 1.95 and 1.62): his hands reach her shoulders, not her waist or
  belly. Stand them 0.4 m apart (`distance`), aim both hands at `leftShoulder` and `rightShoulder` (or `back` with
  `within: 8`), and give her hands his `chest`. A hold that misses by a few centimetres reads as a hold: add
  `within: 6` rather than spend a render. Aim one `look_at` at the other's `neck` when both look at each other.
- `left_of` only orders two figures for the camera; put the order in `position` as well, so the solve need not swap them.
- Qualities (`arch`, `twist`, `slump`, `sag`) stop where a met hand or foot would move; on a figure with reaches, keep
  the strength at 0.5 or below, or drop the quality.

### Hands (B-25)

- **Elbow, knee and palm words** on `reach` and `contact`: `elbow:` or `knee:` takes `out`, `down`, `back`, `forward`,
  `in` or `up` (the figure's own: `out` is away from its body), and the solve leans the joint that way. `palm:` takes a
  word (`down`, `up`, `forward`, `back`, `in`, `out`) or `{toward: point}`. A palm counts within 20°; a miss says so:
  `MISSED by palm 27° off (3.3 cm)`. Words only, never angles.
- **Grips:** `hands: {right: point, left: fist}` on a figure (or `hands: fist` for both). What each looks like:
  - `relaxed` (the default): fingers straight, fanned a little apart.
  - `open`: fingers spread wide and bent slightly back, the thumb out.
  - `flat`: fingers straight and together, the thumb alongside: a praying hand (B-27).
  - `fist`: every finger curled into the palm, the thumb over them.
  - `point`: a fist with the index finger straight out.
  - `grasp`: fingers half closed, as round a bar or a wrist.
  - `pinch`: fingers a little curled, index and thumb toward each other.
  - `interlaced`: fingers spread wide and bent, to lace between another hand's.
  - `rest`: fingers together and softly bent, the hand lying on a body (an embrace's hands take it).
  - On a skinned hand a closing grip's thumb stops where it rests on the other fingers (978 round 5: every grasp, fist
    and pinch put the thumb 6 to 9 mm into a finger): its curl is taken down until it is no more than 3 mm in.

  A body without finger bones (the
  mannequin, the Angel, Yasmine) says `hands: <Name>: fist not shown (...)` in the report, unless it wears the hand
  prop on that wrist: `props: [{prop: hand, joint: wristR}, {prop: hand, joint: wristL}]` (B-26), a hand with fingers
  that replaces its own. The hand model comes with the bodies (`node tools/fetch-characters.mjs`, or
  `node tools/cut-hand.mjs` from `human.bin`); without it the prop is skipped with a warning.
- **Genitals** (B-29): `props: [{prop: genitals, pose: rise}]` puts a penis and scrotum on a figure's pelvis
  (`hyborian-man-plain` is built for it). `pose:` is a word: `hang` (default), `lift`, `rise`, `curve-left`,
  `curve-right`. It wears the body's skin and lays a body's own genitals flat. Model: comes with the bodies
  (`node tools/fetch-characters.mjs`), or `node tools/cut-genitals.mjs`;
  check: `node tools/genital-fit.mjs scene.yaml`.
- **Praying hands** (B-27): `{contact: [who.leftHand, who.rightHand], at: who.chest, offset: [0, -0.04, 0.22]}`, a
  figure's own two hands. They take `flat` (an explicit `hands:` wins) and are pressed flat together along their length,
  heels and fingertips touching, fingers up. It is met only when the palms are pressed (within 1 cm), the palms face
  within 15°, the fingers point within 25° of the chest's up and within 15° of each other, the middle fingertips are
  within 1.5 cm, the thumbs lie nearer the chest than the palms, and the wrists sit between the elbows and the
  fingertips in height: `met (0.0 cm, palms 1°, fingers 1° from up, 0° apart, tips 1.1 cm, thumbs in)`, or
  `MISSED by tips 3.3 cm (...)`, `MISSED by wrists 2.1 cm below the elbows (...)`. Meet them about 22 cm in front of the
  chest: nearer, a forearm passes into the chest; lower, the wrists drop under the elbows. `elbow: down` keeps the
  elbows in. The recipe is in § 10.
- **`fingers: up`, `forward` or `down`** on `contact` and `hold_hands` turns the hands' fingers that way (own-hands
  `contact` defaults to `up`); the line adds `fingers N° from forward`.
- **Holding hands:** `{hold_hands: [a.rightHand, b.leftHand], grip: interlaced}`. Grips: `clasp` (the default),
  `interlaced`, or `wrist` with a wrist for the second point (`[conan.rightHand, nefertiti.leftWrist]`: only his arm
  moves, and she keeps her own reach). It sets the grips itself, takes `at:` and an `elbow:` word, and is met within
  2 cm and 20°. Two riders can hold hands.
- **Overlap lines** (a scene with no constraints, placed by hand): the report ends with one `overlap:` line per pair (a
  lone figure: `overlap: Nefertiti: clear`): `clear`, `hands held, otherwise clear`, `touch near ...` (2 cm or less) or
  `Nefertiti's right forearm is 4.3 cm inside Conan near the chest`, read on capsules round the bones. `--strict` exits
  1 past 3 cm. A solved scene has `skin:` lines instead (below). The render page prints the same lines.
- **Close-up on a body part:** `"close-up, front, on seraph.rightHand and devil.leftHand"` (one or two figure points,
  `close-up` or `extreme-close-up`), in `camera:`, in a beat, or as a named close-up:
  `closeups: [{name: hands, shot: "close-up, front, on seraph.rightHand and devil.leftHand"}]`, rendered with
  `node render.mjs scene.yaml out/ --closeup hands` (or on the render page, after the main pictures). A hand
  close-up holds the whole hand, wrist to fingertips, with a margin; on a figure's own two hands pressed together
  (praying) both hands fill the frame, the chest only round them.
- **How a pair is kept apart** (B-37): each figure is filled with balls fitted inside its own skin and bound to its
  bones by the skin's own weights. Every placement reads one distance between balls, r1 + r2 - d, with one limit,
  0.5 cm. A pair word names the parts it brings together (an embrace: each hand on its partner and the two trunks; a
  kiss: the two heads; a carry: the carried body on the parts that bear it), and those touches aim at 0. After the
  pair words, one clearing pass turns the joints of the parts that overlap, and moves the roots, to lower the summed
  overlap and every declared touch's gap; a hand stays where its word laid it on the partner. Then the real skin judges
  (`skin:` lines), and up to six spread points of each part past the limit are followed on the real skin in the next
  pass (round 2 of review 978). A pair word may drift a little during a pass and is held again after it by its own
  light hold (an embrace's hands, a kiss's head search that keeps the followed head points out, a carry settled back on
  its supports); a figure whose feet left the floor is stood on it again. The pass is run with a narrow drift, then, if
  skin is still in skin, with a wider one from the same start, and keeps the lowest pose with every word met and every
  figure's lowest foot within 0.5 cm of the floor. One figure's parts that always touch (an upper arm and its chest) are found by
  sampling poses, not listed.
- **The contact solve** (978 round 3): after the clearing pass, short constrained solves (an augmented Lagrangian
  round damped Gauss-Newton, `dist/constraints/pose-solver.js`, no library) move the paired figures in stages: an
  upper arm folded into its own chest (that arm), the hands (each embracing arm: its palm within 3 mm of the partner's
  skin on the parts its word lays it on, or no further off than it was laid, up to 1 cm, read wherever on those parts
  is nearest, so a hand moved for clearance slides along the partner instead of letting go; 978 round 5), the lips (spine, chest, neck and head of both, the lip surfaces
  brought together with nose, cheek and chin kept out of the other face), then the support (place and legs: each standing figure's supporting soles on the ground, a carried
  body on its supports, read on the skin). Every stage holds every clearance and every met word within 1 mm of where it
  was, and the skin the judge found touching between the bodies at the start; a standing figure's legs stay within 20
  degrees of where the solve found them, and an elbow bends no more than its room (978 round 7): the deepest bend at which
  that body's forearm and upper arm stay within the limit of each other at that forearm twist, either way of twist, read once
  per body and side with the judge and the arm out to the side (about a minute a side; a thick arm has less room, and on some
  bodies a forearm turned fully has none). A raised or turned-in shoulder folds the elbow sooner: where the judge finds an
  elbow folded after a pass, that elbow's room near its twist is lowered below the bend it had, for the rest of the solve (978 round 8). A hand is
  laid with its elbow within its room too. Each stage reads the skin as it starts (a skin read once rides the bones, which
  bends it out of true in a far pose: 978 round 5 found a cradled back reading as resting 9 cm off the forearm); the
  skin judge then reads the result and its points past the limit are followed in the next of up to five passes. A figure
  alone whose arms are in its own body is solved the same way, arms only, leaving any arm a word placed. The pose
  kept is the best judged (978 round 4): a pose with no skin past the limit, between bodies or within one, first, so
  a clear pose wins over one that keeps a word; then one clear between bodies; then no word lost that was met before;
  then least skin of one body in another, then least of a figure in its own body, then fewest words missed. Read the
  `embrace:` line for each hand's gap. A hand's depth in the partner is read over its whole skin, the thumb too, and
  which points of a hand or a supporting part are read does not depend on the pose, so a reopened scene reads what the
  solve read (978 round 6). Last, a standing figure whose lower sole is off the floor, above or below it, is
  moved onto it with whatever it carries, and soles still split (one up, one down) are solved once more by the legs and
  place, starting from the floor (978 round 6); two own-body depths within 0.5 mm count as one there, so fewer missed
  words decide. The result does not depend on the machine's speed (no time limits).
- **Skin lines** (B-37): a solved scene's report ends with `skin:` lines read on the real skin, every vertex, clothing
  left out: one per pair (`skin: Conan and Nefertiti: clear; trunks 0.4 cm apart`, or the deepest parts, `Conan's left
  hand 6.4 cm into Nefertiti's chest; ...`) and one per figure with a forearm, hand, shin or foot in the rest of its own body
  (each vertex, and between vertices round any corner found inside), or, on a skinned body, an upper arm in its own
  chest, a thigh in its own hips or the other leg, the head's skin (a ponytail, the chin) in the trunk, arms or legs, a
  forearm in its own upper arm or the upper arm in its forearm (the elbow, 978 round 7), or
  a finger in another finger of the same hand (a loose piece of skin, such as a hair strand apart from the body's surface, is
  read against the whole connected body, 978 round 7; 978 rounds 4 and 5: these are read from the bind pose, so skin that
  touches there at rest is not counted, and a point deeper than the nearest-face read reaches is still read). The one rule: no
  part more than 0.5 cm into any skin, the partner's or its own. The pair line's trunk gap is read between the two
  trunks' skins only, whatever part lies nearer (978 round 6). In a solved scene `--strict` fails on any depth over it. Today
  (round 8 of review 978: see its answer for which test scenes pass it). A part is read inside whether its points or only its
  triangles cross the other skin (every triangle longer than 8.7 mm is split until a point is found). A skin triangle belongs to the part most of its corners belong to (978 round 8: a triangle
  with two upper-arm corners is the arm's, not the chest it folds into). A figure standing
  alone with its hands in its thighs (the default standing pose) has its arms moved out by the contact solve.
- **See the ball body** (B-38): `node render.mjs scene.yaml out/ --balls` also writes `aether-balls.png`, the same
  camera with each figure drawn as the balls the solve keeps apart (one colour per figure), a ball more than 0.5 cm
  into another figure's ball in red, a ball in another part of its own body in orange, and a report line `balls: ...`.
  A character's balls are fitted on its first run (under a minute), standing at the origin so every scene fits the same
  body, and kept in the system temp folder (`aether-balls/`, numbers to a micrometre), finer on the hands and head. They reach to within about 1 cm of the skin, so balls apart can still be
  skin touching: the `skin:` lines judge.
- **`--solve-only`** writes `scene.yaml`, `keypoints.json` and `report.txt` without pictures, in under 2 s when the
  skin judge finds nothing past the limit (a figure in its own body is solved out, about 30 s; a
  two-figure pair word on skinned bodies takes longer, about 1 to 7 minutes with the clearing pass, the contact solve and the skin judge): use it to try placements before a render.

### Two figures (B-32)

One line places two bodies together; nothing else is needed but `on_ground` for whoever stands. Write the figures
0.6 m apart where they will meet; the word moves them.

- `{embrace: [a, b]}`: face to face, trunks touching, a's hands round b onto the shoulder blades (else the waist), b's
  over a's shoulders, round the neck or the top of the back (978 round 5: an arm closed round a waist folds its own
  armpit into the chest). `how: from_behind`: a at b's back, arms round b's belly, b's hands on a's hands by the wrists. `arms: one`:
  right arms only (from behind a's hands at two heights, the right higher, so the fingers do not meet; b's on a's
  forearms by the wrists; 978 round 6). Where no way or elbow lays an arm clear of its own chest, a grid of the arm's
  turns is tried and the judge's own crease read picks one (her arms round his neck go up with the elbows out; 978
  round 6). Met when every hand's palm lies within 3 cm of the partner's skin on those parts and the trunks touch;
  the solve rests each palm on it. Each arm is laid round the partner,
  not through it or through the partner's arms (B-33), and the embrace is held again after every later move (a pose
  quality, `look_at`, a kiss, `on_ground`), so `{arch: b, strength: 0.5}` or `sag` inside an embrace is kept; in a kiss
  inside an embrace, a figure with no `arch`, `twist` or `slump` of its own leans its trunk into the kiss. Face to face,
  an embrace adds its own lean as if written after it: a slumps 0.25 over b, b arches 0.3 (not reported; a figure the
  scene gives `slump`, `arch` or `sag` keeps its own), so the chests meet and the elbows go behind the back. The lean is
  held while the words are met, left free in the clearing pass (the skin may need the backs straighter), and kept
  within its tolerance in the contact solve (so a body is not tipped from the ankles instead). The hands
  of an embrace take the grip `rest` (fingers together, softly bent) unless the figure names its own `hands:`.
- `{kiss: [a, b]}`: lips together, noses clear, each head tilted its own right (`tilt: left` for left), so the heads
  go opposite ways as seen. With an embrace or a carry of the same two it only turns the heads (a carried figure may
  raise itself too). Met within 1.5 cm at the lips, the noses at least 1.5 cm apart, each head 8° over. A close-up on the lips is a
  named close-up (`closeups: [{name: lips, shot: "close-up, three-quarter-left, on conan.lips and nefertiti.lips"}]`; the side is
  measured from the first figure, so from its `front` the other head hides the lips; `tilt: left` wants `three-quarter-right`), drawn only
  by a second run with `--closeup lips`.
- `{carry: [a, b]}`: a stands and carries b in both arms, b's back on a's left forearm, knees over the right, b's
  right arm round a's neck (`how: cradle`, the default). `how: over_shoulder`: b's belly on a's right shoulder, legs
  down a's front, a's right arm round b's thighs, b's arms hanging down a's back (the lowest hang clear of b's own
  chest and of a; 978 round 6). Met when each support rests within 3 cm, read on the skin, and b is off the floor.
- **The library** in `pairs/` (CC0), each met under `--strict` but not yet clear on its skin lines, Conan and Nefertiti (`human-full`; `human` in the front
  embraces `embrace` and `kiss-embrace`, whose arms fit round the plainer body) unless named:
  `kiss`, `embrace`, `embrace-from-behind`, `kiss-embrace`, `carry-cradle`, `carry-shoulder`, `conan-yasmina-kiss` and
  `conan-carries-yasmina` (Yasmine). Copy one and change the names and characters.
- A pair of very different heights (the 1.95 m mannequin with Nefertiti) may miss a kiss inside an embrace: bring the
  heights nearer with `height:`.

## 6. Shots

`camera: {shot: "<size>, <angle>, <side>, <lens>, on <subject>"}`. Only the size and the subject are needed. Words
may be split by commas or by spaces: `shot: wide eye-level front on conan` reads the same. With commas, **quote the
whole shot**: YAML ends an unquoted value at a comma inside `{...}`.

- **Sizes:** `extreme-close-up`, `close-up`, `medium-close-up`, `medium`, `cowboy`, `full`, `wide` (each needs
  `on <name>`; a full or wide shot frames the body as posed, so a kneeling or sitting figure is centred and fills it), `extreme-wide` (the only size with no subject: the whole scene, small); for two subjects `two-shot` (full figures), `medium two-shot` (heads to
  waists), `close two-shot` (heads to chests), `cowboy two-shot` (crowns to knees, for an embrace), `over-the-shoulder` (from behind the first, at the second's face).
- **Angles:** `eye-level` (default), `high`, `low`, `birds-eye`, `worms-eye`, `dutch` (`dutch 25 left`). A `low` or
  `worms-eye` that the floor would flatten (a full or wide shot) moves in with the wide lens by itself, so it still
  looks up; a lens you name is kept.
- **Sides:** `front` (default), `three-quarter-left`, `three-quarter-right`, `profile-left`, `profile-right`, `behind`.
  On one subject they are measured from its own facing. On a two-shot they are measured from the pair: `front` and both
  profiles look across the line between them, so both faces show; three-quarter turns 30° off it.
- **Lenses:** `normal` (default), `wide lens`, `telephoto`.
- **Two subjects:** `on conan and nefertiti`. When the two face each other, the first is on the picture's left.
  A two-shot looks across the line between the two, whatever else is in the scene: to see a horse side-on, frame the
  horse or the rider (`full shot, low angle, three-quarter right, on conan`), not the two people.
- **Three or more people:** frame the two outer ones as a pair, `two-shot, on constantius and salome`: all three show,
  the first on the left. With the middle one in a tighter two-shot (`cowboy two-shot, on constantius and taramis`),
  move the third out of it in that beat (`distance: [taramis, salome], metres: 1.6`).
- **Close on a thing with height** (a figure on a cross, on a horse): a close-up shows only head and beam. Use a
  `medium shot, low angle, three-quarter left, on conan` and bow the head (`look_at: conan, target: [x, 0, z]`, a floor
  point in front of the cross): beam, nailed hands and bowed head read.

### Lights (B-34)

- `lights:` sets a key light, a fill light and an ambient level; each is optional and so is every value in it. Left
  out, a scene is lit as before, to the pixel.

  ```yaml
  lights:
    key: {from: left-above-behind, strength: 1.4, colour: fire}   # a fire behind them
    fill: {from: right-front, strength: 0.4, colour: moon}
    ambient: {strength: 0.6}
  ```

- `from` is in the world, not the camera, so every shot of a scene has the same light: words `left`, `right`,
  `above`, `below`, `front` (the way a figure at turn 0 faces), `behind`, joined by `-`, or `[x, y, z]`.
  `strength` 0 to 4 (1 is as before). `colour` `'#rrggbb'` or `white`, `warm`, `cool`, `fire`, `moon`.
- The report gains one line: `lights: key from left-above-behind, strength 1.4, fire; ...`. The render page,
  `render.mjs` and the studio all use the lights (the studio's own lamps are brighter; same directions and colours).

### Your own code (B-34)

On the render page and in the studio, `window.aether` reads, solves and renders a scene; in Node the same calls come
from `node/api-node.mjs` (`const aether = await aetherNode({folder})`). Same calls, same pixels as `render.mjs`.

```js
await aether.read(yamlText);                        // refused with the reason, as the render page would
aether.on('built', ({scene3d, rigs}) => {});        // the three.js scene, before the solve
aether.on('drawn', ({pass, pixels, width, height}) => pixels);   // each picture; return RGBA pixels to replace it
const {missed, report} = await aether.solve();
const {pictures} = await aether.render({passes: ['rgb', 'mask'], closeup: null});   // rgb, depth, ink, mask, pose
aether.sceneText();                                 // the solved scene as YAML; in the studio aether.edit() opens it
```

## 7. Animals and props

Every prop, where it attaches, its options and the release its model comes from: [README § Props](README.md#props).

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
| frame `shot` (free words) | beat `shot` in Aether's words (`medium` with two people → `medium two-shot`; three people → `full shot on <the middle one>`; `close on X` → `close-up on x`) |
| frame `positions` and `hands` | the scene's constraints for what holds in every frame, the beat's for what changes |
| frame `narration: true/false` | beat `narration` |
| frame `beat`, `changed` | read them to choose the constraints; they are not written |

A worked example, the-broken-arm in three beats: [docs/cutscene-to-aether.md](docs/cutscene-to-aether.md).

## 9. Errors and fixes

Errors print as `Error: <message>` and one `Hint:` line; add `--debug` for the stack.

| You see | Fix |
|---|---|
| `"medium shoot" is not a shot size` | use the words in section 6, `on <name>` last |
| `camera: eye-level, front are not part of the camera` | the shot lost its words at the commas: quote it, `shot: "wide, eye-level, front, on a"` |
| `a wide needs one subject` | end with `on <name>`; only `extreme-wide` takes none |
| `one point here, not a list` | give each point its own constraint (one `attach` per nail) |
| `a two-shot needs two subjects` | end the shot with `on <a> and <b>` |
| `no figure, animal or prop called x; names are ...` | use one of the names listed (section 4) |
| `model ... is missing: run node tools/fetch-animals.mjs` | run the command it names (characters: `node tools/fetch-characters.mjs`) |
| `Beat 2 (look): ...` | the message after the colon is about that beat's scene |
| `reach ...: MISSED by 30 cm` | the target is out of arm's length: bring the figures closer with `distance` |
| `contact ...: MISSED` | give `at:` a point in front of the bodies, or use two `reach`es to one point |
| `left_of` met but the picture is the other way round | the shot's side flips it: for a pair, the shot's first subject is on the left |
| `readable: ... turn reads as 14 px` | a closer shot, or a stronger turn |
| `MISSED by palm 27° off (3.3 cm)` | drop the palm word, or give the elbow a word that lets the hand turn |
| `hands: X: fist not shown` | that body has no finger bones: give it the hand prop on that wrist, or use `conan`, `human` |
| `overlap: X's forearm is 6 cm inside Y` | stand the two further apart, or aim the hand further out from the body |
| `skin: X's forearm 4.0 cm into Y's chest` (solved) | try the other `how` or `elbow:` word; the clearing pass has done what it can with these words |
| `kiss needs two different figures` | name two figures: `{kiss: [conan, nefertiti]}` |
| `how is one of cradle, over_shoulder` | use one of the words listed (the first is the default) |
| `warning: resolution ... will not open in the studio` | use one of 1280x720, 1024x1024, 1536x1024, 1024x1536, 1920x1080 |

Keep figures 0.5 m or more apart unless one touches the other (then 0.4 to 0.7 m); in a scene without a pair word nothing stops a hand inside a body, but the `overlap:` and `skin:` lines say so. A scene file name and every
file it names (backgrounds, `local:` bodies) are relative to the scene's folder.

## 10. Recipes

Each renders `--strict` with no misses as written. Copy the closest, then change names and words.

**Argument (two people face to face):** the minimal scene in section 2.

**Rider over a kneeling woman** (needs the animals):

```yaml
figures:
  - {name: Conan, character: conan}
  - {name: Nefertiti, character: human, position: [1.0, 0.99, -0.8]}   # beyond the horse's chest: clear of the low camera
animals:
  - {model: horse, clip: Idle, time: 0, position: [0, 0, 0], turn: 90, size: 1}
constraints:
  - {on_ground: horse}
  - {sit_on: conan, on: horse}
  - {pose: nefertiti, base: kneeling}
  - {on_ground: nefertiti}
  - {face: nefertiti, toward: horse}
  - {look_at: conan, target: nefertiti.head}
camera: {shot: "full shot, low angle, three-quarter right, on conan"}   # framed on the rider: the horse towers
```

**A man hanging on a cross** (needs the props; a close-up crops the arms, so frame the whole figure):

```yaml
figures:
  - {name: Conan, character: conan}
props:
  - {model: cross, position: [0, 0, -0.3], turn: 0, size: 1}
constraints:
  - {attach: conan.leftWrist, to: prop:cross.leftNail}
  - {attach: conan.rightWrist, to: prop:cross.rightNail}
  - {attach: [conan.leftAnkle, conan.rightAnkle], to: prop:cross.feetNail}
  - {sag: conan, strength: 0.8}
  - {slump: conan, strength: 0.6}
camera: {shot: "full shot, low angle, three-quarter left, on conan"}
```

Closer on the cross: change the shot to `"medium shot, low angle, three-quarter left, on conan"` and add
`- {look_at: conan, target: [0.3, 0, 1.2]}` (the head bowed to the ground in front). A true close-up shows only head and
beam and does not read as a cross.

**Three people in a row, one taller:**

```yaml
figures:
  - {name: Salome, position: [-0.7, 0.99, 0], height: 1.66}
  - {name: Taramis, position: [0, 0.99, 0], height: 1.62}
  - {name: Constantius, position: [0.7, 0.99, 0], height: 1.95}
constraints:
  - {on_ground: salome}
  - {on_ground: taramis}
  - {on_ground: constantius}
camera: {shot: "two-shot, on salome and constantius"}
```

**Mutual gaze:** two `look_at`s at each other's faces fight (the second moves the face the first aimed at). Aim the
first at the other's neck: `{look_at: taramis, target: constantius.neck}`, then `{look_at: constantius, target: taramis.face}`.

**An angel and a demon** (wings on a body, not a second figure):

```yaml
figures:
  - {name: Seraph, character: human, props: [{prop: wings}, {prop: halo}]}
  - {name: Conan, character: conan, position: [1.2, 0.99, 0], props: [{prop: sword}]}
constraints:
  - {on_ground: seraph}
  - {on_ground: conan}
camera: {shot: "full two-shot, on seraph and conan"}
```

**Holding hands on horseback** (needs the animals; fingers interlaced, with a close-up on the hands):

```yaml
figures:
  - {name: Seraph, character: human, props: [{prop: wings}, {prop: halo}]}
  - {name: Devil, character: conan}
animals:
  - {model: horse-white, clip: Idle, time: 0, position: [0, 0, 0], turn: 0, size: 1}
  - {model: horse, clip: Idle, time: 0, position: [-1.1, 0, 0], turn: 0, size: 1}
constraints:
  - {on_ground: horse-white}
  - {on_ground: horse}
  - {sit_on: seraph, on: horse-white}
  - {sit_on: devil, on: horse}
  - {hold_hands: [seraph.rightHand, devil.leftHand], grip: interlaced}
  - {look_at: seraph, target: devil.face}
camera: {shot: "full two-shot, front, on devil and seraph"}
closeups:
  - {name: hands, shot: "close-up, front, on seraph.rightHand and devil.leftHand"}
```

**Seized by the wrist** (his hand closes round her wrist as she reaches toward him):

```yaml
figures:
  - {name: Conan, character: conan, position: [-0.35, 0.99, 0]}
  - {name: Nefertiti, character: human, position: [0.35, 0.99, 0]}
constraints:
  - {on_ground: conan}
  - {on_ground: nefertiti}
  - {face: conan, toward: nefertiti}
  - {face: nefertiti, toward: conan}
  - {distance: [conan, nefertiti], metres: 0.75}
  - {reach: nefertiti.leftHand, target: conan.chest, offset: [-0.15, -0.3, 0.3]}
  - {hold_hands: [conan.rightHand, nefertiti.leftWrist], grip: wrist}
camera: {shot: "medium two-shot, three-quarter left, on conan and nefertiti"}
```

**Pointing** (one finger out; a profile close-up shows it best):

```yaml
figures:
  - {name: Conan, character: conan, position: [-0.8, 0.99, 0], hands: {right: point, left: fist}}
  - {name: Nefertiti, character: human, position: [0.8, 0.99, 0]}
constraints:
  - {on_ground: conan}
  - {on_ground: nefertiti}
  - {face: conan, toward: nefertiti}
  - {face: nefertiti, toward: conan}
  - {reach: conan.rightHand, target: nefertiti.face, offset: [0, -0.1, 1.0], elbow: down, palm: down}
camera: {shot: "medium two-shot, three-quarter left, on conan and nefertiti"}
closeups:
  - {name: finger, shot: "close-up, profile right, on conan.rightHand"}
```

**An Angel and a mannequin holding hands** (hand props; needs the animals and the hand model):

```yaml
figures:
  - {name: Angel, character: angel, props: [{prop: hand, joint: wristR}, {prop: hand, joint: wristL}]}
  - {name: Mann, character: mannequin, props: [{prop: hand, joint: wristR}, {prop: hand, joint: wristL}]}
animals:
  - {model: horse-white, clip: Idle, time: 0, position: [0, 0, 0], turn: 0, size: 1}
  - {model: horse, clip: Idle, time: 0, position: [-1.1, 0, 0], turn: 0, size: 1}
constraints:
  - {on_ground: horse-white}
  - {on_ground: horse}
  - {sit_on: angel, on: horse-white}
  - {sit_on: mann, on: horse}
  - {hold_hands: [angel.rightHand, mann.leftHand], grip: interlaced}
  - {look_at: angel, target: mann.face}
camera: {shot: "full two-shot, front, on mann and angel"}
closeups:
  - {name: hands, shot: "close-up, front, on angel.rightHand and mann.leftHand"}   # lines up with the full picture
```

A mannequin's wrist turns less than a body's: point with `palm: in` (thumb up), not `palm: down`, with the arm forward.

**An embrace** (arms round each other's backs), clean with `--strict` (`pairs/embrace.yaml`):

```yaml
figures:
  - {name: Conan, character: conan, position: [-0.3, 0.99, 0]}
  - {name: Nefertiti, character: human-full, position: [0.3, 0.99, 0]}
constraints:
  - {on_ground: conan}
  - {on_ground: nefertiti}
  - {embrace: [conan, nefertiti]}
  - {kiss: [conan, nefertiti]}          # leave out for an embrace without the kiss
camera: {shot: "cowboy two-shot, three-quarter-left, on conan and nefertiti"}
```

**A carry** (in his arms; `how: over_shoulder` for over his shoulder), clean with `--strict` (`pairs/carry-cradle.yaml`).
Only the carrier stands on the floor:

```yaml
figures:
  - {name: Conan, character: conan, position: [0, 0.99, 0]}
  - {name: Nefertiti, character: human-full, position: [0.5, 0.99, 0.4]}
constraints:
  - {on_ground: conan}
  - {carry: [conan, nefertiti]}
camera: {shot: "full, three-quarter-left, on conan"}
```

**Praying hands, kneeling** (a figure's own hands pressed flat, fingers up, at the chest; a close-up on the hands):

```yaml
figures:
  - {name: Nefertiti, character: human-full, position: [0, 0.99, 0]}
constraints:
  - {pose: nefertiti, base: kneeling}
  - {on_ground: nefertiti}
  - {contact: [nefertiti.leftHand, nefertiti.rightHand], at: nefertiti.chest, offset: [0, -0.04, 0.22], elbow: down}
  - {look_at: nefertiti, target: [0, 0, 1.2]}   # the head bowed: a point on the floor in front of her
camera: {shot: "full shot, three-quarter right, on nefertiti"}
closeups:
  - {name: hands, shot: "close-up, three-quarter right, on nefertiti.leftHand and nefertiti.rightHand"}
```

The report: `3. contact: ...: met (0.0 cm, palms 1°, fingers 1° from up, 0° apart, tips 1.1 cm, thumbs in)` and
`overlap: Nefertiti: clear`. Conan prays from the same lines (`met (0.0 cm, palms 10°, ...)`).

**A point picked from a picture** (an anchor: a cheek, a navel, a clasp, a spot no figure point names):

1. Render the scene. The output folder has `aether-rgb.png` and `revision.txt`.
2. Find the spot in the picture and pick it, in zero-based pixels from the top left:
   `node render.mjs scene.yaml out --pick 1010,275 --revision <revision.txt>`.
   `pick.json` gives the figure, the mesh, its topology, the triangle, the weights, the world point, the normal and the
   nearest joint. `pick-crop.png` shows the spot six times larger, with the hit triangle's corners in red, green and blue
   and the spot as a white cross. If a hand covers the spot, add `--only angel` to pick through to that figure. A
   background pixel gives `"hit": false`.
3. Copy `pick.json`'s `anchor` into the scene under a name. Left and right are the figure's own: name them by its body,
   not by the picture. A name that is already a figure point or joint is refused.

```yaml
anchors:
  angel:
    cheekMark: {mesh: head.mesh#2, topology: v425-7c91d55a, triangle: [211, 236, 237], weights: [0.1237, 0.83474, 0.04156]}
constraints:
  - {reach: nefertiti.rightHand, target: angel.cheekMark, palm: {toward: angel.head}}
```

4. Render again. The report adds a line in millimetres. (`--strict` also fails an overlap deeper than 3 cm; without
   constraints between the figures that is read on capsules, so a hand resting on a round head can read about 4 cm deep.)
   `anchor 5: nefertiti.rightHand to angel.cheekMark: 20 mm from the surface point (rests 20 mm off it), 0 mm from where it rests, error [0, 0, 0] mm: met (within 20 mm)`.
   A hand reaching an anchor rests 2 cm off the surface along its normal, so the palm lies on the skin, not inside it.
   `--inspect angel.cheekMark` writes `inspect.json` with where the anchor is now: world, normal, pixel and whether it
   is visible.

The anchor stays on its spot as the figure moves, turns its head or changes look (textured, bare, a skin). It is tied
to one body's mesh: on another body, or a changed one, it is refused with "has changed", so pick it again there. A met
reach says where the middle of the hand is. It does not prove fingertip contact or that nothing goes inside: read the
`overlap:` line and look at the picture.

**A cut scene in beats:** [docs/cutscene-to-aether.md](docs/cutscene-to-aether.md) (one grip held over three shots).

## 11. Releasing models (cookbook)

Models, skins and props never go into git: they ship as assets of a GitHub release (`characters-cc0`, `props-cc0`,
`animals-cc0`), each with its `LICENSE.txt`.
1. **Build the files** and write the licence: every file, what it is made from, and each source's own licence. Only
   what every source allows goes under CC0; a part under another licence is left out with one line on why, never
   relabelled. Keep the release's licence text in git as `docs/releases/<release>-LICENSE.txt`, and list the files in
   `tools/fetch-characters.mjs` (`optional: true` until the release holds them).
2. **Make a draft release** with the files (`gh release create <tag> --draft ...`). New files go in a new release beside
   the published one (`characters-cc0-2` beside `characters-cc0`), with a `release:` on their fetch entries; never
   upload to a published release without the operator's yes, because uploads there are public at once.
3. **The operator publishes**: he reviews the draft and the pull request and presses Publish and Merge on GitHub.
