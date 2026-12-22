// The standing Triceratops skeleton as a posable animal: its own joint set over its own 20 bones, a model without clips
// that stands as built (the clip Stand), and the scan picture it wears. Fake models only: the skeleton is built in
// three.js and the clip-less file written here as glTF, so no model file is needed.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {ANIMAL_JOINTS, animalJointsOf, jointIdsOfRig, jointsOfRig, poseAnimalJoints, TRICERATOPS_JOINTS} from '../dist/animal-rig.js';
import {readGltf} from '../dist/import/gltf.js';
import {ANIMALS, animalBounds, animalClips, animalTextured, checkAnimal, createAnimal, placeAnimal, restClip, setAnimalFile, STAND_CLIP} from '../dist/animals.js';
import {newScene, readScene} from '../dist/scene.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();

/** A skeleton named like the rigged Triceratops (facing +Z, left on +X), each bone at [x, y, z] from its parent. */
function trikeSkeleton() {
  const actor = new T.Group(), body = new T.Group(), nodes = [];
  actor.add(body);
  const bone = (name, parent, at) => {
    const node = new T.Object3D();
    node.name = name;
    node.position.fromArray(at);
    parent.add(node);
    nodes.push(node);
    return node;
  };
  const trunk = bone('trunk', body, [0, 2, -1]);
  bone('skull', bone('neck', trunk, [0, -0.5, 1.8]), [0, -0.5, 0.5]);
  let tail = trunk;
  for (const k of [1, 2, 3, 4]) tail = bone('tail' + k, tail, [0, 0, k === 1 ? -0.6 : -0.4]);
  for (const [end, x] of [['L', 0.6], ['R', -0.6]]) {
    bone('foot.' + end, bone('shin.' + end, bone('thigh.' + end, trunk, [x, 0, 0]), [0, -1, 0]), [0, -0.8, 0]);
    const arm = end === 'R' ? bone('arm.R', bone('shoulder.R', trunk, [x, 0, 1.6]), [0, -0.2, 0]) : bone('arm.L', trunk, [x, -0.2, 1.6]);
    bone('hand.' + end, bone('forearm.' + end, arm, [0, -0.7, 0]), [0, -0.7, 0]);
  }
  actor.updateMatrixWorld(true);
  return {actor, body, nodes, rig: 'triceratops'};
}

const at = (animal, name) => animal.nodes.find(node => node.name === name).getWorldPosition(new T.Vector3());
const turnOf = (animal, name) => animal.nodes.find(node => node.name === name).getWorldQuaternion(new T.Quaternion());
const about = (axis, degrees) => new T.Quaternion().setFromAxisAngle(new T.Vector3(...axis), T.MathUtils.degToRad(degrees));

