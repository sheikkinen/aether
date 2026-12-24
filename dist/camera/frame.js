// Solve a viewpoint (B-19): a shot read by shots.js, framed on its subject's own landmarks (a figure's eyes, chin, top
// of the head, chest, waist, mid-thigh and feet; an animal's or prop's box and head), turned to the shot's side of the
// subject's own facing, raised or lowered to its angle and stood back as far as its lens needs, so a telephoto
// close-up stands further off than a wide one. Gives the camera's position, target, fov and roll.
import * as T from '../vendor/three.module.js';
import {entityNames, entityOf} from '../constraints/refs.js';
import {animalJointNode, builtOf, entityBounds, entityYaw, figurePoint, jointPoint} from '../constraints/points.js';
import {SCENE_PROPS} from '../scene-props.js';
import {sceneBounds} from '../scene.js';
import {ANGLES, LENSES, SHOT_SIZES, SIDES, isPart} from './shots.js';
import {pointOf} from '../constraints/refs.js';
import {pointIn} from '../constraints/points.js';
import {rollCamera} from './roll.js';
import {fingersOf} from '../constraints/praying.js';
import {handPoints} from '../hand-points.js';
import {hornPoints} from '../devil-props.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const LOOK_UP = new Set(['low', 'worms-eye']), FLAT_UP = 20, CENTRED = .05;   // a low angle that looks up less than this many degrees (of its 30) reads as nearly level
const PAIR_TIE = .5;   // two facings that add to less than this along the pair's front are face to face: neither side wins
const RAD = Math.PI / 180, LOWEST = .05, FLOOR_EYE = .08, STEEPEST = 75 * RAD, NEAREST = .15, FARTHEST = 29;

/** Face points in Aether's head frame (metres at the Angel's size), as the pose keypoints measure the face. */
const HEAD_MARKS = Object.freeze({brow: [0, .135, .11], underEyes: [0, .07, .11], eyes: [0, .103, .114], chin: [0, -.03, .09], headTop: [0, .232, 0]});
/** The skull's crown all round, so a head tipped back or bowed still has its top in the frame. */
const CROWN = Object.freeze([[0, .232, 0], [0, .2, .1], [0, .19, -.1], [.09, .19, 0], [-.09, .19, 0]]);

/** A point in a figure's head frame, in the world (on a skinned body, from its head bone). */
function headPoint(rig, offset) {
  rig.actor.updateMatrixWorld(true);
  return rig.keypoint ? rig.keypoint('head', offset) : rig.joints.head.localToWorld(V(...offset));
}

const SURFACE = 900;   // drawn points sampled from a figure for a full or wide shot (B-27)

/** Points of a figure's drawn surface as posed (skin, shapes, gown, wings, props), about SURFACE of them: what a full
 * shot frames (B-27), so a kneeling, sitting or lying body is framed by its own extent, not its box's corners. */
function surfaceOf(rig) {
  rig.actor.updateMatrixWorld(true);
  const meshes = [];
  rig.actor.traverseVisible(node => { if (node.isMesh && node.geometry?.attributes?.position) meshes.push(node); });
  const total = meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0), step = Math.max(1, Math.floor(total / SURFACE)), out = [];
  for (const mesh of meshes) {
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += step) out.push((mesh.isSkinnedMesh ? mesh.getVertexPosition(i, V()) : V().fromBufferAttribute(positions, i)).applyMatrix4(mesh.matrixWorld));
  }
  return out;
}

