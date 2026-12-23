// Animals in a scene (brief 948, addendum 9): rigged glTF models posed by their own clips, with joint turns on top (B-14). A
// scene lists them under `animals:`, each with its model, a clip and a moment in it, a place, a turn about the
// vertical and a size. They show in the RGB and depth passes; the pose pass (a human skeleton) leaves them out.
// The models are Quaternius's Ultimate Animated Animal Pack (CC0), fetched into dist/models/animals/ by
// tools/fetch-animals.mjs; they are not part of the repository. An animal whose file is missing cannot be chosen.
// The standing Triceratops skeleton (CC0, Smithsonian scan re-posed in game-engine content/models/triceratops-standing)
// has its own rig and bones and no clips: it stands as built, in a clip called Stand, and wears its scan picture.
import * as T from './vendor/three.module.js';
import {readAccessor, readGltf} from './import/gltf.js';
import {addSceneRoots, buildMeshes, buildNodes} from './import/gltf-three.js';
import {poseAnimalJoints} from './animal-rig.js';
import {baseColourImage, decodeInBrowser, pictureTexture} from './scene-props.js';

export const MAX_ANIMALS = 4;

/** Each animal: id, menu name, file beside index.html, height in metres standing at rest (its first idle clip),
 * the words a drawing prompt uses for it, and its rig (the joint set of animal-rig.js). */
export const ANIMAL_LIST = [
  ['horse', 'Horse', 2.0, 'a brown horse'], ['horse-white', 'White horse', 2.0, 'a white horse'],
  ['donkey', 'Donkey', 1.5, 'a donkey'], ['cow', 'Cow', 1.6, 'a cow'], ['bull', 'Bull', 1.7, 'a bull'],
  ['alpaca', 'Alpaca', 1.8, 'an alpaca'], ['deer', 'Deer', 1.4, 'a deer'], ['stag', 'Stag', 2.0, 'a stag with antlers'],
  ['wolf', 'Wolf', 0.95, 'a wolf'], ['fox', 'Fox', 0.55, 'a fox'], ['husky', 'Husky', 0.75, 'a husky dog'],
  ['shiba-inu', 'Shiba Inu', 0.55, 'a small Shiba Inu dog'],
  ['triceratops-standing', 'Triceratops skeleton', 2.65, 'a standing triceratops skeleton', 'triceratops'],
].map(([id, name, height, prompt, rig = 'quaternius']) => Object.freeze({id, name, file: `models/animals/${id}.glb`, height, prompt, rig}));

/** The clip a model without clips stands in: its pose as built. */
export const STAND_CLIP = 'Stand';
export const ANIMALS = Object.freeze(Object.fromEntries(ANIMAL_LIST.map(animal => [animal.id, animal])));

const FILES = {};   // each loaded animal's read glTF file, by id
const PICTURES = {};   // each loaded animal's base-colour picture as a texture, by id (none for the farm animals)

/** Load every animal file by read(path, 'binary'), which gives an ArrayBuffer or null when the file is missing. */
export async function loadAnimals(read) {
  for (const {id, file} of ANIMAL_LIST) {
    if (FILES[id]) continue;
    const bytes = await read(file, 'binary');
    if (bytes) await setAnimalFile(id, await readGltf(new Uint8Array(bytes)));
  }
}

/** Give an animal its read glTF file (tests, or a file loaded by other means); decode(bytes, mimeType) turns its first
 * material's base-colour picture, when it has one, into a picture the animal wears. */
export async function setAnimalFile(id, file, decode = decodeInBrowser) {
  FILES[id] = file;
  const image = baseColourImage(file, file.json.materials?.[0]), picture = image ? await decode(image.bytes, image.mimeType) : null;
  if (picture) PICTURES[id] = pictureTexture(picture);
  else delete PICTURES[id];
}

/** Whether a loaded animal wears its picture (false for the farm animals, and in a node script). */
export const animalTextured = id => Boolean(PICTURES[id]);

/** Whether an animal's file is loaded. */
export const animalReady = id => Boolean(FILES[id]);

/** An animal's clips, each {name, duration} in seconds; Blender's doubled "Armature|Clip" copies are left out. A model
 * without clips has one, Stand, of no length: its pose as built. */
export function animalClips(id) {
  const {json} = FILES[id], all = json.animations || [];
  if (!all.length) return [{name: STAND_CLIP, duration: 0}];
  const plain = all.filter(clip => !clip.name?.includes('|'));
  return (plain.length ? plain : all).map(clip => ({name: clip.name, duration: Math.max(0, ...clip.samplers.map(s => json.accessors[s.input].max?.[0] ?? 0))}));
}

/** The clip an animal stands in at rest: its first idle, else its first. */
export const restClip = id => (animalClips(id).find(clip => /^idle$/i.test(clip.name)) ?? animalClips(id).find(clip => /idle/i.test(clip.name)) ?? animalClips(id)[0])?.name;

/** A material for a glTF material: its base colour, times its picture when the animal wears one, lit like the mannequin. */
function material(gltfMaterial, picture) {
  const pbr = gltfMaterial?.pbrMetallicRoughness ?? {}, [r, g, b] = pbr.baseColorFactor ?? [1, 1, 1, 1];
  const map = pbr.baseColorTexture !== undefined ? picture ?? null : null;
  return new T.MeshStandardMaterial({color: new T.Color().setRGB(r, g, b), map, roughness: 0.85, metalness: 0});
}

