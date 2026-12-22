// Animals in a scene (brief 948, addendum 9): rigged glTF models posed by their own clips, not by Aether's joints. A
// scene lists them under `animals:`, each with its model, a clip and a moment in it, a place, a turn about the
// vertical and a size. They show in the RGB and depth passes; the pose pass (a human skeleton) leaves them out.
// The models are Quaternius's Ultimate Animated Animal Pack (CC0), fetched into dist/models/animals/ by
// tools/fetch-animals.mjs; they are not part of the repository. An animal whose file is missing cannot be chosen.
import * as T from './vendor/three.module.js';
import {readAccessor, readGltf} from './import/gltf.js';

export const MAX_ANIMALS = 4;

/** Each animal: id, menu name, file beside index.html, height in metres standing at rest (its first idle clip),
 * and the words a drawing prompt uses for it. */
export const ANIMAL_LIST = [
  ['horse', 'Horse', 2.0, 'a brown horse'], ['horse-white', 'White horse', 2.0, 'a white horse'],
  ['donkey', 'Donkey', 1.5, 'a donkey'], ['cow', 'Cow', 1.6, 'a cow'], ['bull', 'Bull', 1.7, 'a bull'],
  ['alpaca', 'Alpaca', 1.8, 'an alpaca'], ['deer', 'Deer', 1.4, 'a deer'], ['stag', 'Stag', 2.0, 'a stag with antlers'],
  ['wolf', 'Wolf', 0.95, 'a wolf'], ['fox', 'Fox', 0.55, 'a fox'], ['husky', 'Husky', 0.75, 'a husky dog'],
  ['shiba-inu', 'Shiba Inu', 0.55, 'a small Shiba Inu dog'],
].map(([id, name, height, prompt]) => Object.freeze({id, name, file: `models/animals/${id}.glb`, height, prompt}));
export const ANIMALS = Object.freeze(Object.fromEntries(ANIMAL_LIST.map(animal => [animal.id, animal])));

const FILES = {};   // each loaded animal's read glTF file, by id

/** Load every animal file by read(path, 'binary'), which gives an ArrayBuffer or null when the file is missing. */
export async function loadAnimals(read) {
  for (const {id, file} of ANIMAL_LIST) {
    if (FILES[id]) continue;
    const bytes = await read(file, 'binary');
    if (bytes) FILES[id] = await readGltf(new Uint8Array(bytes));
  }
}

/** Give an animal its read glTF file directly (tests, or a file loaded by other means). */
export function setAnimalFile(id, file) {
  FILES[id] = file;
}

/** Whether an animal's file is loaded. */
export const animalReady = id => Boolean(FILES[id]);

/** An animal's clips, each {name, duration} in seconds; Blender's doubled "Armature|Clip" copies are left out. */
export function animalClips(id) {
  const {json} = FILES[id], all = json.animations || [];
  const plain = all.filter(clip => !clip.name?.includes('|'));
  return (plain.length ? plain : all).map(clip => ({name: clip.name, duration: Math.max(0, ...clip.samplers.map(s => json.accessors[s.input].max?.[0] ?? 0))}));
}

/** The clip an animal stands in at rest: its first idle, else its first. */
export const restClip = id => (animalClips(id).find(clip => /^idle$/i.test(clip.name)) ?? animalClips(id).find(clip => /idle/i.test(clip.name)) ?? animalClips(id)[0])?.name;

/** A material for a glTF material: its base colour, lit like the mannequin. */
function material(gltfMaterial) {
  const [r, g, b] = gltfMaterial?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
  return new T.MeshStandardMaterial({color: new T.Color().setRGB(r, g, b), roughness: 0.85, metalness: 0});
}

/** A primitive's geometry: points, normals, bone indices and weights, and triangles. */
function geometry(file, primitive) {
  const shape = new T.BufferGeometry(), flat = index => readAccessor(file, index).flat();
  const {POSITION, NORMAL, JOINTS_0, WEIGHTS_0} = primitive.attributes;
  shape.setAttribute('position', new T.Float32BufferAttribute(flat(POSITION), 3));
  if (NORMAL !== undefined) shape.setAttribute('normal', new T.Float32BufferAttribute(flat(NORMAL), 3));
  if (JOINTS_0 !== undefined) shape.setAttribute('skinIndex', new T.Uint16BufferAttribute(flat(JOINTS_0), 4));
  if (WEIGHTS_0 !== undefined) shape.setAttribute('skinWeight', new T.Float32BufferAttribute(flat(WEIGHTS_0), 4));
  if (primitive.indices !== undefined) shape.setIndex(flat(primitive.indices));
  if (NORMAL === undefined) shape.computeVertexNormals();
  return shape;
}

