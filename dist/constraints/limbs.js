// A figure's limbs and head posed to meet constraints (B-18): reach (a hand or foot to a point) by the two-bone solve
// (two-bone.js), contact (two ends meet), and look_at (neck and head only). Fingers are never touched: a hand keeps the
// turn it had. Every angle written is clamped to the human limits table (dist/joint-limits.js).
import * as T from '../vendor/three.module.js';
import {aimTurn, hingeAngle, limbEnd} from './two-bone.js';
import {clampJoint, HUMAN_LIMITS} from '../joint-limits.js';
import {figurePoint, jointPoint, palmAxes} from './points.js';
import {LIMB_OF} from './figure-points.js';
import {pressAxes} from '../hand-points.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;
export const worldTurn = node => node.getWorldQuaternion(new T.Quaternion());
export const toDegrees = q => new T.Euler().setFromQuaternion(q, 'XYZ').toArray().slice(0, 3).map(angle => angle * DEG);

/** Write a joint's angles, clamped to the human limits. */
export function setJoint(figure, joint, angles) {
  figure.joints[joint] = clampJoint(HUMAN_LIMITS, joint, angles).angles.map(angle => Math.round(angle * 1000) / 1000);
}

/** The way a limb's hinge leans, in its root joint's parent frame: elbows out, down and back; knees forward, or the
 * way `knees` says (B-21: a sagging body's knees fall to one side, a direction in the pelvis's frame). */
export function poleFor(rootJoint, knees = null) {
  const side = /L$/.test(rootJoint) ? 1 : -1;
  if (rootJoint.startsWith('hip')) return knees ? knees.clone() : V(0.1 * side, 0, 1);
  return V(0.7 * side, -0.6, -0.4);
}

/** One pass of the two-bone solve for a figure's limb end toward a world point; `refresh()` re-poses the figure. */
function reachPass(rig, figure, end, target, refresh, knees, pole) {
  const [rootJoint, hingeJoint] = LIMB_OF[end], root = rig.joints[rootJoint], hinge = rig.joints[hingeJoint];
  const start = jointPoint(rig, rootJoint), middle = jointPoint(rig, hingeJoint), tip = figurePoint(rig, end);
  const u = middle.clone().sub(start).applyQuaternion(worldTurn(root).invert());
  const twist = (figure.joints[hingeJoint]?.[1] ?? 0) / DEG;   // the forearm's twist is kept: the hinge bends what it carries
  const f = tip.clone().sub(middle).applyQuaternion(worldTurn(hinge).invert()).applyAxisAngle(V(0, 1, 0), twist);
  const toward = target.clone().sub(start).applyQuaternion(worldTurn(root.parent).invert());
  if (toward.length() < 1e-6) return;
  const range = HUMAN_LIMITS[hingeJoint][0].map(angle => angle / DEG);
  const theta = hingeAngle(u, f, toward.length(), range, (figure.joints[hingeJoint]?.[0] ?? 0) / DEG);
  const turn = aimTurn(limbEnd(u, f, theta), toward, u, pole ?? poleFor(rootJoint, knees));
  setJoint(figure, rootJoint, toDegrees(turn));
  setJoint(figure, hingeJoint, [theta * DEG, twist * DEG, 0]);
  refresh();
}

/** Bring a figure's hand or foot (`end`, a LIMB_OF key) to a world point: two passes, the second correcting what the
 * first's clamping moved; `knees` turns the way a knee bends (poleFor); `pole` (B-25, an elbow or knee word's lean)
 * overrides both. */
export function reachWith(rig, figure, end, target, refresh, knees = null, pole = null) {
  for (let pass = 0; pass < 2; pass++) reachPass(rig, figure, end, target, refresh, knees, pole);
}

/** The head's front and the way to the target, in the world: [front, wanted direction]. */
function lookDirections(rig, target) {
  const front = V(0, 0, 1).applyQuaternion(worldTurn(rig.joints.head));
  return [front, target.clone().sub(figurePoint(rig, 'head')).normalize()];
}

