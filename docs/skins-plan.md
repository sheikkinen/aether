# Plan: several skins per character (backlog B-17)

Operator, 2026-12-22 (backlog B-17): "multiple textures per character - e.g. conan styled cartoon + nefertiti realism
as selectable options"; and today: "start B17 - delegate".

## Goal

A character can carry more than one baked skin, and each figure in a scene wears the one chosen for it. Conan has two
today, a drawn (cartoon) skin and a realistic one; until now only one could be used, by copying it over the other.

Done when: in the studio you pick Conan, then choose "Drawn" or "Realistic" from a Skin menu. The figure changes at
once, the choice is saved in the scene YAML and comes back on Import, and the render uses it. A character with one
skin works as today.

## How

- **Skins list.** A character file may name `skins: [{id, name, file}, ...]`; the first is the default. A character
  with the old single `skin: <file>` reads as one skin, id `baked`, so Nefertiti and her full figure change nothing.
  Conan gets `drawn` (`models/conan-skin.png`) and `realistic` (`models/conan-skin-realistic.png`).
- **Loading.** `loadModels` reads every listed skin file next to the body; a missing file leaves that skin
  unavailable, not the body. A skin picked from disk after its body ("Character files…") is read on the next load,
  so the public page can take the two skins from the user's disk too.
- **Building.** `createCharacterRig(character, skin)` builds the body wearing the chosen skin (absent: the default).
  The rig remembers its skin; the editor builds a figure's rig again when its skin changes.
- **A missing chosen skin.** The body is built with no baked skin, as today when the skin file is missing: the
  textured look falls back to the drawn views, and the note under the menu says the skin's file is missing.
- **Scene file.** A figure gets an optional `skin: <id>`. Import checks it against the figure's character's skins
  (an unknown id is refused with the list); absent means the default and is kept absent. Export writes it as chosen.
  A scene without it reads as before.
- **Editor.** A Skin menu under Look, shown only for a character with more than one skin; a skin whose file is
  missing shows "(file missing)" and cannot be chosen. Choosing a skin also turns the look to Textured, since a baked
  skin shows only in that look.
- **Render.** The headless scene builder (`build-scene.js`) passes each figure's skin, so `render.mjs` and the other
  node tools draw the chosen skin.

## Not in scope

New skins or re-baking; a second skin for Nefertiti (her id keeps one, and gains a menu the day a second file is
named); skins for the hand-built bodies (Angel, Yasmina, the hero mannequin), which wear drawn views.

## Checks

- Unit tests in `npm test`: the skins list (old `skin` reads as one; first is default; ids unique), the scene's
  figure skin (kept, absent kept absent, unknown refused, Export then Import keeps it, an old scene reads the same),
  a rig built in each of two small skins wears different pictures, a missing skin builds without a baked skin.
- Code limits: no file over 500 lines, no function worse than radon C, names that say what they are for, a one-line
  doc comment on each public function.
- A separate reviewer reads the branch.
- A separate checker at play size: Conan in both skins in RGB, and the choice surviving Export and Import.
- A copy of the page with no private files still loads, the Skin menu falling back cleanly.
- The push to Aether main waits for the operator's words.
