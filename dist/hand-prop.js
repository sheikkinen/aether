// The hand prop (B-26): a hand with fingers on any figure's wrist, so a grip shows on a body that has none (the
// mannequin, the Angel, Yasmine, a body from a file). One model for all: Nefertiti's right hand cut from the CC0 body
// with its bones (tools/cut-hand.mjs, released with the bodies, never in git); the left is the same model mirrored. It
// hides the figure's own hand, follows the wrist, is sized by the forearm, and its fingers take the figure's grip
// through the finger finder (fingers.js) with the prop's own root.
import * as T from './vendor/three.module.js';
import {bakedMaterial, readModel} from './skinned.js';
import {fingerChains, fingerTurns} from './fingers.js';

export const HAND_FILES = ['models/hand.json', 'models/hand.bin'];
export const HAND_SKIN = 'models/human-skin.png';   // Nefertiti's baked skin, for the textured look (the hand keeps her UV map)
let HAND = null;   // the loaded model: {bones, arrays, side, forearm}
const HIDDEN = 1e-4;   // a skinned body's own hand bone shrinks to this when a prop hand replaces it

/** Load the hand model by `read(path, kind)` (characters.js loadModels); a missing file leaves the prop unbuilt. */
export async function loadHandModel(read) {
  if (HAND) return;
  const [json, bytes] = await Promise.all([read(HAND_FILES[0], 'text'), read(HAND_FILES[1], 'binary')]);
  if (!json || !bytes) return;
  const info = JSON.parse(json);
  HAND = {...readModel(info, bytes), side: info.side, forearm: info.forearm, skin: await read(HAND_SKIN, 'image')};
}

/** Whether the hand model is loaded. */
export const hasHandModel = () => Boolean(HAND);

/** Use a model already read (tests); null forgets it. */
export function setHandModel(model) {
  HAND = model;
}

/** The model for a side: as cut, or mirrored across x (points, normals, bone heads; triangles wound back). */
function modelFor(side) {
  if (side === HAND.side) return HAND;
  const flip = (array, width) => array.map((value, i) => i % width === 0 ? -value : value);
  const index = HAND.arrays.index.slice();
  for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
  return {...HAND, side, arrays: {...HAND.arrays, position: flip(HAND.arrays.position, 3), normal: flip(HAND.arrays.normal, 3), index},
    bones: HAND.bones.map(bone => ({...bone, head: [-bone.head[0], bone.head[1], bone.head[2]], tail: bone.tail && [-bone.tail[0], bone.tail[1], bone.tail[2]]}))};
}

/** The turn that lays the model's hand into its wrist's frame: fingers along -y, the palm along `palm` (the figure's
 * palm at rest, constraints/points.js palmAxes). */
function alignment(model, chain, palm) {
  const at = i => new T.Vector3(...model.bones[i].head), fingers = new T.Vector3();
  chain.fingers.forEach(i => fingers.add(at(chain.chains[i][2]).sub(at(0))));
  const basis = (along, face) => {
    const y = along.clone().normalize(), z = face.clone().sub(y.clone().multiplyScalar(face.dot(y))).normalize();
    return new T.Matrix4().makeBasis(y.clone().cross(z), y, z);
  };
  const from = basis(fingers.negate(), chain.palm), to = basis(new T.Vector3(0, 1, 0), palm);   // -fingers along +y, so +y up the arm
  return new T.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
}

/** The palm's normal at rest in the wrist's frame, as palmAxes gives it: a skinned body's faces the thigh, a body of
 * shapes faces forward. */
const restPalm = (rig, side) => rig.keypoint ? new T.Vector3(side === 'L' ? -1 : 1, 0, 0) : new T.Vector3(0, 0, 1);

/** Build a hand for a figure's wrist (`joint`, its side the last letter): a skinned mesh with its own bones, or null
 * when the model is not loaded. */
export function buildHand(rig, joint, material) {
  if (!HAND) return null;
  const side = joint.slice(-1), model = modelFor(side), {arrays} = model, geometry = new T.BufferGeometry();
  for (const [name, width] of [['position', 3], ['normal', 3], ['skinIndex', 4], ['skinWeight', 4], ['uv', 2]]) {
    if (arrays[name]) geometry.setAttribute(name, new T.BufferAttribute(arrays[name], width));
  }
  geometry.setIndex(new T.BufferAttribute(arrays.index, 1));
  const bones = model.bones.map(bone => Object.assign(new T.Bone(), {name: bone.name}));
  model.bones.forEach((bone, i) => {
    const parent = bone.parent >= 0 ? model.bones[bone.parent].head : [0, 0, 0];
    bones[i].position.set(...bone.head.map((value, k) => value - parent[k]));
    if (bone.parent >= 0) bones[bone.parent].add(bones[i]);
  });
  const node = new T.Group(), mesh = new T.SkinnedMesh(geometry, material);
  mesh.name = 'Hand prop'; mesh.frustumCulled = false; mesh.userData.handProp = side;
  node.add(bones[0], mesh);
  node.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  const [chain] = fingerChains(T, model.bones, [{bone: 0, side}]);
  return {node, joint, side, hand: {model, bones, chain, align: alignment(model, chain, restPalm(rig, side)), grip: undefined}};
}

/** Hide (or show again) a figure's own hand on a wrist: a body of shapes hides the shapes on that joint, a skinned body
 * shrinks its hand bone into the wrist. */
export function hideOwnHand(rig, joint, hidden) {
  if (rig.hideHand) return rig.hideHand(joint, hidden ? HIDDEN : 1);
  for (const part of rig.joints[joint].children) if (part.isMesh) part.visible = !hidden;
}

/** The material the hand is drawn in: Nefertiti's skin in the textured look when it is loaded, else the hidden hand's
 * own material on a body of shapes, else a bare skin. */
export function handMaterial(rig, joint) {
  if (rig.look === 'textured' && HAND?.skin) return HAND.textured ??= bakedMaterial(T, HAND.skin);
  const own = rig.joints[joint].children.find(part => part.isMesh && part.visible);   // Yasmine hides the Angel's steel under her own
  return own?.material ?? new T.MeshLambertMaterial({color: 0xc9a48c});
}

/** Pose a built hand on its wrist: placed and turned as the wrist (on a skinned body, at its hand bone), sized by the
 * forearm against Nefertiti's (times `scale`), its fingers in the figure's grip. */
export function poseHand(rig, piece, hands, scale, toActor) {
  const {node, joint, hand} = piece;
  const where = id => rig.keypoint && !id.includes('2') ? rig.keypoint(id) : rig.joints[id].getWorldPosition(new T.Vector3());
  const size = where(joint).distanceTo(where(joint.replace('wrist', 'elbow'))) / HAND.forearm * scale;
  const turn = rig.joints[joint].getWorldQuaternion(new T.Quaternion()).multiply(hand.align);
  node.matrix.copy(toActor.clone().multiply(new T.Matrix4().compose(where(joint), turn, new T.Vector3().setScalar(size))));
  const key = JSON.stringify(hands ?? null);
  if (key !== hand.grip) {
    const turns = fingerTurns(T, hand.model.bones, hands, [hand.chain]);
    hand.bones.forEach((bone, i) => bone.quaternion.copy(turns[i]));
    hand.grip = key;
  }
  node.updateMatrixWorld(true);
}
