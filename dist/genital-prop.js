// The male genital prop (B-29): a penis and scrotum on any figure's pelvis, with bones of its own (GenitalBase, fixed;
// ShaftRoot, ShaftMiddle, ShaftTip along the shaft; Scrotum) so the shaft can hang, lift, rise or curve by a scene word. One model for all: the
// genitals of the CC0 Hyborian man (tools/cut-genitals.mjs), never in git. It follows the pelvis, is sized by the
// figure's leg against the man's, wears the figure's own skin (one colour: every point takes the skin coordinate of
// the middle-toned body point around the shaft's root), and hides the body's own genitals when its model marks them.
import * as T from './vendor/three.module.js';
import {readModel} from './skinned.js';

export const GENITAL_FILES = ['models/genitals.json', 'models/genitals.bin'];
let MODEL = null;   // the loaded model: {bones, arrays, leg, shaft}

// The words a scene gives the shaft, as turns in degrees of [root, middle, tip] about the body's side-to-side axis
// (negative lifts the tip forward and up) and, for a curve, about the shaft's own front-to-back axis. `hang` is the
// model as cut.
export const GENITAL_POSES = {
  hang: {lift: [0, 0, 0]},
  lift: {lift: [-50, -10, -6]},
  rise: {lift: [-108, -12, -8]},
  'curve-left': {lift: [-6, 0, 0], curve: [14, 12, 10]},
  'curve-right': {lift: [-6, 0, 0], curve: [-14, -12, -10]},
};
export const GENITAL_POSE_WORDS = Object.keys(GENITAL_POSES);

/** Load the genital model by `read(path, kind)` (characters.js loadModels); a missing file leaves the prop unbuilt. */
export async function loadGenitalModel(read) {
  if (MODEL) return;
  const [json, bytes] = await Promise.all([read(GENITAL_FILES[0], 'text'), read(GENITAL_FILES[1], 'binary')]);
  if (!json || !bytes) return;
  const info = JSON.parse(json);
  MODEL = {...readModel(info, bytes), leg: info.leg, shaft: info.shaft};
}

/** Whether the genital model is loaded. */
export const hasGenitalModel = () => Boolean(MODEL);

/** Use a model already read (tests); null forgets it. */
export function setGenitalModel(model) {
  MODEL = model;
}

/** The figure's skinned body mesh, if it has one. */
const bodySkin = rig => rig.actor.getObjectByName('Skin');

const SEAM_RING = [0.1, 0.16];   // metres from the shaft's root (the body's own) where the seam's colour is read
/** The skin coordinate the prop wears: of the body points SEAM_RING from the root (its genitals left out), the one whose
 * colour in the baked skin `picture` is the middle one by brightness, so a pale or dark fleck does not set the tone;
 * without a picture, the nearest such point. Null when the body has no skin coordinates. */
function seamCoordinate(skin, target, picture) {
  const uv = skin?.geometry.attributes.uv, position = skin?.geometry.attributes.position;
  if (!uv) return null;
  const hidden = new Set(skin.userData.genitalPoints ?? []), ring = [];
  for (let i = 0; i < position.count; i++) {
    if (hidden.has(i)) continue;
    const d = Math.hypot(position.getX(i) - target.x, position.getY(i) - target.y, position.getZ(i) - target.z);
    if (d >= SEAM_RING[0] && d <= SEAM_RING[1]) ring.push({i, d});
  }
  if (!ring.length) return null;
  const bright = ({i}) => {
    const {width: w, height: h, data} = picture, x = Math.min(w - 1, Math.floor(uv.getX(i) * w)), y = Math.min(h - 1, Math.floor(uv.getY(i) * h));
    const k = (y * w + x) * 4;   // the texture's rows run from v = 0 (skinned.js bakedMaterial)
    return data[k] + data[k + 1] + data[k + 2];
  };
  const pick = picture ? ring.sort((a, b) => bright(a) - bright(b))[ring.length >> 1] : ring.sort((a, b) => a.d - b.d)[0];
  return [uv.getX(pick.i), uv.getY(pick.i)];
}