/** A figure's landmarks in the world: face points, chest, waist, mid-thigh, its shoulders and its box. */
function figureMarks(rig, box) {
  const marks = Object.fromEntries(Object.entries(HEAD_MARKS).map(([name, offset]) => [name, headPoint(rig, offset)]));
  const thigh = ['hipL', 'kneeL', 'hipR', 'kneeR'].map(joint => jointPoint(rig, joint)).reduce((sum, p) => sum.add(p), V()).divideScalar(4);
  return {...marks, crown: [...CROWN.map(offset => headPoint(rig, offset)), ...hornPoints(rig)], eyePair: [[.042, .103, .114], [-.042, .103, .114]].map(offset => headPoint(rig, offset)), chest: figurePoint(rig, 'chest'), waist: figurePoint(rig, 'belly'), midThigh: thigh, knees: ['kneeL', 'kneeR'].map(joint => jointPoint(rig, joint)).reduce((sum, p) => sum.add(p), V()).divideScalar(2),
    leftShoulder: figurePoint(rig, 'leftShoulder'), rightShoulder: figurePoint(rig, 'rightShoulder'), box, surface: () => surfaceOf(rig)};
}

/** An animal's or prop's head in the world, or null when it names none. */
function thingHead(world, ref) {
  const built = builtOf(world, ref);
  if (ref.kind === 'animal') return animalJointNode(built, 'head')?.getWorldPosition(V()) ?? null;
  const at = SCENE_PROPS[built.id]?.points?.head;
  if (!at) return null;
  built.actor.updateMatrixWorld(true);
  return built.actor.localToWorld(V(...at));
}

/** An animal's or prop's landmarks: its head (or none) and heights along its box, so the shot sizes read alike. */
function thingMarks(world, ref, box) {
  const head = thingHead(world, ref), height = box.max.y - box.min.y, middle = box.getCenter(V());
  const up = (from, share) => from.clone().setY(from.y + share * height), body = share => middle.clone().setY(box.min.y + share * height);
  const face = head ?? middle.clone().setY(box.max.y);
  return {head, headTop: up(face, .12), brow: up(face, .05), underEyes: up(face, -.03), eyes: face.clone(), chin: up(face, -.12),
    chest: body(.6), waist: body(.45), midThigh: body(.25), knees: body(.15), box};
}

/** The landmarks of a named subject, with its reference and the name it was written as. */
function marksOf(world, names, name) {
  const ref = entityOf(names, name, `camera.shot subject ${name}`), box = entityBounds(world, ref);
  const marks = ref.kind === 'figure' ? figureMarks(builtOf(world, ref), box) : thingMarks(world, ref, box);
  return {...marks, ref, name, figure: ref.kind === 'figure'};
}

/** The eight corners of a box. */
const corners = box => [box.min.x, box.max.x].flatMap(x => [box.min.y, box.max.y].flatMap(y => [box.min.z, box.max.z].map(z => V(x, y, z))));

/** The points a shot size must fit on one subject, erroring when the subject lacks the landmark. */
function spanPoints(marks, size) {
  const shape = SHOT_SIZES[size];
  if (shape.box) return marks.figure ? marks.surface() : corners(marks.box);   // B-27: a figure by its posed surface
  if (!marks.figure && !marks.head && ['extreme-close-up', 'close-up'].includes(size)) throw Error(`camera.shot: a ${size} needs a head, and ${marks.name} has none`);
  const extra = shape.top === 'headTop' ? marks.crown : shape.top === 'brow' ? marks.eyePair : null;   // the whole crown; both eyes
  return [marks[shape.top], marks[shape.bottom], ...(extra ?? [])];
}

/** The facing of two subjects together: square to the line between them, on the side both face more; when they face
 * neither side more (face to face, or back to back), on the side that shows the first subject on the left (B-23: the
 * shot's "on a and b" reads left to right). */
function pairYaw(world, a, b) {
  const across = b.box.getCenter(V()).sub(a.box.getCenter(V())).setY(0), front = V(-across.z, 0, across.x).normalize();
  const faces = [a, b].map(m => entityYaw(world, m.ref)).reduce((sum, yaw) => sum.add(V(Math.sin(yaw), 0, Math.cos(yaw))), V());
  if (front.dot(faces) < -PAIR_TIE || (Math.abs(front.dot(faces)) <= PAIR_TIE && front.clone().cross(across).y < 0)) front.negate();
  return Math.atan2(front.x, front.z);
}