/** The file's node tree as three.js objects (bones where a skin uses them), each at its own place, turn and size. */
function buildNodes(json) {
  const boneAt = new Set((json.skins || []).flatMap(skin => skin.joints));
  const nodes = json.nodes.map((node, k) => {
    const object = boneAt.has(k) ? new T.Bone() : new T.Object3D();
    object.name = node.name ?? '';
    if (node.matrix) new T.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    return object;
  });
  json.nodes.forEach((node, k) => (node.children || []).forEach(child => nodes[k].add(nodes[child])));
  return nodes;
}

/** Hang each mesh on its node: skinned to its skin's bones, or rigid (antlers on a head bone). */
function buildMeshes(file, nodes) {
  const {json} = file;
  const meshes = [];
  json.nodes.forEach((node, k) => {
    if (node.mesh === undefined) return;
    const skin = node.skin !== undefined ? json.skins[node.skin] : null;
    const skeleton = skin && new T.Skeleton(skin.joints.map(joint => nodes[joint]),
      readAccessor(file, skin.inverseBindMatrices).map(values => new T.Matrix4().fromArray(values)));
    for (const primitive of json.meshes[node.mesh].primitives) {
      const shape = geometry(file, primitive), paint = material(json.materials?.[primitive.material]);
      const mesh = skeleton && primitive.attributes.JOINTS_0 !== undefined ? new T.SkinnedMesh(shape, paint) : new T.Mesh(shape, paint);
      nodes[k].add(mesh);
      // glTF skins ignore the mesh node's own transform (the joints and inverse bind matrices place every point): an
      // identity bind matrix with three's attached mode gives exactly that, wherever the mesh hangs
      if (mesh.isSkinnedMesh) mesh.bind(skeleton, new T.Matrix4());
      meshes.push(mesh);
    }
  });
  return meshes;
}

/** An animal built from its loaded file, standing at rest at the origin at its natural height. */
export function createAnimal(id) {
  const file = FILES[id];
  if (!file) throw Error(`${ANIMALS[id]?.name ?? id}'s model ${ANIMALS[id]?.file ?? ''} is missing: run node tools/fetch-animals.mjs`);
  const actor = new T.Group(), body = new T.Group(), nodes = buildNodes(file.json);
  actor.add(body);
  for (const k of file.json.scenes?.[file.json.scene ?? 0]?.nodes ?? [0]) body.add(nodes[k]);
  const rest = nodes.map(node => ({position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone()}));
  const animal = {id, actor, body, nodes, rest, meshes: buildMeshes(file, nodes), clips: {}};
  // the natural size: the rest clip's height made the animal's height in metres
  poseClip(animal, restClip(id), 0);
  body.scale.setScalar(ANIMALS[id].height / Math.max(1e-6, animalBounds(animal).getSize(new T.Vector3()).y));
  return animal;
}

/** One clip's channels, read once: node, path, key times and values. */
function clipChannels(animal, name) {
  if (animal.clips[name]) return animal.clips[name];
  const file = FILES[animal.id], clip = file.json.animations.find(each => each.name === name);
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
  if (!animalReady(entry.model)) throw Error(`${animal.name}'s model ${animal.file} is missing: run node tools/fetch-animals.mjs`);
  const clips = animalClips(entry.model).map(clip => clip.name);
  if (!clips.includes(entry.clip)) throw Error(`${animal.name} has no clip ${entry.clip}: ${clips.join(', ')}`);
}

/** Pose and place an animal from its scene entry ({model, clip, time, position, turn, size}). */
export function placeAnimal(animal, entry) {
  poseClip(animal, entry.clip, entry.time);
  animal.actor.position.fromArray(entry.position);
  animal.actor.rotation.set(0, T.MathUtils.degToRad(entry.turn), 0);
  animal.actor.scale.setScalar(entry.size);
  animal.actor.updateMatrixWorld(true);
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