/** The body's own pelvis bone and leg in its model metres, from the skeleton's bind pose; null for a body of shapes. */
function bodyFrame(skin) {
  if (!skin) return null;
  const bind = name => {
    const i = skin.skeleton.bones.findIndex(bone => bone.name === name);
    return i < 0 ? null : new T.Vector3().setFromMatrixPosition(skin.skeleton.boneInverses[i].clone().invert());
  };
  const pelvis = bind('Pelvis'), thigh = bind('Thigh.L'), foot = bind('Foot.L');
  return pelvis && thigh && foot ? {pelvis, leg: thigh.distanceTo(foot)} : null;
}

const ANCHOR = 0.04;   // metres round the prop's base (at bind) whose body points carry it as the hips bend
/** The skinned body's points within ANCHOR of the prop's base at bind, its own genitals left out: {points, offset}, the
 * base's place less their middle, in the body's bind frame. Null for a body of shapes. */
function seamAnchor(skin, frame, ratio) {
  if (!skin || !frame) return null;
  const base = frame.pelvis.clone().add(new T.Vector3(...MODEL.bones[0].head).multiplyScalar(ratio));
  const position = skin.geometry.attributes.position, hidden = new Set(skin.userData.genitalPoints ?? []), points = [], middle = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (hidden.has(i)) continue;
    const q = new T.Vector3().fromBufferAttribute(position, i);
    if (q.distanceTo(base) <= ANCHOR) { points.push(i); middle.add(q); }
  }
  return points.length ? {points, offset: base.sub(middle.divideScalar(points.length))} : null;
}

/** Where the body carries the prop's base now: the posed middle of its anchor points plus the bind offset turned and
 * sized as the pelvis is; null without an anchor. */
function anchoredBase(skin, anchor, turn, size) {
  if (!anchor) return null;
  const middle = new T.Vector3(), q = new T.Vector3();
  skin.updateMatrixWorld(true);
  for (const i of anchor.points) middle.add(skin.localToWorld(skin.getVertexPosition(i, q)));
  return middle.divideScalar(anchor.points.length).add(anchor.offset.clone().multiplyScalar(size).applyQuaternion(turn));
}

/** The material and the one skin coordinate the prop wears: the body's own (so the looks change it as they change the
 * body), else a bare skin colour. */
function genitalLook(rig, skin, ratio) {
  if (!skin) return {material: new T.MeshLambertMaterial({color: 0xc9a48c}), coordinate: null};
  const frame = bodyFrame(skin), root = new T.Vector3(...MODEL.bones[0].head).multiplyScalar(ratio);
  const seam = frame && seamCoordinate(skin, frame.pelvis.clone().add(root), rig.bakedMaterial?.map?.image);
  return {material: skin.material, coordinate: seam};
}

/** Build the prop for a figure: a skinned mesh with its own bones, or null when the model is not loaded. */
export function buildGenitals(rig) {
  if (!MODEL) return null;
  const skin = bodySkin(rig), frame = bodyFrame(skin), ratio = frame ? frame.leg / MODEL.leg : 1;
  const {material, coordinate} = genitalLook(rig, skin, ratio), {arrays} = MODEL, geometry = new T.BufferGeometry();
  for (const [name, width] of [['position', 3], ['normal', 3], ['skinIndex', 4], ['skinWeight', 4]]) geometry.setAttribute(name, new T.BufferAttribute(arrays[name], width));
  if (coordinate) {
    const n = arrays.position.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) uv.set(coordinate, i * 2);
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  }
  geometry.setIndex(new T.BufferAttribute(arrays.index, 1));
  const bones = MODEL.bones.map(bone => Object.assign(new T.Bone(), {name: bone.name}));
  MODEL.bones.forEach((bone, i) => {
    const parent = bone.parent >= 0 ? MODEL.bones[bone.parent].head : [0, 0, 0];
    bones[i].position.set(...bone.head.map((value, k) => value - parent[k]));
    if (bone.parent >= 0) bones[bone.parent].add(bones[i]);
  });
  const node = new T.Group(), mesh = new T.SkinnedMesh(geometry, material);
  mesh.name = 'Genital prop'; mesh.frustumCulled = false;
  mesh.userData.genitalProp = true;
  mesh.userData.ownMaterial = skin?.userData.ownMaterial ?? material;   // the looks (texture.js setLook) swap it as the body's
  node.add(bones[0], mesh);
  node.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  if (rig.skinParts) rig.skinParts.push(mesh);
  rig.hideGenitals?.(true);
  return {node, mesh, bones, ratio, anchor: seamAnchor(skin, frame, ratio)};
}

