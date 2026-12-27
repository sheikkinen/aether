// Where a constraint's references are in the built scene (B-18): a figure's named points (refs.js FIGURE_POINTS) and
// joints, an animal's joints, a prop's named points, or a world point; and each entity's facing (its turn about Y).
// On a skinned body the hands and feet are found on the skin itself (the palm's middle, the sole), since its bones sit
// apart from the rig's joints; elsewhere a point is its joint plus an offset turned with the joint.
import * as T from '../vendor/three.module.js';
import {FIGURE_POINTS} from './figure-points.js';
import {characterBounds} from '../characters.js';
import {animalBounds} from '../animals.js';
import {contactPoint, propPoints, scenePropBounds} from '../scene-props.js';
import {jointsOfRig} from '../animal-rig.js';
import {HAND_POINTS, handAxes, handPoints} from '../hand-points.js';
import {partnerPoint} from './partner-points.js';
import {anchorPoint, anchorsOf} from './anchors.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** The skin's bones each hand and foot point is measured on, with the joint whose frame carries them. */
const SKIN_PARTS = Object.freeze({
  leftHand: {bones: ['Hand.L'], joint: 'wristL'}, rightHand: {bones: ['Hand.R'], joint: 'wristR'},
  leftGrip: {bones: ['Hand.L'], joint: 'wristL'}, rightGrip: {bones: ['Hand.R'], joint: 'wristR'},
  leftFoot: {bones: ['Foot.L', 'ball_l'], joint: 'ankleL', sole: true}, rightFoot: {bones: ['Foot.R', 'ball_r'], joint: 'ankleR', sole: true},
  leftSole: {bones: ['Foot.L', 'ball_l'], joint: 'ankleL', sole: true}, rightSole: {bones: ['Foot.R', 'ball_r'], joint: 'ankleR', sole: true},
});
const SKINNED_JOINTS = new Set(['root', 'spine', 'chest', 'neck', 'head', ...['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'shoulder2', 'elbow2', 'wrist2']
  .flatMap(joint => [joint + 'L', joint + 'R'])]);

/** Where two holding hands are set apart (hold.js, B-27): the hand's middle on its hand bone, as a hand point was
 * before the palm was measured, with the palm's frame as it was then (palmAxes), so a curled grip's fingers lace round
 * the other hand, not through it. Not a scene word: the hold uses them for leftHand and rightHand. */
export const GRIP_POINTS = Object.freeze({leftGrip: ['wristL', [0, -0.07, 0]], rightGrip: ['wristR', [0, -0.07, 0]]});

/** A rig's skinned body mesh, or null for a body built of shapes. */
function skinOf(rig) {
  if (rig.skinMesh !== undefined) return rig.skinMesh;
  let found = null;
  rig.actor.traverse(node => { if (!found && node.isSkinnedMesh && node.name === 'Skin') found = node; });
  return rig.skinMesh = found;
}

/** The vertices of a skin whose heaviest bone is one of `bones`, every few taken, found once per rig and part. */
function partVertices(rig, mesh, part) {
  rig.partVertices ??= {};
  if (rig.partVertices[part]) return rig.partVertices[part];
  const twin = part.replace('Sole', 'Foot');
  if (twin !== part) return rig.partVertices[part] = partVertices(rig, mesh, twin);
  const wanted = new Set(SKIN_PARTS[part].bones.map(name => mesh.skeleton.bones.findIndex(bone => bone.name === name)).filter(i => i >= 0));
  const {skinIndex, skinWeight} = mesh.geometry.attributes, picked = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    if (wanted.has(skinIndex.getComponent(i, best))) picked.push(i);
  }
  const step = Math.max(1, Math.floor(picked.length / 400));
  return rig.partVertices[part] = picked.filter((_, k) => k % step === 0);
}

/** A hand's palm middle or a foot's sole middle on a skin, in the world; null when the skin has no such part. */
function skinPoint(rig, part) {
  const mesh = skinOf(rig), info = SKIN_PARTS[part];
  if (!mesh || !info) return null;
  const list = partVertices(rig, mesh, part);
  if (!list.length) return null;
  rig.actor.updateMatrixWorld(true);
  const toJoint = rig.joints[info.joint].matrixWorld.clone().invert(), local = list.map(i => mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld).applyMatrix4(toJoint));
  const middle = local.reduce((sum, p) => sum.add(p), V()).divideScalar(local.length);
  if (info.sole) middle.y = Math.min(...local.map(p => p.y));   // the sole: the foot's lowest in its own frame
  return middle.applyMatrix4(rig.joints[info.joint].matrixWorld);
}

/** A joint of a figure in the world: its skin bone on a skinned body, else the rig's joint. */
export function jointPoint(rig, joint) {
  rig.actor.updateMatrixWorld(true);
  if (rig.keypoint && SKINNED_JOINTS.has(joint)) return rig.keypoint(joint);
  return rig.joints[joint].getWorldPosition(V());
}

/** A figure's named point or joint in the world. */
export function figurePoint(rig, point) {
  const [side, field] = HAND_POINTS[point] ?? [];
  const measured = side && handPoints(rig, side)?.[field];   // B-27: a hand with finger bones, by structure
  if (measured) return measured;
  const onSkin = skinPoint(rig, point) ?? partnerPoint(rig, point);   // B-32: partner points on the skin too
  if (onSkin) return onSkin;
  const [joint, offset, frame = joint] = FIGURE_POINTS[point] ?? GRIP_POINTS[point] ?? [point, [0, 0, 0]];
  const turn = rig.joints[frame].getWorldQuaternion(new T.Quaternion());
  return jointPoint(rig, joint).add(V(...offset).multiplyScalar(rig.actor.scale.x).applyQuaternion(turn));
}

