// carry (B-32): `{carry: [a, b]}` is the first figure standing and holding the second off the ground. `how: cradle` (the
// default): the second lies across the first's front, its upper back on the first's left forearm and its knees over the
// right, hips and knees bent, its chest turned up toward the carrier, its near arm round the carrier's neck. `how:
// over_shoulder`: the second hangs over the first's right shoulder, belly on it, trunk down the carrier's back and legs
// down its front, the carrier's right arm round the backs of its thighs. The second's pose comes from the word; its
// place and turn follow the carrier's arms, never the floor. Met when the carried body rests on the carrier (each support
// within 3 cm of touching), the carrier's feet are on the floor and the carried figure's are off it; the line says each.
import * as T from '../vendor/three.module.js';
import {reachFigure} from './hands.js';
import {setJoint, toDegrees} from './limbs.js';
import {builtOf, entityBounds, entityYaw, figurePoint, jointPoint} from './points.js';
import {groundUnder} from './ground.js';
import {placeOnGround} from './placement.js';
import {armOf, layHand} from './lay-hand.js';
import {LIMIT as SOFT} from './skin-distance.js';   // B-35: one limit for every part
import {pressInto, restDepth} from './skin-contact.js';
import {settleCarried} from './carry-settle.js';
import {CARRIED, SUPPORTS} from './carry-shapes.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const HOLD_ELBOWS = ['down', null, 'out', 'back'];
const REST = 3;      // cm: a support this near touching holds the body
const FLOOR = 2;     // cm: the carrier's lowest point this near the floor stands on it
const OFF = 5;       // cm: the carried figure's lowest point at least this far above the floor is off it

/** The carrier's own axes in the world: its left, up and front. */
function carrierAxes(world, ref) {
  const yaw = entityYaw(world, ref);
  return {left: V(1, 0, 0).applyAxisAngle(V(0, 1, 0), yaw), up: V(0, 1, 0), front: V(0, 0, 1).applyAxisAngle(V(0, 1, 0), yaw)};
}

/** A turn taking the frame (u, w) onto (p, q): u onto p, w's part square to u onto q's square to p. */
function frameTurn(u, w, p, q) {
  const basis = (x, y) => { const a = x.clone().normalize(), b = y.clone().sub(a.clone().multiplyScalar(y.dot(a))).normalize(); return new T.Matrix4().makeBasis(a, b, a.clone().cross(b)); };
  return new T.Quaternion().setFromRotationMatrix(basis(p, q).multiply(basis(u, w).transpose()));
}

/** A carried figure's support point in the world: a joint's point, or two joints' middle. */
function supportPoint(world, ref, support) {
  const rig = builtOf(world, ref);
  return support.joints.map(joint => jointPoint(rig, joint)).reduce((sum, p) => sum.add(p), V()).divideScalar(support.joints.length);
}

/** Turn and place the carried figure so its two supports run the way the word says in the carrier's frame, the first
 * at the carrier's spot for it; its body takes the word's pose first. */
function hangCarried(world, c, shape) {
  const entry = world.state.figures[c.b.index], rig = builtOf(world, c.b), axes = carrierAxes(world, c.a), refresh = () => world.refresh(c.b);
  entry.joints = Object.fromEntries(Object.entries(entry.joints).map(([joint]) => [joint, [0, 0, 0]]));
  Object.entries(shape.joints).forEach(([joint, angles]) => setJoint(entry, joint, angles));
  refresh();
  const [first, second] = SUPPORTS[c.how].map(support => supportPoint(world, c.b, support));
  const front = V(0, 0, 1).applyQuaternion(rig.joints.root.getWorldQuaternion(new T.Quaternion()));
  const along = shape.along(world, c.a, axes), facing = shape.facing(axes), turn = frameTurn(second.clone().sub(first), front, along, facing);
  setJoint(entry, 'root', toDegrees(turn.multiply(rig.joints.root.getWorldQuaternion(new T.Quaternion()))));
  refresh();
  const at = supportPoint(world, c.b, SUPPORTS[c.how][0]), goal = shape.first(world, c.a, axes), scale = rig.actor.scale.x;
  entry.position = [entry.position[0] + goal.x - at.x, entry.position[1] + (goal.y - at.y) / scale, entry.position[2] + goal.z - at.z];
  refresh();
}

