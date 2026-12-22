// Constraints on animals and props (B-18): an animal's foot brought to a point and its head aimed by its own joints,
// and a prop's named points. The skeleton is built in three.js, laid out like the Quaternius animals (facing +Z, left
// on +X): a body, a neck and head, and a front leg whose hoof hangs from the armature.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {poseAnimalJoints} from '../dist/animal-rig.js';
import {animalLookError, legOf, lookAnimal, reachAnimal} from '../dist/constraints/animal-ik.js';
import {animalJointNode, pointIn} from '../dist/constraints/points.js';
import {placeSceneProp, SCENE_PROPS} from '../dist/scene-props.js';
import {limitsOf} from '../dist/joint-limits.js';

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** A small Quaternius-like skeleton: {actor, body, nodes, rest, rig}, standing at x, turned by `turn` degrees. */
function tinyAnimal(turn = 0, x = 0) {
  const actor = new T.Group(), body = new T.Group(), armature = new T.Object3D(), nodes = [];
  actor.add(body);
  body.add(armature);
  const bone = (name, parent, at) => {
    const node = Object.assign(new T.Object3D(), {name});
    node.position.fromArray(at);
    parent.add(node);
    nodes.push(node);
    return node;
  };
  const torso2 = bone('Torso2', bone('Torso', bone('Body', armature, [0, 1, 0]), [0, 0, -0.2]), [0, 0, 0.3]);
  bone('Head', bone('Neck3', bone('Neck2', bone('Neck1', torso2, [0, 0, 0.4]), [0, 0.2, 0.1]), [0, 0.2, 0.1]), [0, 0.2, 0.1]);
  const upper = bone('FrontUpperLeg.L', bone('FrontShoulder.L', torso2, [0.1, 0, 0.3]), [0.05, 0, 0]);
  bone('FrontLowerLeg.L', upper, [0, -0.5, 0]);
  bone('IKFrontLeg.L', armature, [0.15, 0.1, 0.4]);   // the hoof, 0.4 below the knee
  actor.position.x = x;
  actor.rotation.y = T.MathUtils.degToRad(turn);
  actor.updateMatrixWorld(true);
  const rest = nodes.map(node => ({position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone()}));
  return {actor, body, nodes, rest, rig: 'quaternius'};
}

/** Re-pose an animal from rest with its entry's joints, as placeAnimal does after its clip. */
const refreshOf = (animal, entry) => () => {
  animal.nodes.forEach((node, k) => { node.position.copy(animal.rest[k].position); node.quaternion.copy(animal.rest[k].quaternion); });
  animal.actor.updateMatrixWorld(true);
  poseAnimalJoints(animal, entry.joints);
};

await test('An animal foot reaches a point by its own leg joints, about X only', () => {
  const animal = tinyAnimal(30, 0.5), entry = {joints: {}}, refresh = refreshOf(animal, entry);
  assert.deepEqual(legOf(animal, 'frontFootL'), ['frontShoulderL', 'frontKneeL']);
  const hoof = animalJointNode(animal, 'frontFootL').getWorldPosition(V());
  const target = hoof.clone().add(V(0, 0.25, 0.2).applyAxisAngle(V(0, 1, 0), animal.actor.rotation.y));   // up and forward: a raised hoof
  reachAnimal(animal, entry, 'frontFootL', target, refresh);
  assert.ok(animalJointNode(animal, 'frontFootL').getWorldPosition(V()).distanceTo(target) < 0.01);
  assert.deepEqual(Object.keys(entry.joints).sort(), ['frontKneeL', 'frontShoulderL']);
  for (const angles of Object.values(entry.joints)) assert.ok(angles[1] === 0 && angles[2] === 0, 'a swing about X');
});

await test('An animal looks at a point with its neck and head, within the limits', () => {
  const animal = tinyAnimal(-40), entry = {joints: {}}, refresh = refreshOf(animal, entry);
  const head = animalJointNode(animal, 'head').getWorldPosition(V());
  const target = head.clone().add(V(1, -0.6, 1.5));
  lookAnimal(animal, entry, target, refresh);
  assert.ok(animalLookError(animal, target) < 5 * Math.PI / 180);
  assert.deepEqual(Object.keys(entry.joints).sort(), ['head', 'neck']);
  const far = head.clone().add(V(0, 0, -3).applyAxisAngle(V(0, 1, 0), animal.actor.rotation.y));   // straight behind
  lookAnimal(animal, entry, far, refresh);
  for (const joint of ['neck', 'head']) entry.joints[joint].forEach((angle, i) => assert.ok(Math.abs(angle) <= limitsOf('quaternius')[joint][i][1], 'clamped'));
  assert.ok(animalLookError(animal, far) > 0.5, 'behind it cannot be met, and says so');
});

await test("A prop's named points turn and grow with it; every prop offers its centre and top", () => {
  const prop = {id: 'triceratops', actor: new T.Group()};
  placeSceneProp(prop, {position: [1, 0, -2], turn: 90, size: 0.5});
  const world = {props: [prop]}, skull = pointIn(world, {kind: 'prop', index: 0, point: 'skull'});
  const [x, y, z] = SCENE_PROPS.triceratops.points.skull;
  assert.ok(skull.distanceTo(V(1 + z * 0.5, y * 0.5, -2 - x * 0.5)) < 1e-9);
  const above = pointIn(world, {kind: 'prop', index: 0, point: 'skull'}, [0, 0.05, 0.1]);
  assert.ok(above.distanceTo(skull.clone().add(V(0.1, 0.05, 0))) < 1e-9, 'an offset is in the prop\'s own frame');
  for (const name of ['skull', 'hornTip', 'ribcage', 'pelvis']) assert.ok(SCENE_PROPS.triceratops.points[name]);
});