/** An animal built from its loaded file, standing at rest at the origin at its natural height. */
export function createAnimal(id) {
  const file = FILES[id];
  if (!file) throw Error(`${ANIMALS[id]?.name ?? id}'s model ${ANIMALS[id]?.file ?? ''} is missing: run node tools/fetch-animals.mjs (the Triceratops skeleton: gh release download animals-cc0 -R sheikkinen/aether -D dist/models/animals)`);
  const actor = new T.Group(), body = new T.Group(), nodes = buildNodes(file.json);
  actor.add(body);
  addSceneRoots(file, nodes, body);
  const rest = nodes.map(node => ({position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone()}));
  const meshes = buildMeshes(file, nodes, at => material(file.json.materials?.[at], PICTURES[id]));
  const animal = {id, rig: ANIMALS[id].rig, actor, body, nodes, rest, meshes, clips: {}};
  // the natural size: the rest clip's height made the animal's height in metres
  poseClip(animal, restClip(id), 0);
  body.scale.setScalar(ANIMALS[id].height / Math.max(1e-6, animalBounds(animal).getSize(new T.Vector3()).y));
  return animal;
}

/** One clip's channels, read once: node, path, key times and values. */
function clipChannels(animal, name) {
  if (animal.clips[name]) return animal.clips[name];
  const file = FILES[animal.id], clip = file.json.animations?.find(each => each.name === name);
  if (!clip && name === STAND_CLIP && !file.json.animations?.length) return animal.clips[name] = [];
  if (!clip) throw Error(`${ANIMALS[animal.id].name} has no clip ${name}: ${animalClips(animal.id).map(each => each.name).join(', ')}`);
  return animal.clips[name] = clip.channels.filter(channel => ['translation', 'rotation', 'scale'].includes(channel.target.path)).map(channel => {
    const sampler = clip.samplers[channel.sampler];
    return {node: channel.target.node, path: channel.target.path, step: sampler.interpolation === 'STEP', cubic: sampler.interpolation === 'CUBICSPLINE',
      times: readAccessor(file, sampler.input).map(([time]) => time), values: readAccessor(file, sampler.output)};
  });
}

/** Set every node from its rest and the clip sampled at time (seconds, held at the clip's ends). */
function poseClip(animal, name, time) {
  animal.nodes.forEach((node, k) => {
    node.position.copy(animal.rest[k].position);
    node.quaternion.copy(animal.rest[k].quaternion);
    node.scale.copy(animal.rest[k].scale);
  });
  for (const {node, path, step, cubic, times, values} of clipChannels(animal, name)) {
    let k = times.findIndex(each => each > time);
    if (k < 0) k = times.length;
    const a = Math.max(k - 1, 0), b = Math.min(k, times.length - 1), at = n => values[cubic ? n * 3 + 1 : n];
    const share = step || a === b ? 0 : (time - times[a]) / (times[b] - times[a]);
    const target = animal.nodes[node];
    if (path === 'rotation') target.quaternion.fromArray(at(a)).slerp(new T.Quaternion().fromArray(at(b)), share);
    else (path === 'translation' ? target.position : target.scale).fromArray(at(a)).lerp(new T.Vector3().fromArray(at(b)), share);
  }
  animal.actor.updateMatrixWorld(true);
}

/** Throw a plain message when a scene's animal cannot be built: its model is missing or has no such clip. */
export function checkAnimal(entry) {
  const animal = ANIMALS[entry.model];
  if (!animalReady(entry.model)) throw Error(`${animal.name}'s model ${animal.file} is missing: run node tools/fetch-animals.mjs (the Triceratops skeleton: gh release download animals-cc0 -R sheikkinen/aether -D dist/models/animals)`);
  const clips = animalClips(entry.model).map(clip => clip.name);
  if (!clips.includes(entry.clip)) throw Error(`${animal.name} has no clip ${entry.clip}: ${clips.join(', ')}`);
}

/** Pose and place an animal from its scene entry ({model, clip, time, position, turn, size, joints?}): its clip at the
 * moment, then its joint turns on top (B-14, animal-rig.js). */
export function placeAnimal(animal, entry) {
  poseClip(animal, entry.clip, entry.time);
  animal.actor.position.fromArray(entry.position);
  animal.actor.rotation.set(0, T.MathUtils.degToRad(entry.turn), 0);
  animal.actor.scale.setScalar(entry.size);
  animal.actor.updateMatrixWorld(true);
  poseAnimalJoints(animal, entry.joints);
}

/** The box around an animal's posed skin, in the world. */
export function animalBounds(animal) {
  animal.actor.updateMatrixWorld(true);
  const box = new T.Box3(), point = new T.Vector3();
  for (const mesh of animal.meshes) {
    const count = mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i++) box.expandByPoint(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld));
  }
  return box;
}

/** Free an animal's geometry and materials. */
export function disposeAnimal(animal) {
  animal.actor.removeFromParent();
  for (const mesh of animal.meshes) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}