// the joint set: its own, ids unique and shared with the farm animals where the joint is the same, parents first
const ids = TRICERATOPS_JOINTS.map(joint => joint.id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual(ids, ['neck', 'head', 'tail', 'frontShoulderL', 'frontKneeL', 'frontFootL', 'frontShoulderR', 'frontKneeR',
  'frontFootR', 'hipL', 'kneeL', 'hindFootL', 'hipR', 'kneeR', 'hindFootR']);
assert.ok(ids.every(id => ANIMAL_JOINTS.some(joint => joint.id === id)), 'every id is a farm animal joint id too');
assert.equal(TRICERATOPS_JOINTS.find(joint => joint.id === 'frontKneeR').label, 'Front right elbow');
assert.deepEqual(TRICERATOPS_JOINTS.find(joint => joint.id === 'tail').bones, ['tail1', 'tail2', 'tail3', 'tail4']);
assert.equal(jointsOfRig('triceratops'), TRICERATOPS_JOINTS);
assert.equal(jointsOfRig('quaternius'), ANIMAL_JOINTS);
assert.equal(jointsOfRig(undefined), ANIMAL_JOINTS);
assert.ok(!jointIdsOfRig('triceratops').includes('earL') && jointIdsOfRig('quaternius').includes('earL'));
assert.deepEqual(animalJointsOf(trikeSkeleton()).map(joint => joint.id), ids);
assert.equal(ANIMALS['triceratops-standing'].rig, 'triceratops');
assert.equal(ANIMALS.horse.rig, 'quaternius');
console.log('The Triceratops has its own joint set over its own bones PASS');

// no turns leave the skeleton as built
const still = trikeSkeleton(), before = still.nodes.map(node => node.quaternion.clone());
poseAnimalJoints(still, {neck: [0, 0, 0]});
still.nodes.forEach((node, k) => assert.ok(node.quaternion.equals(before[k]), node.name + ' untouched'));

// a neck turn carries the skull; the neck's root stays
const nodded = trikeSkeleton(), skullWas = at(nodded, 'skull');
poseAnimalJoints(nodded, {neck: [-30, 0, 0]});
assert.ok(turnOf(nodded, 'skull').angleTo(about([1, 0, 0], -30)) < 1e-6, 'the skull turns with the neck');
assert.ok(at(nodded, 'skull').y > skullWas.y, `negative X raises the head (${at(nodded, 'skull').y} > ${skullWas.y})`);
assert.ok(at(nodded, 'neck').distanceTo(at(trikeSkeleton(), 'neck')) < 1e-9);
console.log('A neck turn raises the skull with it PASS');

// the tail turn is shared by its four bones
const swished = trikeSkeleton();
poseAnimalJoints(swished, {tail: [0, 40, 0]});
assert.ok(turnOf(swished, 'tail1').angleTo(about([0, 1, 0], 10)) < 1e-6, 'tail1 takes a quarter');
assert.ok(turnOf(swished, 'tail4').angleTo(about([0, 1, 0], 40)) < 1e-6, 'the tail tip turns the whole 40 degrees');
console.log('The tail joint bends all four tail bones PASS');

// each leg's upper, lower and foot joints turn their own bone and what hangs below it, and only on their own side
const stepped = trikeSkeleton(), handL = at(stepped, 'hand.L'), handR = at(stepped, 'hand.R'), footR = at(stepped, 'foot.R');
poseAnimalJoints(stepped, {frontShoulderL: [-40, 0, 0], kneeR: [30, 0, 0], frontFootR: [0, 0, 20]});
assert.ok(at(stepped, 'hand.L').z > handL.z + 0.5, 'the left foreleg swings forward');
assert.ok(at(stepped, 'hand.R').distanceTo(handR) < 1e-9, 'the right hand stays on its forearm when only the foot turns');
assert.ok(turnOf(stepped, 'hand.R').angleTo(about([0, 0, 1], 20)) < 1e-6, 'and does turn');
assert.ok(at(stepped, 'foot.R').distanceTo(footR) > 0.3, 'the right hind foot moves with its knee');
assert.ok(at(stepped, 'foot.L').distanceTo(at(trikeSkeleton(), 'foot.L')) < 1e-9, 'the left hind leg is untouched');
const shoulderR = trikeSkeleton();
poseAnimalJoints(shoulderR, {frontShoulderR: [-40, 0, 0]});
assert.ok(turnOf(shoulderR, 'shoulder.R').equals(new T.Quaternion()), 'the right shoulder blade is not part of the leg joint');
console.log('Each leg joint turns its bone and what hangs below it PASS');

// scene files: its joints are read and kept through Export and Import; a farm animal's ear is refused, as is a
// Triceratops joint on a horse only when the horse lacks it
const sceneWith = (model, joints) => ({...newScene('standing'), animals: [{model, clip: STAND_CLIP, time: 0, position: [1, 0, 0], turn: 0, size: 1, joints}]});
const ok = () => true;
const posed = readScene(sceneWith('triceratops-standing', {neck: [-20, 0, 0], tail: [0, 15, 0], hindFootR: [5, 0, 0]}), ok);
assert.deepEqual(readScene(load(dump(posed)), ok).animals[0].joints, {neck: [-20, 0, 0], tail: [0, 15, 0], hindFootR: [5, 0, 0]});
assert.throws(() => readScene(sceneWith('triceratops-standing', {earL: [0, 0, 0]}), ok), /Animal 1: unknown joint earL; joints are neck, head, tail/);
assert.throws(() => readScene(sceneWith('triceratops-standing', {hockL: [0, 0, 0]}), ok), /unknown joint hockL/);
assert.deepEqual(readScene(sceneWith('horse', {earL: [10, 0, 0]}), ok).animals[0].joints, {earL: [10, 0, 0]});
console.log('Triceratops joints are checked against its own set and kept through Export and Import PASS');

/** A clip-less glTF: one quad 2 units tall under a node named trunk, its material wearing a picture. */
function clipless() {
  const chunks = [], views = [], accessors = [];
  const add = (array, type, componentType) => {
    const bytes = new Uint8Array(array.buffer.slice(0)), offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length});
    if (!type) return views.length - 1;
    accessors.push({bufferView: views.length - 1, componentType, count: array.length / {SCALAR: 1, VEC2: 2, VEC3: 3}[type], type,
      ...(type === 'VEC3' ? {min: [-0.5, 0, 0], max: [0.5, 2, 0]} : {})});
    return accessors.length - 1;
  };
  const position = add(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 2, 0, 0.5, 2, 0]), 'VEC3', 5126);
  const uv = add(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 'VEC2', 5126);
  const indices = add(new Uint16Array([0, 1, 2, 2, 1, 3]), 'SCALAR', 5123);
  const picture = add(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{name: 'trunk', children: [1]}, {name: 'Triceratops', mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: position, TEXCOORD_0: uv}, indices, material: 0}]}],
    materials: [{pbrMetallicRoughness: {baseColorFactor: [1, 1, 1, 1], baseColorTexture: {index: 0}}}],
    textures: [{source: 0}], images: [{bufferView: picture, mimeType: 'image/jpeg'}], accessors, bufferViews: views};
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const c of chunks) { bin.set(c, offset); offset += c.length; }
  return packGltf({json, bin}, true);
}

