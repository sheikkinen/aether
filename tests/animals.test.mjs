// Animals posed by their own clips (brief 948, addendum 9). A tiny animal is written here as glTF, laid out like the
// Quaternius models (armature and mesh nodes scaled by 100), so no download is needed.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readGltf} from '../dist/import/gltf.js';
import {animalBounds, animalClips, animalReady, checkAnimal, createAnimal, placeAnimal, restClip, setAnimalFile, ANIMALS} from '../dist/animals.js';
import {animalWords, firstStepPrompt, newScene, readScene, sceneBounds} from '../dist/scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();

/** A quad 1 unit tall (file units, after the x100 node scale) hung from Body at the top and Leg below it. Clips:
 * Idle (still), Kick (Leg turns 90 degrees about x over 1 s), and Blender's doubled "Armature|Kick". */
function tinyAnimal() {
  const chunks = [], views = [], accessors = [];
  const add = (array, type, componentType, extra = {}) => {
    const bytes = new Uint8Array(array.buffer.slice(0)), offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length});
    accessors.push({bufferView: views.length - 1, componentType, count: array.length / {SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16}[type], type, ...extra});
    return accessors.length - 1;
  };
  const S = 100, bodyAt = 0.01;   // Body sits 0.01 above the armature origin: 1 unit after the scale
  const position = add(new Float32Array([-0.001, 0, 0, 0.001, 0, 0, -0.001, bodyAt, 0, 0.001, bodyAt, 0]), 'VEC3', 5126);
  const joints = add(new Uint16Array([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'VEC4', 5123);
  const weights = add(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4', 5126);
  const indices = add(new Uint16Array([0, 1, 2, 2, 1, 3]), 'SCALAR', 5123);
  // inverse bind matrix = inverse(joint in the world at bind) x the mesh node's world (the Blender exporter's way)
  const mesh = new T.Matrix4().makeScale(S, S, S), joint = new T.Matrix4().makeScale(S, S, S).multiply(new T.Matrix4().makeTranslation(0, bodyAt, 0));
  const inverse = joint.clone().invert().multiply(mesh);
  const binds = add(new Float32Array([...inverse.elements, ...inverse.elements]), 'MAT4', 5126);
  const times = add(new Float32Array([0, 1]), 'SCALAR', 5126, {min: [0], max: [1]});
  const still = add(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]), 'VEC4', 5126);
  const kick = add(new Float32Array([0, 0, 0, 1, Math.SQRT1_2, 0, 0, Math.SQRT1_2]), 'VEC4', 5126);
  const clip = (name, output) => ({name, samplers: [{input: times, output, interpolation: 'LINEAR'}], channels: [{sampler: 0, target: {node: 3, path: 'rotation'}}]});
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}],
    nodes: [{name: 'RootNode', children: [1, 4]}, {name: 'Armature', scale: [S, S, S], children: [2]},
      {name: 'Body', translation: [0, bodyAt, 0], children: [3]}, {name: 'Leg'}, {name: 'Tiny', mesh: 0, skin: 0, scale: [S, S, S]}],
    meshes: [{primitives: [{attributes: {POSITION: position, JOINTS_0: joints, WEIGHTS_0: weights}, indices, material: 0}]}],
    materials: [{pbrMetallicRoughness: {baseColorFactor: [0.5, 0.3, 0.1, 1]}}],
    skins: [{joints: [2, 3], inverseBindMatrices: binds}],
    animations: [clip('Idle', still), clip('Kick', kick), clip('Armature|Kick', kick)],
    accessors, bufferViews: views};
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) { bin.set(c, at); at += c.length; }
  return packGltf({json, bin}, true);
}

await setAnimalFile('fox', await readGltf(tinyAnimal()));
const height = ANIMALS.fox.height, near = (a, b, within = 1e-4) => Math.abs(a - b) <= within;

// clips: Blender's doubled copies are left out; the rest clip is the idle
assert.ok(animalReady('fox'));
assert.deepEqual(animalClips('fox').map(clip => clip.name), ['Idle', 'Kick']);
assert.equal(animalClips('fox')[1].duration, 1);
assert.equal(restClip('fox'), 'Idle');

