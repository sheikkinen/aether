// An animal's legs and head posed to meet constraints (B-18). An animal's joints turn about its own axes on top of its
// clip (dist/animal-rig.js), and its legs swing in the animal's side plane, so a foot is brought to a point by a few
// rounds of cyclic coordinate descent on the leg's joints about X (the hinge each has), and the head is aimed by its
// neck and head joints. Angles are clamped to the rig's limits table (dist/joint-limits.js).
import * as T from '../vendor/three.module.js';
import {clampJoint, limitsOf} from '../joint-limits.js';
import {animalJointNode} from './points.js';
import {jointsOfRig, jointTurn} from '../animal-rig.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Each foot joint's leg, root first: the joints that swing it. */
const LEG_OF = Object.freeze({frontFootL: ['frontShoulderL', 'frontKneeL'], frontFootR: ['frontShoulderR', 'frontKneeR'],
  hindFootL: ['hipL', 'kneeL', 'hockL'], hindFootR: ['hipR', 'kneeR', 'hockR']});

/** The joints of the leg that carries a foot, those this animal's rig has. */
export function legOf(animal, foot) {
  const ids = jointsOfRig(animal.rig).map(joint => joint.id);
  return (LEG_OF[foot] ?? []).filter(id => ids.includes(id));
}

/** The pivot of a joint: the first bone of its chain. */
function pivotOf(animal, joint) {
  const entry = jointsOfRig(animal.rig).find(each => each.id === joint);
  return animal.nodes.find(node => node.name === entry.bones[0]).getWorldPosition(V());
}

/** A world point in the animal's own frame (+Z its front, +X its left, +Y up), about its body's place. */
function inBody(animal, point, origin) {
  return point.clone().sub(origin).applyQuaternion(animal.body.getWorldQuaternion(new T.Quaternion()).invert());
}

/** Add `angles` degrees to an animal's joint, clamped to its rig's limits. */
function addTurn(entry, rig, joint, [dx, dy]) {
  entry.joints ??= {};
  const [x, y, z] = entry.joints[joint] ?? [0, 0, 0];
  entry.joints[joint] = clampJoint(limitsOf(rig), joint, [x + dx, y + dy, z]).angles.map(angle => Math.round(angle * 1000) / 1000);
}

/** Bring an animal's foot (frontFootL ...) to a world point: rounds of descent over its leg's joints about X. */
export function reachAnimal(animal, entry, foot, target, refresh) {
  const leg = legOf(animal, foot), tip = () => animalJointNode(animal, foot).getWorldPosition(V());
  for (let round = 0; round < 16 && tip().distanceTo(target) > 0.002; round++) {
    for (const joint of [...leg].reverse()) {
      const pivot = pivotOf(animal, joint), have = inBody(animal, tip(), pivot), want = inBody(animal, target, pivot);
      const delta = wrap(Math.atan2(have.y, have.z) - Math.atan2(want.y, want.z));   // a turn about +X by a lowers the angle by a
      addTurn(entry, animal.rig, joint, [delta * DEG, 0]);
      refresh();
    }
  }
}

/** The head bone's front in its own frame, read from the model's rest pose (where the head faces the animal's +Z). */
function headFront(animal, head) {
  const saved = animal.nodes.map(node => node.quaternion.clone());
  animal.nodes.forEach((node, k) => node.quaternion.copy(animal.rest[k].quaternion));
  animal.actor.updateMatrixWorld(true);
  const front = V(0, 0, 1).applyQuaternion(animal.body.getWorldQuaternion(new T.Quaternion())).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()).invert());
  animal.nodes.forEach((node, k) => node.quaternion.copy(saved[k]));
  animal.actor.updateMatrixWorld(true);
  return front;
}

/** The head's front and the way to the target, in the animal's own frame: [front, wanted direction]. */
function lookDirections(animal, target) {
  const head = animalJointNode(animal, 'head'), front = animal.headFront ??= headFront(animal, head);
  const body = animal.body.getWorldQuaternion(new T.Quaternion()).invert();
  const have = front.clone().applyQuaternion(head.getWorldQuaternion(new T.Quaternion())).applyQuaternion(body);
  return [have, inBody(animal, target, head.getWorldPosition(V())).normalize()];
}

/** The angle (radians) between where an animal's head faces and the way to a world point. */
export function animalLookError(animal, target) {
  const [have, want] = lookDirections(animal, target);
  return have.angleTo(want);
}

/** Turn an animal's neck (half) and head (the rest) to look at a world point: each joint's turn, in the animal's
 * frame, takes its share of the swing from where the head faces to the target. */
export function lookAnimal(animal, entry, target, refresh) {
  for (let pass = 0; pass < 6; pass++) {
    for (const [joint, share] of [['neck', 0.5], ['head', 1]]) {
      const [have, want] = lookDirections(animal, target);
      if (have.angleTo(want) < 0.002) return;
      entry.joints ??= {};
      const swing = new T.Quaternion().slerp(new T.Quaternion().setFromUnitVectors(have, want), share);
      const turned = swing.multiply(jointTurn(entry.joints[joint] ?? [0, 0, 0]));
      const angles = new T.Euler().setFromQuaternion(turned, 'XYZ').toArray().slice(0, 3).map(angle => angle * DEG);
      entry.joints[joint] = clampJoint(limitsOf(animal.rig), joint, angles).angles.map(angle => Math.round(angle * 1000) / 1000);
      refresh();
    }
  }
}