const PART_REACH = {'close-up': .11, 'extreme-close-up': .05};   // metres round a framed part (B-25): a hand fills a close-up
const PALM_HALF = .045;    // metres from the palm's middle to its edge at the Angel's size (B-27)
const HAND_LENGTH = .19;   // metres from wrist to fingertips at the Angel's size (B-27): a hand close-up holds them all
const PRESSED = .06;          // metres: one figure's two hands this near are pressed together, as praying (B-27)
const PRESSED_MARGIN = .12;   // of a close-up's reach round two pressed hands: they fill the frame, the chest a margin
const HAND_SIDE = Object.freeze({leftHand: 'L', leftWrist: 'L', wristL: 'L', rightHand: 'R', rightWrist: 'R', wristR: 'R'});

/** The balls a part close-up holds, [centre, radius]: a ball round the part; for a hand (B-27), smaller balls round
 * its wrist, its fingertips and its palm's edges, so the whole hand fills the frame with a margin: `margin` of `reach`
 * (two pressed hands want less than one hand alone, whose pointing finger needs room). */
function partBalls(world, ref, reach, margin = .75) {
  const centre = pointIn(world, ref), side = ref.kind === 'figure' ? HAND_SIDE[ref.point] : null;
  if (!side) return [[centre, reach]];
  const rig = builtOf(world, ref), wrist = figurePoint(rig, side === 'L' ? 'leftWrist' : 'rightWrist');
  const hand = handPoints(rig, side);
  if (!hand) return [[wrist, reach / 2], [wrist.clone().addScaledVector(fingersOf(rig, side), HAND_LENGTH * rig.actor.scale.x), reach / 2]];
  const across = hand.fingers.clone().cross(hand.normal).multiplyScalar(PALM_HALF * rig.actor.scale.x);   // measured: the palm's width too
  return [wrist, hand.fingertips, ...hand.tips, hand.thumb, hand.palm.clone().add(across), hand.palm.clone().sub(across)].map(point => [point, reach * margin]);   // every fingertip: a pointing index too
}

/** A close-up on one or two body parts (B-25): a small ball round each part (and round a hand's fingertips, B-27),
 * turned from the first part's entity's facing (two parts: square to the line between them, as a pair). */
function partPlan(shot, world, names, list) {
  const reach = PART_REACH[shot.size], refs = list.map(name => pointOf(names, name, `camera.shot subject ${name}`));
  const centres = refs.map(ref => pointIn(world, ref)), offsets = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)];
  const apart = refs.length === 2 && (refs[0].kind !== refs[1].kind || refs[0].index !== refs[1].index);   // B-27: two entities' parts, held close
  const pressed = refs.length === 2 && !apart && refs.every(ref => ref.kind === 'figure' && HAND_SIDE[ref.point]) && centres[0].distanceTo(centres[1]) <= PRESSED;
  const points = refs.flatMap(ref => partBalls(world, ref, reach, pressed ? PRESSED_MARGIN : undefined)).flatMap(([centre, radius]) => offsets.map(offset => centre.clone().addScaledVector(offset, radius)));
  const ends = refs.map((ref, k) => ({ref: {kind: ref.kind, index: ref.index}, box: apart ? entityBounds(world, ref) : new T.Box3().setFromPoints([centres[k]])}));
  const pair = apart || (ends.length === 2 && centres[0].distanceTo(centres[1]) > .05);   // two entities: square to the line between them
  return {fill: SHOT_SIZES[shot.size].fill, points, pair, yaw: pair ? pairYaw(world, ...ends) : entityYaw(world, ends[0].ref)};
}