// at rest the animal stands on the floor at its natural height, and the skin follows the bones, not the mesh node twice
const fox = createAnimal('fox');
const rest = animalBounds(fox);
assert.ok(near(rest.min.y, 0) && near(rest.max.y, height), `rest box ${rest.min.y}..${rest.max.y}`);
const body = fox.nodes[2].getWorldPosition(new T.Vector3());
assert.ok(near(body.y, height), `the skin's top meets the Body bone (${body.y} vs ${height})`);

// a clip at a moment: at 1 s the leg has swung up level with the body, behind it
placeAnimal(fox, {clip: 'Kick', time: 1, position: [0, 0, 0], turn: 0, size: 1});
const kicked = animalBounds(fox);
assert.ok(near(kicked.min.y, height) && near(kicked.min.z, -height), `kicked box y ${kicked.min.y}, z ${kicked.min.z}`);
placeAnimal(fox, {clip: 'Kick', time: 0.5, position: [0, 0, 0], turn: 0, size: 1});
assert.ok(animalBounds(fox).min.y > 0.1 * height && animalBounds(fox).min.y < 0.9 * height, 'half way at 0.5 s');

// place, turn and size
placeAnimal(fox, {clip: 'Kick', time: 1, position: [1, 0.5, 2], turn: 90, size: 2});
const moved = animalBounds(fox);
assert.ok(near(moved.min.y, 0.5 + 2 * height) && near(moved.min.x, 1 - 2 * height) && near(moved.max.x, 1), `placed box x ${moved.min.x}..${moved.max.x}`);
console.log('An animal stands at its height, follows its bones and poses by clip and moment PASS');

// scene files: animals validate, a clip the model lacks is named, the prompt names the animal and what it does
const scene = {...newScene('standing', 'conan'), animals: [{model: 'fox', clip: 'Kick', time: 0.4, position: [1, 0, 0], turn: 90, size: 1}]};
const read = readScene(structuredClone(scene), () => true);
assert.deepEqual(read.animals, scene.animals);
assert.throws(() => readScene({...structuredClone(scene), animals: [{...scene.animals[0], model: 'unicorn'}]}, () => true), /model must be one of/);
assert.throws(() => readScene({...structuredClone(scene), animals: [{...scene.animals[0], size: 9}]}, () => true), /size/);
assert.equal(readScene({...structuredClone(scene), animals: []}, () => true).animals, undefined);
assert.throws(() => checkAnimal({...scene.animals[0], clip: 'Fly'}), /has no clip Fly: Idle, Kick/);
assert.throws(() => checkAnimal({...scene.animals[0], model: 'wolf'}), /model models\/animals\/wolf.glb is missing/);
assert.equal(animalWords({animals: [{model: 'fox', clip: 'Gallop'}, {model: 'fox', clip: 'Idle_2'}]}), 'A fox galloping. A fox standing.');
assert.ok(firstStepPrompt(scene, 'In a forest.', {character: false, pose: false}).endsWith('In a forest. A fox kicking.'));
assert.ok(sceneBounds([], [fox]).max.x === moved.max.x, 'the scene box holds the animals');
console.log('Scene files carry animals, checked, and prompts name them PASS');

// one scene builder for every headless tool: a built scene holds its animals, so the shadow pass casts them too
const {buildScene, sceneCamera} = await import('../dist/build-scene.js');
const {shadowMask} = await import('../tools/shadow-pass.mjs');
const withFox = {...newScene('standing', 'angel'), animals: [{model: 'fox', clip: 'Kick', time: 0, position: [1.5, 0, 0], turn: 0, size: 1}]};
const built = await buildScene(withFox);
assert.equal(built.animals.length, 1);
assert.ok(built.scene.children.includes(built.animals[0].actor), 'the animal is in the scene');
assert.ok(built.bounds.max.x >= animalBounds(built.animals[0]).max.x, 'the box holds the animal');
const above = sceneCamera({position: [1.5, 6, 0.01], target: [1.5, 0, 0], fov: 30, orthoScale: 2, projection: 'perspective'}, 64, 64);
// the test animal is an upright sheet, so its light comes at a slant to cast an area
const shadow = shadowMask(built.animals.map(animal => animal.actor), above, new T.Vector3(0, -1, 1).normalize(), 64, 64);
assert.ok(shadow.some(Boolean), 'the animal casts a shadow on the floor');
console.log('One scene builder gives every tool the animals, shadows included PASS');