// a model without clips stands as built in the clip Stand, at its catalogue height, and wears its picture
const decoded = [];
await setAnimalFile('triceratops-standing', await readGltf(clipless()), (bytes, mimeType) => {
  decoded.push([[...bytes], mimeType]);
  return {width: 1, height: 1};
});
assert.deepEqual(decoded, [[[1, 2, 3, 4, 5, 6, 7, 8], 'image/jpeg']], 'the picture is handed to the decoder');
assert.ok(animalTextured('triceratops-standing'));
assert.deepEqual(animalClips('triceratops-standing'), [{name: STAND_CLIP, duration: 0}]);
assert.equal(restClip('triceratops-standing'), STAND_CLIP);
checkAnimal({model: 'triceratops-standing', clip: STAND_CLIP});
assert.throws(() => checkAnimal({model: 'triceratops-standing', clip: 'Walk'}), /has no clip Walk: Stand/);
const trike = createAnimal('triceratops-standing');
assert.ok(trike.meshes[0].material.map, 'the skin wears the picture');
assert.equal(trike.rig, 'triceratops');
placeAnimal(trike, {clip: STAND_CLIP, time: 0, position: [0, 0, 0], turn: 0, size: 1});
const box = animalBounds(trike);
assert.ok(Math.abs(box.min.y) < 1e-6 && Math.abs(box.max.y - ANIMALS['triceratops-standing'].height) < 1e-6, `stands ${box.min.y}..${box.max.y}`);
await setAnimalFile('triceratops-standing', await readGltf(clipless()), () => null);
assert.ok(!animalTextured('triceratops-standing'), 'without a decoder (a node script) it keeps its base colour');
console.log('A clip-less model stands as built and wears its picture PASS');
