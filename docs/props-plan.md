# Plan: props, fixed meshes placed in a scene

Operator, 2026-12-22, on the proposal below: "proceed as proposed".

## Goal

A scene can hold set pieces that do not move: a mesh from a CC0 file, placed, turned and sized, wearing its own
colour picture. The first is the Smithsonian scan of a fallen Triceratops skeleton (CC0 1.0); ruins or weapons can
follow by the same path with nothing faked. Until now the triceratops could be shown only by pretending it was an
animal with a one-frame move, in a local copy.

Done when: the triceratops can be placed in a scene on the public page, with its fossil colours, without pretending to
be an animal.

## How

- **Props list.** A new module `dist/scene-props.js` lists the props (id, menu name, file `models/props/<id>.glb`,
  the words a drawing prompt uses). A prop is a glTF/GLB with meshes and no rig; its file units are metres, so size 1
  is the thing at its own size. It stands centred on the floor at the origin: its lowest point at y = 0.
- **Its colours.** A prop reads its base-colour texture (a JPEG or PNG stored in the GLB) and its texture
  coordinates. In the browser the picture is decoded once at load; a script without picture decoding (node) builds it in
  its base colour only.
- **Shared glTF building.** Turning a glTF's nodes and meshes into three.js objects moves out of `animals.js` into
  `dist/import/gltf-three.js`, used by animals and props alike.
- **Scene file.** A scene gets a top-level `props:` list, each `{model, position, turn, size}` (position as a
  figure's, turn in degrees about the vertical, size 0.25–4), at most 8. A figure's own `props:` (things it carries,
  `dist/props.js`) is a different list and is unchanged. Export writes it, Import reads and checks it; a scene naming a
  prop whose file is missing is refused with its name.
- **Passes.** Props show in RGB and depth and in the scene's box (framing, depth range); the pose pass leaves them out,
  as it does animals. The headless scene builder (`build-scene.js`) builds them too, so render and shadow tools see them.
- **Editor.** The "In the scene" add menu gets a Props group (a missing file shown and not choosable); the scene list
  shows each prop; choosing one shows its place block (X, Y, Z, turn, size) and no move block; Remove takes it out.
- **The file.** Not in git. A release `props-cc0` on sheikkinen/aether holds `triceratops.glb` and `LICENSE.txt`
  ("Smithsonian Institution, National Museum of Natural History; Smithsonian Open Access, CC0 1.0"; item page: to be
  added). The Pages workflow downloads it into `dist/models/props/` and checks the files arrived, as it does the
  animals. The release copy is lighter than the scan: about 25–30k triangles, the 2048 px texture kept, no Draco (the
  studio has no Draco decoder). The full scan stays in game-engine as the source.

## Not in scope

Moving props, props carried by a figure (that is `dist/props.js`), Draco or KTX2 files, other material maps (normal,
roughness), the scan's item page address (the site holds automated browsers at a human check; "to be added").

## Checks

- Unit tests: the props list and its scene entries are read and checked (bad model, size, position refused; Export then
  Import keeps them); a tiny textured prop written in the test builds, stands on the floor centred at its size, carries
  its texture coordinates, and is placed by its entry; the scene builder and the scene box hold it; animals still pass.
- Code limits: no file over 500 lines, no function worse than radon C, names that say what they are for, a one-line
  doc comment on each public function.
- A separate reviewer reads the branch before merge.
- A separate checker looks at the studio at play size: the triceratops placed beside a figure, textured, in RGB and
  depth, absent from pose.
- A copy of the page with no private files (`tmp/aether-943/pages-check/dist`) loads the prop.
- After the push: the Pages run passes and https://sheikkinen.github.io/aether/ can place the triceratops.
