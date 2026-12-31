// The mermaid (B-39): the Hyborian woman's body (a rigged MakeHuman body, CC0) from the hips up, on a fish tail made from
// her own measurements (mermaid-tail.js). The tail hangs from her leg bones, so her poses, constraints and motions move
// it: legs together hang it straight, bent knees curl it, pointed feet flick the fluke. The body's model is the Hyborian
// woman's (dist/models/hyborian-woman.*); the tail is built here and needs no file.
import {bakedMaterial, makeSkinnedBody} from '../skinned.js';
import {skinsFor} from './hyborian.js';
import {skinOf, withoutLegs} from './lower-body.js';
import {tailArrays, tailTop} from './mermaid-tail.js';

const HIDDEN = 0.025;              // metres below the tail's top ring where the body's own skin is cut away
export const TAIL_COLOUR = 0x2f7d74;   // sea green scales: the tail keeps its own colour under every look

/** The tail as a skinned mesh bound to the body's skeleton, beside the body's skin. */
export function addTail(THREE, rig, model) {
  const skin = skinOf(rig), bones = skin.skeleton.bones;
  const boneIndex = name => {
    const at = bones.findIndex(bone => bone.name === name);
    if (at < 0) throw Error(`the mermaid's body has no ${name} bone`);
    return at;
  };
  const arrays = tailArrays(model, boneIndex), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(arrays.position, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(arrays.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(arrays.skinWeight, 4));
  geometry.setIndex(new THREE.BufferAttribute(arrays.index, 1));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({color: TAIL_COLOUR, roughness: 0.55, metalness: 0.1});
  material.userData.ownColour = true;
  const tail = new THREE.SkinnedMesh(geometry, material);
  tail.name = 'Tail'; tail.frustumCulled = false; tail.userData.tail = true;
  skin.parent.add(tail);
  tail.bind(skin.skeleton, skin.bindMatrix);
  rig.tail = tail;
  return tail;
}

/** The mermaid's body on a rig: the woman without legs, her baked skin when chosen, and the tail. */
function makeMermaidBody(THREE, rig, model) {
  if (model.skin) rig.bakedMaterial = bakedMaterial(THREE, model.skin);
  const refresh = makeSkinnedBody(THREE, rig, withoutLegs(model, tailTop(model) - HIDDEN), new THREE.MeshStandardMaterial({color: 0xc4a084, roughness: 0.8}));
  addTail(THREE, rig, model);
  return refresh;
}

/** The mermaid: the Hyborian woman's upper body on a sea-green fish tail. */
export const CHARACTER = {
  id: 'mermaid',
  name: 'Mermaid',
  description: 'Skinned human body from the hips up on a fish tail that bends with the legs\' pose',
  scale: 0.98,                       // the Hyborian woman's
  reference: null,
  model: 'models/hyborian-woman',
  skins: skinsFor('hyborian-woman'),
  prompt: 'A mermaid: a young woman with long dark hair, a sea-green scaled fish tail from the hips down.',
  build: makeMermaidBody,
};