/** The last node of an animal joint's chain (a head's bone, a foot's, the tail's tip), or null when the model lacks it. */
export function animalJointNode(animal, joint) {
  const entry = jointsOfRig(animal.rig).find(each => each.id === joint);
  if (!entry) return null;
  const names = entry.bones[0] === 'Tail*' ? animal.nodes.map(node => node.name).filter(name => /^Tail\d+$/.test(name)).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4))) : entry.bones;
  const nodes = names.map(name => animal.nodes.find(node => node.name === name)).filter(Boolean);
  return nodes.at(-1) ?? null;
}

/** The built object of an entity reference. */
export function builtOf(world, {kind, index}) {
  return {figure: world.rigs, animal: world.animals, prop: world.props}[kind][index];
}

/** The box around an entity in the world. */
export function entityBounds(world, ref) {
  const built = builtOf(world, ref);
  return {figure: characterBounds, animal: animalBounds, prop: scenePropBounds}[ref.kind](built);
}

/** An entity's own place: a figure's pelvis, an animal's or prop's foot point on the floor. */
export function entityRoot(world, ref) {
  const built = builtOf(world, ref);
  if (ref.kind === 'figure') return jointPoint(built, 'root');
  built.actor.updateMatrixWorld(true);
  return built.actor.getWorldPosition(V());
}

/** An entity's facing: its turn about Y in radians (0 faces +Z). A figure's is its pelvis's front laid flat. */
export function entityYaw(world, ref) {
  const built = builtOf(world, ref);
  if (ref.kind !== 'figure') return built.actor.rotation.y;
  const front = V(0, 0, 1).applyQuaternion(built.joints.root.getWorldQuaternion(new T.Quaternion()));
  return Math.atan2(front.x, front.z);
}

/** A prop's scene entry (its own points with it), or its model alone when the world has no scene. */
const propEntry = (world, ref) => world.state?.props?.[ref.index] ?? {model: builtOf(world, ref).id};

/** A named point of an entity (null: its root) in the world, before any offset. */
function namedPoint(world, ref) {
  if (!ref.point) return entityRoot(world, ref);
  if (ref.point === 'centre' || ref.point === 'top') {
    const box = entityBounds(world, ref), middle = box.getCenter(V());
    return ref.point === 'top' ? middle.setY(box.max.y) : middle;
  }
  const built = builtOf(world, ref);
  if (ref.anchor) return anchorIn(world, ref).at;
  if (ref.kind === 'figure') return figurePoint(built, ref.point);
  if (ref.kind === 'animal') return animalJointNode(built, ref.point).getWorldPosition(V());
  built.actor.updateMatrixWorld(true);
  return built.actor.localToWorld(V(...contactPoint(propPoints(propEntry(world, ref))[ref.point]).at));
}

/** The way a prop's contact point faces, in the world (B-20); null for a plain point or anything but a prop point. */
export function facingIn(world, ref) {
  if (ref.kind !== 'prop' || !ref.point) return null;
  const facing = contactPoint(propPoints(propEntry(world, ref))[ref.point] ?? [0, 0, 0]).facing, built = builtOf(world, ref);
  if (!facing) return null;
  return V(...facing).applyQuaternion(built.actor.getWorldQuaternion(new T.Quaternion())).normalize();
}

/** A figure's anchor (brief 954) as posed now: {at, normal}, from the scene the world was built from. */
export function anchorIn(world, ref) {
  const anchor = anchorsOf(world.state, ref.index)[ref.point];
  if (!anchor) throw Error(`${world.state?.figures?.[ref.index]?.name ?? 'figure'}.${ref.point}: no such anchor in the scene`);
  return anchorPoint(builtOf(world, ref), anchor, `${world.state.figures[ref.index].name}.${ref.point}`);
}

/** A reference in the world, `offset` added in the entity's facing frame (+X its left, +Y up, +Z its front); a world
 * point takes its offset as it is; an anchor a reach rests on (`rest`) is moved that far off its surface. */
export function pointIn(world, ref, offset = [0, 0, 0]) {
  if (ref.kind === 'world') return V(...ref.at).add(V(...offset));
  if (ref.anchor && ref.rest) {
    const {at, normal} = anchorIn(world, ref);
    return at.add(normal ? normal.multiplyScalar(ref.rest) : V()).add(V(...offset).applyAxisAngle(V(0, 1, 0), entityYaw(world, ref)));
  }
  return namedPoint(world, ref).add(V(...offset).applyAxisAngle(V(0, 1, 0), entityYaw(world, ref)));
}

/** A hand's axes in its wrist's frame: where its fingers point and its palm's normal. A hand with finger bones (a
 * skinned body's, or the hand prop) is measured from its posed bones (B-27, hand-points.js): the middle finger's line and
 * the palm's normal from its finger chains. A hand without them hangs fingers down, its palm forward on a body of
 * shapes and toward the thigh on a skin. A hold's grip point (GRIP_POINTS) keeps that unmeasured frame on every hand. */
export function palmAxes(rig, side, point = null) {
  const measured = GRIP_POINTS[point] ? null : handAxes(rig, side);   // a hold's grip point keeps the frame it had before
  if (measured) {
    const toWrist = rig.joints['wrist' + side].getWorldQuaternion(new T.Quaternion()).invert();
    const fingers = measured.fingers.applyQuaternion(toWrist), palm = measured.normal.applyQuaternion(toWrist);
    return {fingers, palm: palm.sub(fingers.clone().multiplyScalar(palm.dot(fingers))).normalize()};
  }
  const inward = side === 'L' ? -1 : 1;
  return {fingers: V(0, -1, 0), palm: skinOf(rig) ? V(inward, 0, 0) : V(0, 0, 1)};
}
