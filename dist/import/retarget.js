// Turn a posed skeleton from another tool (bvh.js, gltf.js) into Aether joint angles (brief 948).
// Each Aether bone is aimed along its source bone; a bent elbow or knee takes its turn about the limb from the bend,
// a straight one from the source bone's own turn since its rest pose, so the file's rest pose (T, A or arms down) does
// not matter. The figure is turned to face front (+Z) and stood on the floor unless it is in the air.
import * as T from '../vendor/three.module.js';
import {JOINTS} from '../rig.js';
import {createCharacterRig} from '../characters.js';
import {resolvePoints} from './bone-maps.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0), FRONT = V(0, 0, 1);
const FOOT = V(0, -0.055, 0.19).normalize();      // Aether's ankle to toes at rest
const NEEDED = ['pelvis', 'neck', 'head', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR',
  'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR'];
const LEG = 0.82;                                 // Aether's hip to ankle
const BENT = 0.1;                                 // sine of the bend above which a hinge takes its turn from the bend

/** A turn whose Y axis is y and whose Z axis lies toward zHint (or fallback when zHint is along y). */
function frameYZ(y, zHint, fallback = FRONT) {
  const yn = y.clone().normalize();
  let z = zHint.clone().addScaledVector(yn, -yn.dot(zHint));
  if (z.lengthSq() < 1e-6) z = fallback.clone().addScaledVector(yn, -yn.dot(fallback));
  if (z.lengthSq() < 1e-6) z = V(1, 0, 0).addScaledVector(yn, -yn.x);
  z.normalize();
  return new T.Matrix4().makeBasis(yn.clone().cross(z), yn, z);
}

/** A turn whose Y axis is y and whose X axis lies toward xHint. */
function frameYX(y, xHint) {
  const yn = y.clone().normalize();
  const x = xHint.clone().addScaledVector(yn, -yn.dot(xHint)).normalize();
  return new T.Matrix4().makeBasis(x, yn, x.clone().cross(yn));
}

const axis = (frame, k) => V().setFromMatrixColumn(frame, k);

/** The turn about the vertical that faces a figure front: its hip line along +X, or, when the hips stand on end (lying
 * on a side), its chest toward +Z. */
function frontTurn(hips, up) {
  if (Math.hypot(hips.x, hips.z) > 0.5 * hips.length()) return new T.Quaternion().setFromAxisAngle(UP, Math.atan2(hips.z, hips.x));
  const facing = hips.clone().cross(up);
  return new T.Quaternion().setFromAxisAngle(UP, -Math.atan2(facing.x, facing.z));
}

// A point whose bone sits on a neighbouring point's (CMU's top spine bone on its neck, its finger base on its wrist)
// has no direction: the next candidate bone is taken, or the point is done without.
const NEIGHBOURS = {chest: ['neck', 'pelvis'], spine: ['chest', 'pelvis'], headEnd: ['head'],
  handEndL: ['wristL'], handEndR: ['wristR'], toeL: ['ankleL'], toeR: ['ankleR']};

/** Keep only points that stand apart from their neighbours (changes names in place). */
function separatePoints(skeleton, names, candidates) {
  const at = bone => skeleton.bones.get(bone).pos;
  const legs = names.hipL && names.ankleL ? at(names.hipL).distanceTo(at(names.ankleL)) : 1;
  for (const [point, near] of Object.entries(NEIGHBOURS)) {
    if (!names[point]) continue;
    const apart = bone => near.every(other => !names[other] || (names[other] !== bone && at(names[other]).distanceTo(at(bone)) > 0.03 * legs));
    const bone = candidates[point].find(apart);
    if (bone) names[point] = bone; else delete names[point];
  }
}