/** The angle (radians) between where a figure's head faces and the way to a world point. */
export function lookError(rig, target) {
  const [front, want] = lookDirections(rig, target);
  return front.angleTo(want);
}

/** Turn a joint by `share` of the world turn `swing`, about its own pivot: local' = parent^-1 swing^share parent local. */
function swingJoint(rig, figure, joint, swing, share) {
  const parent = worldTurn(rig.joints[joint].parent), part = new T.Quaternion().slerp(swing, share);
  const local = rig.joints[joint].quaternion.clone(), turned = parent.clone().invert().multiply(part).multiply(parent).multiply(local);
  setJoint(figure, joint, toDegrees(turned));
}

/** Turn a figure's neck (half) and head (the rest) to look at a world point, a few passes until within a tenth of a
 * degree or the limits stop it. */
export function lookWith(rig, figure, target, refresh) {
  for (let pass = 0; pass < 6; pass++) {
    for (const [joint, share] of [['neck', 0.5], ['head', 1]]) {
      const [front, want] = lookDirections(rig, target);
      if (front.angleTo(want) < 0.002) return;
      swingJoint(rig, figure, joint, new T.Quaternion().setFromUnitVectors(front, want), share);
      refresh();
    }
  }
}

/** A turn that takes the frame (a, b, a x b) onto (c, d, c x d); each pair at right angles. */
function frameTurn(a, b, c, d) {
  const from = new T.Matrix4().makeBasis(a, b, a.clone().cross(b)), to = new T.Matrix4().makeBasis(c, d, c.clone().cross(d));
  return new T.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
}

/** Turn a hand at its wrist so its palm faces `toward` (a world direction) with its fingers as near `up` as that allows;
 * `axes` (wrist frame) are the hand's to turn, else palmAxes's. */
export function turnPalm(rig, figure, side, toward, up, refresh, axes = palmAxes(rig, side)) {
  const {fingers, palm} = axes, normal = toward.clone().normalize();
  const along = up.clone().sub(normal.clone().multiplyScalar(up.dot(normal))).normalize();
  const flatFingers = fingers.clone().sub(palm.clone().multiplyScalar(fingers.dot(palm))).normalize();
  const world = frameTurn(flatFingers, palm, along, normal), elbow = rig.joints['wrist' + side].parent;
  const wanted = worldTurn(elbow).invert().multiply(world), twist = 2 * Math.atan2(wanted.y * Math.sign(wanted.w || 1), Math.abs(wanted.w));   // its turn about the forearm, the short way
  const [x, y] = figure.joints['elbow' + side] ?? [0, 0, 0];
  setJoint(figure, 'elbow' + side, [x, y + twist * DEG, 0]);   // the forearm twists; the wrist bends the rest
  const given = figure.joints['elbow' + side][1] - y;
  setJoint(figure, 'wrist' + side, toDegrees(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -given / DEG).multiply(wanted)));
  refresh();
}

/** Press a figure's two hands together at a point, palm to palm and fingers up (praying hands): the arms bring the
 * palms there, `across` (left hand to right hand, half the gap long) apart either side, and the wrists turn the palms
 * to face each other; `pole` (B-25) leans both elbows one way, mirrored by side (a function of the root joint); `way`
 * (B-27) is where the fingers point in the world, else the chest's up. */
export function pressHands(rig, figure, middle, across, refresh, pole = null, way = null) {
  const up = way ?? V(0, 1, 0).applyQuaternion(worldTurn(rig.joints.chest)), half = across.clone().normalize();
  for (let pass = 0; pass < 3; pass++) {
    turnPalm(rig, figure, 'L', half, up, refresh, pressAxes(rig, 'L') ?? palmAxes(rig, 'L'));   // B-27: heel to fingertip, on a hand
    turnPalm(rig, figure, 'R', half.clone().negate(), up, refresh, pressAxes(rig, 'R') ?? palmAxes(rig, 'R'));   // with finger bones
    reachWith(rig, figure, 'leftHand', middle.clone().sub(across), refresh, null, pole?.('shoulderL'));
    reachWith(rig, figure, 'rightHand', middle.clone().add(across), refresh, null, pole?.('shoulderR'));
  }
}
