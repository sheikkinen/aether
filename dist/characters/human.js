// Nefertiti (id `human`, kept so saved scenes load): a rigged MakeHuman body (CC0 base mesh), exported from Blender by tools/export-human.py and posed by
// Aether's joints through dist/skinned.js. The model is not part of the repository: put human.json and human.bin
// in dist/models/; until then the character cannot be chosen.
import {bakedMaterial, makeSkinnedBody} from '../skinned.js';

/** The human body's definition. */
export const CHARACTER = {
  id: 'human',
  name: 'Nefertiti',
  description: 'Skinned human body',
  scale: 1,                          // the body is sized to Aether's legs when it is built (skinned.js)
  reference: null,                   // no likeness picture yet
  model: 'models/human',             // relative to the page: models/human.json and models/human.bin
  skin: 'models/human-skin.png',     // the textured look: drawn views baked into the UV map (texturing/bake-skin.mjs); optional
  prompt: 'A slender young woman.',
  build: makeHumanBody,
};

/** The body on a rig, from its loaded model (characters.js loadModels). */
export function makeHumanBody(THREE, rig, model) {
  if (model.skin) rig.bakedMaterial = bakedMaterial(THREE, model.skin);
  return makeSkinnedBody(THREE, rig, model, new THREE.MeshStandardMaterial({color: 0xc9b3a3, roughness: 0.8}));
}