/** A word's hand jobs for lay-hand.js: each hand of `who` on `on`, its ways bound to the world. */
function handJobs(world, who, on, list, axes) {
  return list.map(item => ({hand: {...who, point: item.hand}, on, ways: item.ways.map(way => ({segments: way.segments, radius: way.radius,
    from: () => way.from(world, on), way: () => way.way(world, on, axes)}))}));
}

/** Lay the carrier's hands on the carried body (each of the word's holds). Before the body is settled onto the arms
 * (`settles`), an arm in the carried body is not held against a try: the body is lifted onto it next. */
function holdBody(world, c, shape, only = () => true, settles = true) {
  for (const job of handJobs(world, c.a, c.b, shape.holds, carrierAxes(world, c.a))) if (only(world, job)) layHand(world, {...job, settles}, HOLD_ELBOWS);
}

/** Whether a hand job's arm presses under the carried body's skin past its give. */
const pressing = (world, job) => pressInto(builtOf(world, job.hand), builtOf(world, job.on), new Set(armOf(job.hand.point))).depth > SOFT / 2;

const SUPPORT_READ = 0.16;   // metres: how far off the carrier a support's gap is read exactly

/** How near each support comes to resting on the carrier (metres; negative: the gap; skin-contact.js restDepth). */
function supportDepths(world, c) {
  const [carrier, carried] = [c.a, c.b].map(ref => builtOf(world, ref));
  return CARRIED[c.how].rests.map(rest => ({name: rest.name, depth: restDepth(carried, carrier, new Set(rest.parts), new Set(rest.on), SUPPORT_READ)}));
}

/** How far each support is from resting on the carrier (cm), past touching. */
export const supportGaps = (world, c) => supportDepths(world, c).map(({name, depth}) => ({name, gap: Math.max(0, -depth) * 100}));

/** Carry: the carrier stands on the floor, the carried body takes the word's pose and place, the carrier's hands hold it,
 * the carried body settles onto the arms (one search, carry-settle.js), and its arm goes round the carrier as the word says. */
export function carryPair(world, c) {
  const shape = CARRIED[c.how];
  const carrier = world.state.figures[c.a.index];
  Object.entries(shape.carrier).forEach(([joint, angles]) => setJoint(carrier, joint, angles));   // the carrier's lean
  world.refresh(c.a);
  placeOnGround(world, {who: c.a, feet: 'any'});
  const axes = carrierAxes(world, c.a);
  for (const arm of shape.arms) reachFigure(world, {elbow: arm.elbow, palm: null, fingers: null}, {...c.a, point: arm.hand}, arm.spot(world, c.a, axes), () => world.refresh(c.a));
  hangCarried(world, c, shape);
  holdBody(world, c, shape);
  settleCarried(world, c, carrierAxes(world, c.a), supportDepths);   // B-35: one search on the real skin
  holdBody(world, c, shape, pressing, false);   // a hand the body came to rest on is laid again, off the skin if need be
  for (const limp of shape.limp) reachFigure(world, {elbow: 'out', palm: null, fingers: null}, {...c.b, point: limp.hand}, limp.at(world, c.b), () => world.refresh(c.b));
  hugCarrier(world, c);
}

/** The carried figure's arm round the carrier, as the word says (again after a kiss has raised it). */
export function hugCarrier(world, c) {
  for (const job of handJobs(world, c.b, c.a, CARRIED[c.how].hugs, carrierAxes(world, c.a))) layHand(world, job);
}

/** How far a carry is from met: the worst support's gap (cm), with the carrier's feet and the carried feet as parts. */
export function carryMiss(world, c) {
  const rests = supportGaps(world, c), names = [c.a, c.b].map(ref => world.state.figures[ref.index].name);
  const standing = Math.abs(entityBounds(world, c.a).min.y - groundUnder(world, c.a)) * 100, lifted = (entityBounds(world, c.b).min.y - groundUnder(world, c.b)) * 100;
  const parts = rests.map(rest => ({text: `${rest.name} ${rest.gap.toFixed(1)} cm`, over: rest.gap > (c.within ?? REST), pull: rest.gap / (c.within ?? REST)}));   // pull: B-36
  parts.push({text: `${names[0]} ${standing.toFixed(1)} cm off the floor`, over: standing > FLOOR, pull: standing / FLOOR},
    {text: `${names[1]} ${lifted.toFixed(0)} cm up`, over: lifted < OFF, pull: Math.max(0, OFF - lifted) / OFF});
  return {miss: Math.max(...rests.map(rest => rest.gap)), unit: 'cm', tolerance: REST, parts};
}
