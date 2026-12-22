// Animals posed joint by joint (B-14, docs/animal-rig-plan.md). The rig needs only an animal's actor, body group and
// named nodes, so the skeleton here is built in three.js, laid out like the Quaternius animals (facing +Z, left on +X):
// a body, a three-bone neck and a head, a two-bone tail, one front leg, and its hoof hung from the armature.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {ANIMAL_JOINTS, animalJointsOf, poseAnimalJoints} from '../dist/animal-rig.js';
import {readScene, newScene} from '../dist/scene.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();

/** A small skeleton named like the Quaternius animals, each bone at [x, y, z] from its parent. */
function tinySkeleton() {
  const actor = new T.Group(), body = new T.Group(), armature = new T.Object3D(), nodes = [];
  actor.add(body);
  body.add(armature);
  armature.name = 'AnimalArmature';
  const bone = (name, parent, at) => {
    const node = new T.Object3D();
    node.name = name;
    node.position.fromArray(at);
    parent.add(node);
    nodes.push(node);
    return node;
  };
  const root = bone('Body', armature, [0, 1, 0]), back = bone('Back', root, [0, 0, -0.5]);
  const torso = bone('Torso', back, [0, 0, 0.3]), torso2 = bone('Torso2', torso, [0, 0, 0.3]);
  const neck1 = bone('Neck1', torso2, [0, 0, 0.4]), neck2 = bone('Neck2', neck1, [0, 0.2, 0.1]);
  const neck3 = bone('Neck3', neck2, [0, 0.2, 0.1]);
  bone('Head', neck3, [0, 0.2, 0.1]);
  bone('Tail2', bone('Tail1', back, [0, 0, -0.1]), [0, 0, -0.2]);
  const upper = bone('FrontUpperLeg.L', bone('FrontShoulder.L', torso2, [0.1, 0, 0.3]), [0.05, 0, 0]);
  bone('FrontLowerLeg.L', upper, [0, -0.5, 0]);
  bone('IKFrontLeg.L', armature, [0.15, 0.1, 0.6]);   // the hoof, where the lower leg ends (0.4 below the knee)
  actor.updateMatrixWorld(true);
  return {actor, body, nodes};
}

const near = (a, b, within = 1e-6) => Math.abs(a - b) <= within;
const at = (animal, name) => animal.nodes.find(node => node.name === name).getWorldPosition(new T.Vector3());
const turnOf = (animal, name) => animal.nodes.find(node => node.name === name).getWorldQuaternion(new T.Quaternion());

// the joint set: ids unique, parents before children; a skeleton offers only the joints whose bones it has
const ids = ANIMAL_JOINTS.map(joint => joint.id);
assert.equal(new Set(ids).size, ids.length);
assert.equal(ids.length, 20);
assert.equal(ANIMAL_JOINTS.find(joint => joint.id === 'earL').label, 'Left ear');
assert.ok(ids.indexOf('neck') < ids.indexOf('head') && ids.indexOf('hipL') < ids.indexOf('kneeL') && ids.indexOf('kneeL') < ids.indexOf('hockL'));
assert.deepEqual(animalJointsOf(tinySkeleton()).map(joint => joint.id), ['spine', 'neck', 'head', 'tail', 'frontShoulderL', 'frontKneeL', 'frontFootL']);
console.log('The joint set is ordered and a model offers only the joints it has PASS');

// no turns: the clip's pose is left exactly as it was
const still = tinySkeleton(), before = still.nodes.map(node => node.quaternion.clone());
poseAnimalJoints(still, undefined);
poseAnimalJoints(still, {neck: [0, 0, 0]});
still.nodes.forEach((node, k) => assert.ok(node.quaternion.equals(before[k]), node.name + ' untouched'));
console.log('An animal without joint turns keeps its clip pose PASS');

// a neck turn of 90 degrees about the animal's side line is shared by its three bones, and the head ends turned by it
const bent = tinySkeleton(), headWas = at(bent, 'Head');
poseAnimalJoints(bent, {neck: [90, 0, 0]});
const third = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 6);
assert.ok(turnOf(bent, 'Neck1').angleTo(third) < 1e-6, 'Neck1 takes a third of the turn');
assert.ok(turnOf(bent, 'Head').angleTo(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2)) < 1e-6, 'the head turns 90 degrees');
assert.ok(at(bent, 'Head').y < headWas.y, `positive X lowers the head (${at(bent, 'Head').y} < ${headWas.y})`);
assert.ok(at(bent, 'Neck1').distanceTo(at(tinySkeleton(), 'Neck1')) < 1e-9, 'the neck root stays where it was');
console.log('A neck turn is shared along its chain and lowers the head PASS');