/** What a shot frames: the points to fit, how full, the facing it turns from and the eye height (eye level). */
function framePlan(shot, world) {
  const names = entityNames(world.state), shape = SHOT_SIZES[shot.size], list = [].concat(shot.subject ?? []);
  if (list.some(name => isPart(names, name))) return partPlan(shot, world, names, list);
  const subjects = list.map(name => marksOf(world, names, name)), [first] = subjects;
  const plan = {fill: shape.fill, box: Boolean(shape.box || shape.scene), eyes: first?.eyes.y};
  if (shape.scene) return {...plan, points: corners(sceneBounds(world.rigs, world.animals, world.props)), yaw: first ? entityYaw(world, first.ref) : 0};
  if (shot.size === 'over-the-shoulder') return {...plan, ...shoulderPlan(shot, world, subjects)};
  if (shape.subjects === 2) {   // a two-shot of any size: both subjects' spans, the width fitted too, turned from the pair's front (B-23)
    return {...plan, wide: .8, pair: true, points: subjects.flatMap(m => spanPoints(m, shape.box ? 'full' : shot.size)), yaw: pairYaw(world, ...subjects), eyes: Math.max(...subjects.map(m => m.eyes.y))};
  }
  return {...plan, points: spanPoints(first, shot.size), yaw: entityYaw(world, first.ref)};
}

/** Over the shoulder: from behind subject A's shoulder (its left or right, from the side), at B's head and chest. */
function shoulderPlan(shot, world, [near, far]) {
  const left = SIDES[shot.side].turn > 0, yaw = entityYaw(world, near.ref), outward = V(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(left ? 1 : -1);
  const shoulder = (near.figure ? near[left ? 'leftShoulder' : 'rightShoulder'] : near.headTop).clone();
  const past = shoulder.add(outward.multiplyScalar(.16)).add(V(0, .1, 0)), face = far.eyes;
  return {points: spanPoints(far, 'over-the-shoulder'), along: past.clone().sub(face).normalize(), behind: past.distanceTo(face) + .35};
}

/** The camera's elevation in radians for an angle, looking at target from d away (eye level: from the subject's eyes). */
function elevation(angle, plan, target, d) {
  const height = ANGLES[angle].floor ? FLOOR_EYE : ANGLES[angle].eyes ? plan.eyes ?? target.y : null;
  const wanted = height === null ? ANGLES[angle].elevation * RAD : Math.asin(Math.max(-.97, Math.min(.97, (height - target.y) / d)));
  return Math.max(wanted, Math.asin(Math.max(-.97, Math.min(.97, (LOWEST - target.y) / d))));   // never below the floor
}

/** The unit direction from the target to the camera. */
function directionOf(shot, plan, target, d) {
  if (plan.along) return plan.along.clone();
  const turn = plan.yaw + SIDES[shot.side][plan.pair ? 'pair' : 'turn'] * RAD, up = elevation(shot.angle, plan, target, d);
  return V(Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up));
}

/** A perspective camera at position looking at target, rolled. */
export function aimedCamera(position, target, fov, aspect, roll = 0) {
  const camera = new T.PerspectiveCamera(fov, aspect, .01, 100);
  camera.position.copy(position);
  if (Math.abs(position.x - target.x) + Math.abs(position.z - target.z) < 1e-6) camera.position.z += 1e-4;   // straight down: keep an up
  camera.lookAt(target);
  return rollCamera(camera, roll);
}