/** The source points in Aether's world: up is +Y, facing front unless keepHeading. */
function sourcePoints(skeleton, options) {
  const {profile, points: names, candidates} = resolvePoints([...skeleton.bones.keys()], options.map);
  separatePoints(skeleton, names, candidates);
  const missing = NEEDED.filter(point => !names[point]);
  if (missing.length) throw Error(`The skeleton (read as ${profile}) has no bone for ${missing.join(', ')}; give a bone map`);
  const upright = options.up === 'z' ? new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2) : new T.Quaternion();
  const bone = point => skeleton.bones.get(names[point]);
  const pos = point => names[point] && bone(point).pos.clone().applyQuaternion(upright);
  const restPos = point => names[point] && bone(point).restPos?.clone().applyQuaternion(upright);
  const heading = options.keepHeading ? new T.Quaternion() : frontTurn(pos('hipL').sub(pos('hipR')), pos('neck').sub(pos('pelvis')));
  const turn = upright.clone().premultiply(heading);
  const at = point => names[point] && pos(point).applyQuaternion(heading);
  // the rest pose is turned to face front too, so a file whose rest figure faces another way keeps its twists
  const restUpright = restPos('neck') ? upright.clone().premultiply(frontTurn(restPos('hipL').sub(restPos('hipR')), restPos('neck').sub(restPos('pelvis'))))
    : upright;
  /** The source bone's turn since its rest pose, carried onto Aether's rest direction of the same bone. */
  const carried = (point, aetherRest, restEnd) => {
    const b = names[point] && bone(point), end = restPos(restEnd);
    if (!b?.restTurn || !end) return null;
    const sourceRest = end.sub(restPos(point)).applyQuaternion(restUpright.clone().multiply(upright.clone().invert())).normalize();
    const since = b.turn.clone().multiply(b.restTurn.clone().invert());
    const moved = turn.clone().multiply(since).multiply(restUpright.clone().invert());
    return new T.Matrix4().makeRotationFromQuaternion(moved.multiply(new T.Quaternion().setFromUnitVectors(aetherRest, sourceRest)));
  };
  return {profile, names, at, carried};
}

/** World turns of Aether's joints that put each bone along the source's. */
function aimJoints({at, carried}) {
  const has = point => !!at(point);
  const world = {};
  const hips = at('hipL').sub(at('hipR'));
  const shoulders = at('shoulderL').sub(at('shoulderR'));
  // fresh vectors each time: three's sub() changes the vector it is called on
  const lower = () => at(has('spine') ? 'spine' : 'pelvis'), chest = () => at(has('chest') ? 'chest' : 'neck');
  world.root = frameYX(at(has('spine') ? 'spine' : has('chest') ? 'chest' : 'neck').sub(at('pelvis')), hips);
  world.spine = frameYX(chest().sub(lower()), hips.clone().normalize().add(shoulders.clone().normalize()));
  world.chest = frameYX(at('neck').sub(has('chest') ? chest() : lower()), shoulders);
  world.neck = frameYZ(at('head').sub(at('neck')), axis(world.chest, 2));
  const headUp = has('headEnd') ? at('headEnd').sub(at('head')) : axis(world.neck, 1);
  const headTurn = carried('head', UP, 'headEnd');
  world.head = has('eyeL') && has('eyeR') ? frameYX(headUp, at('eyeL').sub(at('eyeR')))
    : frameYZ(headUp, headTurn ? axis(headTurn, 2) : axis(world.neck, 2));
  for (const side of ['L', 'R']) {
    aimLimb(world, {at, carried}, ['shoulder' + side, 'elbow' + side, 'wrist' + side, 'handEnd' + side], -1, world.chest);
    aimLimb(world, {at, carried}, ['hip' + side, 'knee' + side, 'ankle' + side, 'toe' + side], 1, world.root);
  }
  return world;
}

/** One arm or leg: the upper joint aimed at the middle one, the hinge bent about X, the end joint aimed at its end
 * point. bendSign is -1 for an elbow (bends forward) and 1 for a knee (bends back). */
