// Animals posed joint by joint (B-14, docs/animal-rig-plan.md): a small named joint set over the skeleton every
// Quaternius animal shares. Each joint is a chain of the model's bones and shares its turn evenly along it. Turns are
// about the animal's own axes (X its side-to-side line, Y the vertical, Z its nose-to-tail line), added on top of the
// clip's pose. The hooves and paws hang from IK bones beside the legs, so each foot is carried with its leg.
import * as T from './vendor/three.module.js';

/** One limb or ear of each side, left first: its joints as [id, label, bones, indent], `%` in a label naming the side. */
const sides = joints => ['L', 'R'].flatMap(end => joints.map(([id, label, bones, indent]) => {
  const named = label.replace('%', end === 'L' ? 'left' : 'right');
  return [id + end, named[0].toUpperCase() + named.slice(1), bones.map(bone => bone + '.' + end), indent];
}));

/** Every farm animal joint: id, label, the bone names of its chain (a `Tail*` bone stands for all the tail bones there
 * are), and the joint list's indent. Parents come before children, as the turns are added in this order; the feet
 * are turned last, after they are carried with their legs. */
export const ANIMAL_JOINTS = Object.freeze([
  ['spine', 'Spine', ['Torso', 'Torso2'], 0],
  ['neck', 'Neck', ['Neck1', 'Neck2', 'Neck3'], 1],
  ['head', 'Head', ['Head'], 2],
  ...sides([['ear', '% ear', ['Ear1', 'Ear2', 'Ear3', 'Ear4'], 3]]),
  ['tail', 'Tail', ['Tail*'], 0],
  ...sides([['frontShoulder', 'Front % shoulder', ['FrontUpperLeg'], 1], ['frontKnee', 'Front % knee', ['FrontLowerLeg'], 2],
    ['frontFoot', 'Front % foot', ['IKFrontLeg'], 3]]),
  ...sides([['hip', 'Hind % hip', ['BackLeg'], 0], ['knee', 'Hind % knee', ['BackUpperLeg'], 1],
    ['hock', 'Hind % hock', ['BackLowerLeg'], 2], ['hindFoot', 'Hind % foot', ['IKBackLeg'], 3]]),
].map(([id, label, bones, indent]) => Object.freeze({id, label, bones: Object.freeze(bones), indent})));

export const ANIMAL_JOINT_IDS = Object.freeze(ANIMAL_JOINTS.map(joint => joint.id));

/** The rigged standing Triceratops skeleton (game-engine content/models/triceratops-standing): its own 20 bones, one
 * per long bone, so each joint is one bone (the tail four). The ids are the farm animals' where the joint is the same. */
export const TRICERATOPS_JOINTS = Object.freeze([
  ['neck', 'Neck', ['neck'], 0],
  ['head', 'Skull', ['skull'], 1],
  ['tail', 'Tail', ['tail1', 'tail2', 'tail3', 'tail4'], 0],
  ...sides([['frontShoulder', 'Front % shoulder', ['arm'], 0], ['frontKnee', 'Front % elbow', ['forearm'], 1],
    ['frontFoot', 'Front % foot', ['hand'], 2]]),
  ...sides([['hip', 'Hind % hip', ['thigh'], 0], ['knee', 'Hind % knee', ['shin'], 1], ['hindFoot', 'Hind % foot', ['foot'], 2]]),
].map(([id, label, bones, indent]) => Object.freeze({id, label, bones: Object.freeze(bones), indent})));

/** Each rig's joint set, by the rig an animal's catalogue entry names (the farm animals share `quaternius`). */
const JOINT_SETS = Object.freeze({quaternius: ANIMAL_JOINTS, triceratops: TRICERATOPS_JOINTS});

/** The joints of a rig, by name; an unknown or absent rig is the farm animals' one. */
export const jointsOfRig = rig => JOINT_SETS[rig] ?? ANIMAL_JOINTS;

/** The joint ids a scene may give an animal of this rig. */
export const jointIdsOfRig = rig => jointsOfRig(rig).map(joint => joint.id);

/** Each leg: the last bone of its chain and the foot (IK) bone that is carried with it. */
const LEGS = ['L', 'R'].flatMap(end => [[`FrontLowerLeg.${end}`, `IKFrontLeg.${end}`], [`BackLowerLeg.${end}`, `IKBackLeg.${end}`]]);
const FOOT_BONES = new Set(LEGS.map(([, foot]) => foot));

