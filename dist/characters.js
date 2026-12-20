import * as T from './vendor/three.module.js';
import {createRig} from './rig.js';
import {CHARACTER_LIST} from './characters/index.js';

/** Every character by id, from its own file in characters/. */
export const CHARACTERS = Object.freeze(Object.fromEntries(CHARACTER_LIST.map(character => [character.id, Object.freeze(character)])));

export function characterFor(scene) {
  if (!Object.hasOwn(scene, 'character')) return 'angel';
  const {character} = scene;
  if (typeof character !== 'string' || !Object.hasOwn(CHARACTERS, character)) {
    const names = Object.keys(CHARACTERS);
    throw new Error(`Unknown character. Choose ${names.slice(0, -1).join(', ')}, or ${names.at(-1)}.`);
  }
  return character;
}

export function createCharacterRig(character) {
  const rig = createRig();
  rig.character = character;
  const {build, scale} = CHARACTERS[character];
  if (!build) return rig;
  rig.actor.traverse(node => { if (node.isMesh) node.visible = false; });
  rig.markerNodes.wingL.visible = false;
  rig.markerNodes.wingR.visible = false;
  rig.actor.scale.setScalar(scale);
  const refreshBody = build(T, rig);
  const applyAngelPose = rig.apply;
  rig.apply = state => {
    applyAngelPose({...state, halo: false});   // the figure scales about the floor: the scene's root height is the Angel's, so feet that touch the floor on the Angel touch it on every character
    refreshBody?.();
  };
  return rig;
}

export function characterBounds(rig) {
  rig.actor.updateMatrixWorld(true);
  if (rig.character === 'angel') return new T.Box3().setFromObject(rig.actor);
  const bounds = new T.Box3();
  const meshBounds = new T.Box3();
  rig.actor.traverseVisible(node => {
    if (node.isMesh) {
      meshBounds.setFromBufferAttribute(node.geometry.attributes.position);
      bounds.union(meshBounds.applyMatrix4(node.matrixWorld));
    }
  });
  return bounds;
}

export function disposeCharacterRig(rig) {
  const resources = new Set();
  for (const group of [rig.actor, rig.markers]) {
    group.removeFromParent();
    group.traverse(node => {
      if (node.isMesh) {
        resources.add(node.geometry);
        for (const material of [node.material].flat()) resources.add(material);
      }
    });
  }
  for (const resource of resources) resource.dispose();
}