/** The picture box of points seen by a camera, in its -1..1 coordinates: {cx, cy, halfX, halfY}. */
export function pictureBox(points, camera) {
  const seen = points.map(p => p.clone().project(camera)), xs = seen.map(p => p.x), ys = seen.map(p => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return {cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, halfX: (x1 - x0) / 2, halfY: (y1 - y0) / 2};
}

/** How far to stand at first: the points' size as if seen square on. */
function firstDistance(plan, fov, aspect) {
  const size = new T.Box3().setFromPoints(plan.points).getSize(V()), across = plan.box || plan.wide ? Math.max(size.x, size.z) / aspect : 0;
  return Math.max(size.y, across) / (2 * plan.fill * Math.tan(fov * RAD / 2)) + (plan.box ? Math.max(size.x, size.z) / 2 : 0);
}

/** Solve a read shot against the built world ({state, rigs, animals, props}) for a picture of [w, h]: the camera's
 * position, target, fov, roll (only when rolled) and projection. */
export function solveShot(shot, world, size) {
  const solved = solveWithLens(shot, world, size, LENSES[shot.lens].fov);
  if (!LOOK_UP.has(shot.angle) || shot.lens !== 'normal' || lookUp(solved) >= FLAT_UP) return solved;
  const closer = solveWithLens(shot, world, size, LENSES.wide.fov);   // B-24: the floor kept a far camera nearly level; closer, with the wide lens, it looks up
  return framesWell(closer, shot, world, size) ? closer : solved;
}

/** Whether a solved camera holds its shot's span centred and inside the picture (a wide box seen close may not). */
function framesWell({position, target, fov}, shot, world, [w, h]) {
  const seen = pictureBox(framePlan(shot, world).points, aimedCamera(V(...position), V(...target), fov, w / h));
  return Math.abs(seen.cx) < CENTRED && Math.abs(seen.cy) < CENTRED && seen.halfX <= 1 && seen.halfY <= 1;
}

/** How many degrees a solved camera looks up at its target (negative: down). */
const lookUp = ({position, target}) => Math.asin((target[1] - position[1]) / Math.hypot(...position.map((value, i) => value - target[i]))) / RAD;

/** Solve a shot with one field of view: the camera's position, target, fov, roll (only when rolled) and projection. */
function solveWithLens(shot, world, [w, h], fov) {
  const plan = framePlan(shot, world), aspect = w / h, roll = shot.angle === 'dutch' ? shot.dutch : 0;
  const target = new T.Box3().setFromPoints(plan.points).getCenter(V()), tan = Math.tan(fov * RAD / 2);
  const square = Math.max(NEAREST, firstDistance(plan, fov, aspect)), near = square * (plan.box ? .25 : .75), far = square * 1.6;   // a tilted span may not pull the camera in or push it off far; a figure's surface (B-27) is seldom as wide as its widest side
  let d = square, camera;
  for (let round = 0; round < 24; round++) {
    camera = aimedCamera(target.clone().addScaledVector(directionOf(shot, plan, target, d), d), target, fov, aspect, roll);
    const seen = pictureBox(plan.points, camera), right = V(1, 0, 0).applyQuaternion(camera.quaternion), up = V(0, 1, 0).applyQuaternion(camera.quaternion);
    target.addScaledVector(right, seen.cx * d * tan * aspect).addScaledVector(up, seen.cy * d * tan);   // centre the span
    if (!ANGLES[shot.angle].overhead || plan.along) d *= Math.max(seen.halfY / plan.fill, plan.box || plan.wide ? seen.halfX / (plan.wide || plan.fill) : 0, .05);   // a pair fills at most `wide` of the width
    d = Math.min(FARTHEST, Math.max(NEAREST, plan.behind ?? 0, Math.min(far, Math.max(near, d))));
    if (ANGLES[shot.angle].floor) d = Math.max(d, (target.y - FLOOR_EYE) / Math.sin(STEEPEST));   // far enough to stand on the floor
  }
  camera = aimedCamera(target.clone().addScaledVector(directionOf(shot, plan, target, d), d), target, fov, aspect, roll);
  const round3 = vector => vector.toArray().map(n => Math.round(Math.max(-30, Math.min(30, n)) * 1000) / 1000);
  return {position: round3(camera.position), target: round3(target), fov, ...(roll ? {roll} : {}), projection: 'perspective'};
}

/** The shot's camera written into a scene's camera entry (keeping the shot and the ortho size), from the built world. */
export function applyShot(state, built) {
  const {shot, orthoScale} = state.camera, solved = solveShot(shot, {state, rigs: built.rigs, animals: built.animals ?? [], props: built.props ?? []}, state.resolution);
  state.camera = {...solved, orthoScale, shot};
  return state.camera;
}

/** The world points a shot fits in its frame (the span's landmarks, or the boxes), for checking a solved camera. */
export const shotPoints = (shot, world) => framePlan(shot, world).points;