/** A built animal's node by bone name, made once. */
function bonesByName(animal) {
  return animal.bonesByName ??= new Map(animal.nodes.map(node => [node.name, node]));
}

/** The nodes of one joint's chain in this animal, root first; none when the model lacks them. */
function chainNodes(animal, joint) {
  const byName = bonesByName(animal);
  if (joint.bones[0] === 'Tail*') {
    const tail = [...byName.keys()].filter(name => /^Tail\d+$/.test(name)).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
    return tail.map(name => byName.get(name));
  }
  return joint.bones.map(name => byName.get(name)).filter(Boolean);
}

/** The joints this built animal has (a cow has no ear bones): the entries of ANIMAL_JOINTS whose chain it holds. */
export function animalJointsOf(animal) {
  return jointsOfRig(animal.rig).filter(joint => chainNodes(animal, joint).length > 0);
}

/** A turn in degrees [x, y, z] (order XYZ) as a quaternion in the animal's own frame. */
export function jointTurn(angles) {
  return new T.Quaternion().setFromEuler(new T.Euler(...angles.map(T.MathUtils.degToRad), 'XYZ'));
}

/** A node's rotation relative to the animal's body group (its own frame: +Z forward, +X left, +Y up). */
function turnInBody(animal, node) {
  node.updateWorldMatrix(true, false);
  const body = animal.body.getWorldQuaternion(new T.Quaternion());
  return body.invert().multiply(node.getWorldQuaternion(new T.Quaternion()));
}

/** Turn one node by `turn` given in the animal's frame, about the node's own pivot. */
function turnNode(animal, node, turn) {
  const parent = turnInBody(animal, node.parent);
  // local' = parent^-1 * turn * parent * local: the node's frame turned in the animal's frame
  node.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  node.updateMatrixWorld(true);
}

/** Each leg's last bone and foot as they stand, in the body's frame, before any turn. */
function noteFeet(animal) {
  const byName = bonesByName(animal), toBody = animal.body.matrixWorld.clone().invert();
  return LEGS.map(([legName, footName]) => [byName.get(legName), byName.get(footName)]).filter(([leg, foot]) => leg && foot)
    .map(([leg, foot]) => ({leg, foot, legWas: toBody.clone().multiply(leg.matrixWorld), footWas: toBody.clone().multiply(foot.matrixWorld)}));
}

/** Move each foot by the change its leg's last bone went through, so the hoof stays on the leg. */
function carryFeet(animal, feet) {
  animal.actor.updateMatrixWorld(true);
  const toBody = animal.body.matrixWorld.clone().invert();
  for (const {leg, foot, legWas, footWas} of feet) {
    const legNow = toBody.clone().multiply(leg.matrixWorld);
    const footNow = legNow.multiply(legWas.clone().invert()).multiply(footWas);   // in the body's frame
    const parentInBody = toBody.clone().multiply(foot.parent.matrixWorld);
    parentInBody.invert().multiply(footNow).decompose(foot.position, foot.quaternion, foot.scale);
  }
  animal.actor.updateMatrixWorld(true);
}

/** Turn every chain of a built animal by its joint's angles; `joints` maps joint id to [x, y, z] degrees. Absent or
 * empty leaves the clip's pose untouched. Joints the model lacks are skipped. */
export function poseAnimalJoints(animal, joints) {
  const given = Object.entries(joints ?? {}).filter(([, angles]) => angles.some(Boolean));
  if (!given.length) return;
  animal.actor.updateMatrixWorld(true);
  const feet = noteFeet(animal);
  const turnChain = (joint, angles) => {
    const nodes = chainNodes(animal, joint), share = jointTurn(angles);
    const step = new T.Quaternion().slerp(share, 1 / Math.max(1, nodes.length));
    for (const node of nodes) turnNode(animal, node, step);
  };
  const isFoot = joint => joint.bones.every(bone => FOOT_BONES.has(bone));
  const set = jointsOfRig(animal.rig);
  for (const joint of set) if (!isFoot(joint) && joints[joint.id]) turnChain(joint, joints[joint.id]);
  carryFeet(animal, feet);
  for (const joint of set) if (isFoot(joint) && joints[joint.id]) turnChain(joint, joints[joint.id]);
  animal.actor.updateMatrixWorld(true);
}