// the turn is about the animal's axes, whatever way the animal stands in the world
const turned = tinySkeleton();
turned.actor.rotation.y = Math.PI / 2;
turned.actor.position.set(2, 0, 1);
poseAnimalJoints(turned, {head: [0, 45, 0]});
const local = turned.body.getWorldQuaternion(new T.Quaternion()).invert().multiply(turnOf(turned, 'Head'));
assert.ok(local.angleTo(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4)) < 1e-6, 'the head turns about the animal\'s vertical');
console.log('Joint turns are about the animal\'s own axes PASS');

// the tail joint covers every tail bone there is
const tail = tinySkeleton();
poseAnimalJoints(tail, {tail: [0, 60, 0]});
assert.ok(turnOf(tail, 'Tail2').angleTo(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 3)) < 1e-6, 'two tail bones share 60 degrees');
console.log('The tail joint bends every tail bone PASS');

// the hoof is carried with its leg: raising the foreleg (knee bent back) moves the hoof by the same change as the
// lower leg, and the hoof's own turn comes after
const leg = tinySkeleton(), lower = leg.nodes.find(node => node.name === 'FrontLowerLeg.L');
const hoofFromKnee = lower.matrixWorld.clone().invert().multiply(leg.nodes.find(node => node.name === 'IKFrontLeg.L').matrixWorld);
poseAnimalJoints(leg, {frontShoulderL: [-30, 0, 0], frontKneeL: [90, 0, 0], spine: [0, 10, 0]});
const hoofNow = lower.matrixWorld.clone().invert().multiply(leg.nodes.find(node => node.name === 'IKFrontLeg.L').matrixWorld);
hoofNow.elements.forEach((value, k) => assert.ok(near(value, hoofFromKnee.elements[k], 1e-6), 'the hoof keeps its place on the lower leg'));
assert.ok(at(leg, 'IKFrontLeg.L').y > 0.1 + 0.05, `the hoof is lifted (${at(leg, 'IKFrontLeg.L').y})`);
const footTurned = tinySkeleton();
poseAnimalJoints(footTurned, {frontKneeL: [90, 0, 0], frontFootL: [0, 0, 30]});
const kneeOnly = tinySkeleton();
poseAnimalJoints(kneeOnly, {frontKneeL: [90, 0, 0]});
assert.ok(at(footTurned, 'IKFrontLeg.L').distanceTo(at(kneeOnly, 'IKFrontLeg.L')) < 1e-9, 'a foot turns about its own pivot');
assert.ok(turnOf(footTurned, 'IKFrontLeg.L').angleTo(turnOf(kneeOnly, 'IKFrontLeg.L')) > 0.5, 'and does turn');
console.log('Each hoof is carried with its leg and turns on its own PASS');

// scene files: joints are read, refused when wrong, and survive a YAML round trip; an animal without them reads as before
const sceneWith = joints => ({...newScene('standing'), animals: [{model: 'horse', clip: 'Idle', time: 0, position: [1, 0, 0], turn: 90, size: 1, ...joints}]});
const ok = () => true;
assert.equal(readScene(sceneWith({}), ok).animals[0].joints, undefined);
assert.equal(readScene(sceneWith({joints: {}}), ok).animals[0].joints, undefined);
const posed = readScene(sceneWith({joints: {neck: [40, 0, 0], frontKneeL: [-90, 0, 5]}}), ok);
assert.deepEqual(posed.animals[0].joints, {neck: [40, 0, 0], frontKneeL: [-90, 0, 5]});
assert.deepEqual(readScene(load(dump(posed)), ok).animals[0].joints, {neck: [40, 0, 0], frontKneeL: [-90, 0, 5]});
assert.throws(() => readScene(sceneWith({joints: {wing: [0, 0, 0]}}), ok), /Animal 1: unknown joint wing/);
assert.throws(() => readScene(sceneWith({joints: {neck: [0, 200, 0]}}), ok), /Animal 1: invalid rotation for neck/);
assert.throws(() => readScene(sceneWith({joints: [[0, 0, 0]]}), ok), /Animal 1: joints must map/);
console.log('Animal joints are read, checked and kept through Export and Import PASS');
