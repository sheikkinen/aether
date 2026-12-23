# From a cut-scene plan to Aether beats (B-23)

A game-engine book plans each cut scene in `content/<book>/chapters/<chapter>/cutscenes/<id>.yaml`: a cast, a place
and 3 to 5 frames, each with a shot in free words, where each person stands, what the hands do and whether the
narration plays. Aether stages the same frames as one scene with `beats:` (AETHER_USAGE.md § 3, Beats), and
`node render.mjs scene.yaml out --beats --strict` draws one picture per frame with the bodies where the plan says.

## The rule of thumb

| Plan | Aether |
|---|---|
| `plan.cast` (ids) | `figures`, one per person: a known character (`conan`, `human`) or `mannequin`, a short `name` |
| `plan.place` | nothing: Aether stages bodies, not places (a prop when one matters, `sit_on` for a seat) |
| frame `id` | beat `name` |
| frame `shot` (free words) | beat `shot` in Aether's words: `medium` with two people → `medium two-shot`; three people → `two-shot, on <left one> and <right one>` (all three show); `knees up` or an embrace → `cowboy two-shot, on a and b`; `close on X` → `close-up on x` or `medium close-up on x` |
| who is `at the left` / `at the right` | `left_of: [a, b]`, and a two-shot `on a and b` in the same order |
| `taller`, `his head above hers` | `height:` on each figure (1.4 to 2.1 m) |
| frame `positions` and `hands` that hold in every frame | the scene's `constraints` |
| what one frame changes | that beat's `constraints` (a look, a reach that moves) |
| frame `narration` present or not | beat `narration: true` or left out |
| frame `beat`, `changed`, `prompt` | read them to choose the constraints; they are not written |

## Worked example: the-broken-arm

The plan (A Witch Shall Be Born, chapter 4, `ch04-wolves-of-the-desert/cutscenes/the-broken-arm.yaml`) has two
people and three frames:

1. **the-grab**, "medium, side view across a low ebony table": Olgerd at the left, his left hand on the hilt at his
   sash; Conan at the right, his right hand locked on Olgerd's left forearm. Narration plays.
2. **the-snap**, "close on Olgerd's face and the seized forearm": Olgerd from the chest up, Conan's fist on his arm.
3. **the-hold**, "close on Conan's face and his gripping arm": Conan from the chest up, looking down at the man he
   holds, the grip unchanged. Narration plays.

The grip and the hand at the hilt hold in all three frames, so they are the scene's constraints; only Conan's look is
new in the third. Olgerd has no Aether body, so he is the mannequin.

```yaml
figures:
  - {name: Olgerd, character: mannequin}
  - {name: Conan, character: conan}
constraints:
  - {on_ground: olgerd}
  - {on_ground: conan}
  - {distance: [olgerd, conan], metres: 0.6}
  - {face: olgerd, toward: conan}
  - {face: conan, toward: olgerd}
  - {left_of: [olgerd, conan]}
  - {reach: olgerd.leftHand, target: olgerd.belly, offset: [0.1, -0.05, 0.1]}   # his hand at the hilt
  - {reach: conan.rightHand, target: olgerd.leftWrist}                          # Conan's grip
beats:
  - {name: the-grab, shot: "medium two-shot, profile-left, on olgerd and conan", narration: true}
  - {name: the-snap, shot: close-up on olgerd}
  - name: the-hold
    shot: medium close-up, three-quarter left, on conan
    narration: true
    constraints:
      - {look_at: conan, target: olgerd.face}
```

`node render.mjs broken-arm-beats.yaml out --beats --strict` meets every constraint in all three beats and writes
`out/the-grab/`, `out/the-snap/`, `out/the-hold/` and `out/beats.json`. The scene and its renders are kept in
game-engine `docs/research/aether-b23/`.

## What the beats do not carry

The table is left out (no prop of that kind yet), and so are faces, sweat and clothes: Aether gives the bodies, the
hands and the camera; the picture model draws the rest from the plan's `beat` and `prompt` words over Aether's
passes.