/** Take the prop off: the body shows its own genitals again and the looks forget the prop. */
export function removeGenitals(rig, piece) {
  rig.hideGenitals?.(false);
  if (rig.skinParts) rig.skinParts = rig.skinParts.filter(part => part !== piece.mesh);
}

/** The turns of the prop's bones for a word: about the side-to-side axis, then about the shaft's front-to-back axis. */
export function genitalTurns(word) {
  const {lift, curve = [0, 0, 0]} = GENITAL_POSES[word] ?? GENITAL_POSES.hang;
  const side = new T.Vector3(1, 0, 0), front = new T.Vector3(0, 0, 1);
  const chain = [0, 1, 2].map(k => new T.Quaternion().setFromAxisAngle(side, T.MathUtils.degToRad(lift[k]))
    .multiply(new T.Quaternion().setFromAxisAngle(front, T.MathUtils.degToRad(curve[k]))));
  return [new T.Quaternion(), ...chain, new T.Quaternion()];   // the base and the scrotum keep their places
}

const SCROTUM_FOLLOW = 0.7;   // how much of the hips' bend (thighs forward of the pelvis's down) turns the scrotum forward
/** How far the thighs are bent forward of the pelvis's own down, in radians (0 standing, about pi/2 seated). */
function hipBend(rig, turn) {
  const at = id => rig.keypoint ? rig.keypoint(id) : rig.joints[id].getWorldPosition(new T.Vector3());
  const down = new T.Vector3(0, -1, 0).applyQuaternion(turn), front = new T.Vector3(0, 0, 1).applyQuaternion(turn);
  const bend = side => { const thigh = at('knee' + side).sub(at('hip' + side)).normalize(); return Math.atan2(thigh.dot(front), thigh.dot(down)); };
  return Math.max(0, (bend('L') + bend('R')) / 2);
}

/** Where the pelvis is and how it is turned: a skinned body's own pelvis bone, else the root joint. */
function pelvisPlace(rig) {
  const bone = rig.keypoint ? rig.actor.getObjectByName('Pelvis') : null, joint = bone ?? rig.joints.root;
  return {at: joint.getWorldPosition(new T.Vector3()), turn: joint.getWorldQuaternion(new T.Quaternion())};
}

/** The figure's leg in the world, hip to ankle. */
function worldLeg(rig) {
  const at = id => rig.keypoint ? rig.keypoint(id) : rig.joints[id].getWorldPosition(new T.Vector3());
  return at('hipL').distanceTo(at('ankleL'));
}

/** Pose a built prop on the pelvis: placed and turned as the pelvis, sized by the leg (times `scale`), moved by
 * `offset` (metres in the pelvis frame at the Angel's size) and its shaft in the word `pose`. */
export function poseGenitals(rig, piece, {scale = 1, offset = [0, 0, 0], pose = 'hang'} = {}, toActor) {
  const {at, turn} = pelvisPlace(rig), size = worldLeg(rig) / MODEL.leg * scale;
  const shift = new T.Vector3(...offset).multiplyScalar(rig.joints.root.getWorldScale(new T.Vector3()).x).applyQuaternion(turn);
  const place = at.clone().add(shift), base = anchoredBase(bodySkin(rig), piece.anchor, turn, worldLeg(rig) / MODEL.leg / piece.ratio);
  if (base) place.add(base.add(shift).sub(place.clone().add(new T.Vector3(...MODEL.bones[0].head).multiplyScalar(size).applyQuaternion(turn))));
  piece.node.matrix.copy(toActor.clone().multiply(new T.Matrix4().compose(place, turn, new T.Vector3().setScalar(size))));
  const turns = genitalTurns(pose);
  turns[4].setFromAxisAngle(new T.Vector3(1, 0, 0), SCROTUM_FOLLOW * hipBend(rig, turn));
  piece.bones.forEach((bone, i) => bone.quaternion.copy(turns[i]));
  piece.node.updateMatrixWorld(true);
}