function aimLimb(world, {at, carried}, [top, middle, end, tip], bendSign, parent) {
  const upper = at(middle).sub(at(top)), lowerBone = at(end).sub(at(middle));
  const along = upper.clone().normalize();
  const across = lowerBone.clone().addScaledVector(along, -along.dot(lowerBone));
  const own = carried(top, DOWN, middle);
  const zHint = across.length() > BENT * lowerBone.length() ? across.multiplyScalar(-bendSign)
    : own ? axis(own, 2) : axis(parent, 2);
  world[top] = frameYZ(upper.clone().negate(), zHint, axis(parent, 2));
  // the shortest turn from the upper bone onto the lower: a pure hinge (X) when the bend is in the limb's plane
  world[middle] = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(along, lowerBone.clone().normalize()))
    .multiply(world[top]);
  const isFoot = end.startsWith('ankle');
  // a hand or foot starts from its own turn in the file (or the joint above it) and is then aimed at its tip: the tip
  // may hang from a bone of its own (CMU's finger base), so the turn alone need not point at it
  const start = carried(end, isFoot ? FOOT : DOWN, tip) ?? world[middle].clone();
  if (!at(tip)) { world[end] = start; return; }
  const rest = (isFoot ? FOOT : DOWN).clone().transformDirection(start);
  world[end] = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(rest, at(tip).sub(at(end)).normalize()))
    .multiply(start);
}

/** Local XYZ angles in degrees from world turns, parent by parent. */
function localAngles(world) {
  const joints = {};
  for (const [id, , parent] of JOINTS) {
    if (!world[id]) { joints[id] = [0, 0, 0]; continue; }
    const local = parent ? world[parent].clone().transpose().multiply(world[id]) : world[id];
    const euler = new T.Euler().setFromRotationMatrix(local, 'XYZ');
    joints[id] = [euler.x, euler.y, euler.z].map(a => Math.round(T.MathUtils.radToDeg(a) * 10) / 10 + 0);
  }
  return joints;
}

/** The root height that puts Aether's lowest joint as high as the source's (scaled), then, if the body comes within
 * 3 cm of the floor or through it, stands its lowest part on the floor. */
function standHeight(joints, source, scale, character = 'angel') {
  let rig;
  try { rig = createCharacterRig(character); } catch { rig = createCharacterRig('angel'); }   // a body whose model file is not loaded: every figure shares the Angel's root height
  rig.apply({rootY: 0, joints, halo: false});
  const shared = Object.keys(source.names).filter(point => rig.joints[point === 'pelvis' ? 'root' : point]);
  const unit = rig.actor.scale.y;      // characters scale about the floor; rootY is in the Angel's units
  const jointY = point => rig.joints[point === 'pelvis' ? 'root' : point].getWorldPosition(V()).y / unit;
  let rootY = Math.min(...shared.map(point => source.at(point).y * scale)) - Math.min(...shared.map(jointY));
  rig.actor.updateMatrixWorld(true);
  let lowest = Infinity;
  const point = V();
  rig.actor.traverseVisible(part => {   // the body itself: no clothing, gown or wings
    if (!part.isMesh || part === rig.robe || [part.material].flat().some(m => m.userData?.clothing)) return;
    for (let owner = part.parent; owner; owner = owner.parent) if (/^wing/.test(owner.name)) return;
    const positions = part.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) lowest = Math.min(lowest, point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld).y);
  });
  lowest /= unit;
  if (lowest + rootY < 0.03) rootY = -lowest;
  return Math.round(rootY * 1000) / 1000;
}

/** Aether's pose from a posed skeleton. options: map (a profile name or a {point: [names]} map), up ('y' or 'z'),
 * keepHeading, character (whose body stands on the floor; the armoured mannequin by default). Gives rootY, joints, the skeleton profile used, the scale from the source to Aether and the source's points (places,
 * faced front and scaled). */
export function importPose(skeleton, options = {}) {
  const source = sourcePoints(skeleton, options);
  const world = aimJoints(source);
  const joints = localAngles(world);
  const legs = ['L', 'R'].map(s => source.at('hip' + s).distanceTo(source.at('knee' + s)) + source.at('knee' + s).distanceTo(source.at('ankle' + s)));
  const scale = LEG / ((legs[0] + legs[1]) / 2);
  // the source's points faced front and scaled to Aether, for checking an import against its file
  const places = Object.fromEntries(Object.keys(source.names).map(point => [point, source.at(point).multiplyScalar(scale)]));
  return {rootY: standHeight(joints, source, scale, options.character), joints, profile: source.profile, scale, places};
}
