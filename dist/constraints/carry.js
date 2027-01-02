// carry (B-32): `{carry: [a, b]}` is the first figure standing and holding the second off the ground. `how: cradle` (the
// default): the second lies across the first's front, its upper back on the first's left forearm and its knees over the
// right, hips and knees bent, its chest turned up toward the carrier, its near arm round the carrier's neck. `how:
// over_shoulder`: the second hangs over the first's right shoulder, belly on it, trunk down the carrier's back and legs
// down its front, the carrier's right arm round the backs of its thighs. The second's pose comes from the word; its
// place and turn follow the carrier's arms, never the floor. Met when the carried body rests on the carrier (each support
// within 3 cm of touching), the carrier's feet are on the floor and the carried figure's are off it; the line says each.
import * as T from '../vendor/three.module.js';
import {readAsPosed} from './skin-distance.js';
import {armPress, partRest} from './hand-rest.js';
import {reachFigure} from './hands.js';
import {setJoint, toDegrees} from './limbs.js';
import {TRUNK} from './overlap.js';
import {builtOf, entityBounds, entityYaw, figurePoint, jointPoint} from './points.js';
import {groundUnder} from './ground.js';
import {placeOnGround} from './placement.js';
import {armGrid, armOf, layHand} from './lay-hand.js';
import {armFold, foldExcess} from './skin-report.js';
import {LIMIT, overlapBetween, placedBody} from './body-overlap.js';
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

const UPPER_ARMS = new Set(['upperArmL', 'upperArmR']);

/** How deep the carried body goes into the carrier's trunk and upper arms (metres), on their balls. */
function bodyIntoTrunk(world, c) {
  return overlapBetween(placedBody(world, c.b.index), placedBody(world, c.a.index), {theirs: ball => TRUNK.has(ball.segment) || UPPER_ARMS.has(ball.segment)}).depth;
}

/** Slide the carried figure along the carrier's front, within the word's `fit` (metres), to where it presses least into
 * the carrier's trunk (the nearest such place to where it hangs). */
function clearOfTrunk(world, c, [back, forth]) {
  const entry = world.state.figures[c.b.index], {front} = carrierAxes(world, c.a), start = entry.position.slice();
  let best = null;
  for (let shift = back; shift <= forth + 1e-9; shift += 0.015) {
    entry.position = [start[0] + front.x * shift, start[1], start[2] + front.z * shift];
    world.refresh(c.b);
    const depth = Math.max(0, bodyIntoTrunk(world, c) - LIMIT), score = depth * 10 + Math.abs(shift);
    if (!best || score < best.score) best = {score, position: entry.position.slice()};
  }
  entry.position = best.position;
  world.refresh(c.b);
}

/** A word's hand jobs for lay-hand.js: each hand of `who` on `on`, its ways bound to the world. */
function handJobs(world, who, on, list, axes) {
  return list.map(item => ({hand: {...who, point: item.hand}, on, ways: item.ways.map(way => ({segments: way.segments, radius: way.radius,
    from: () => way.from(world, on), way: () => way.way(world, on, axes)}))}));
}

/** Lay the carrier's hands on the carried body (each of the word's holds). */
function holdBody(world, c, shape, only = () => true) {
  for (const job of handJobs(world, c.a, c.b, shape.holds, carrierAxes(world, c.a))) if (only(world, job)) layHand(world, job, HOLD_ELBOWS);
}

/** Whether a hand job's arm goes into the carried body past the one limit. */
const pressing = (world, job) => overlapBetween(placedBody(world, job.hand.index), placedBody(world, job.on.index), {mine: ball => armOf(job.hand.point).includes(ball.segment)}).depth > LIMIT;

/** How deep each support goes into the carrier (metres; negative: the gap): the carried part's skin against the
 * carrier's supporting segments' skin (978-R5-04: the balls called a belly resting 54 mm off the shoulder), the balls
 * on a body without skin (hand-rest.js partRest). */
function supportDepths(world, c) {
  const nearOf = rest => rest.near && {points: rest.near.joints.map(joint => jointPoint(builtOf(world, c.b), joint)), within: rest.near.within};
  return CARRIED[c.how].rests.map(rest => ({name: rest.name, depth: -partRest(world, c.b.index, rest.parts, c.a.index, rest.on, nearOf(rest)) / 1000}));
}

/** How far each support is from resting on the carrier (cm), past touching. */
export const supportGaps = (world, c) => supportDepths(world, c).map(({name, depth}) => ({name, gap: Math.max(0, -depth) * 100}));

/** Raise or lower the carried figure until its deepest support just touches the carrier; a move that leaves it farther
 * off than before (the support beside the carrier, not over it) is taken back. */
function settleOnArms(world, c) {
  readAsPosed(world, [c.a.index]);   // the carrier's arms as they stand (skin-distance.js)
  const entry = world.state.figures[c.b.index], scale = builtOf(world, c.b).actor.scale.x;
  const lift = () => Math.max(...supportDepths(world, c).map(rest => rest.depth));
  for (let pass = 0, now = lift(); pass < 4 && Math.abs(now) >= 0.003; pass++) {
    const was = entry.position.slice();
    entry.position = [was[0], was[1] + now / scale, was[2]];
    world.refresh(c.b);
    const next = lift();
    if (Math.abs(next) >= Math.abs(now)) { entry.position = was; world.refresh(c.b); return; }
    now = next;
  }
}

/** Turn the carried figure about its touching support, along the carrier's front, until its other support comes down
 * onto the carrier too (a body laid on two arms rests on both); then settle it again. */
function restOnBoth(world, c) {
  readAsPosed(world, [c.a.index]);   // the carrier's arms as they stand (skin-distance.js)
  const supports = SUPPORTS[c.how], entry = world.state.figures[c.b.index], rig = builtOf(world, c.b), {front} = carrierAxes(world, c.a);
  if (CARRIED[c.how].rests.length < 2) return;
  for (let pass = 0; pass < 8; pass++) {
    const depths = supportDepths(world, c).map(rest => rest.depth), [touching, other] = depths[0] >= depths[1] ? [0, 1] : [1, 0];
    const drop = depths[touching] - depths[other];
    if (drop < 0.005) return;
    const pivot = supportPoint(world, c.b, supports[touching]), far = supportPoint(world, c.b, supports[other]), arm = far.clone().sub(pivot).setY(0);
    const axis = front.clone().cross(V(0, 1, 0)).multiplyScalar(Math.sign(arm.dot(front.clone().cross(V(0, 1, 0)))) || 1).normalize();
    const turn = new T.Quaternion().setFromAxisAngle(axis.cross(V(0, 1, 0)).normalize(), -Math.atan2(drop, Math.max(0.1, arm.length())));
    setJoint(entry, 'root', toDegrees(turn.multiply(rig.joints.root.getWorldQuaternion(new T.Quaternion()))));
    world.refresh(c.b);
    const moved = supportPoint(world, c.b, supports[touching]).sub(pivot);
    entry.position = [entry.position[0] - moved.x, entry.position[1] - moved.y / rig.actor.scale.x, entry.position[2] - moved.z];
    world.refresh(c.b);
    settleOnArms(world, c);
  }
}

/** Slide the carried figure back along the carrier's front, 1 cm at a time, settling it each time, while its body
 * goes into the carrier's trunk and upper arms past the one limit (a fuller body hanging down a back); the place with
 * the least of that overlap plus its supports' gap is kept. */
function backOff(world, c) {
  readAsPosed(world, [c.a.index]);   // the carrier's arms as they stand (skin-distance.js)
  const entry = world.state.figures[c.b.index], {front} = carrierAxes(world, c.a);
  const score = () => Math.max(0, bodyIntoTrunk(world, c) - LIMIT) + Math.max(0, ...supportDepths(world, c).map(rest => -rest.depth));
  let best = {score: score(), position: entry.position.slice()};
  for (let step = 0; step < 12 && best.score > 0; step++) {
    entry.position = [entry.position[0] - front.x * 0.01, entry.position[1], entry.position[2] - front.z * 0.01];
    world.refresh(c.b);
    settleOnArms(world, c);
    const now = score();
    if (now < best.score - 0.001) best = {score: now, position: entry.position.slice()};
  }
  entry.position = best.position;
  world.refresh(c.b);
}

/** Lay again a hand the body came to rest on, off the skin if need be, and settle the body on what the hand left under
 * it; kept only if the body still rests on its supports (a hand may not take its arm from under the body). */
function relayPressing(world, c, shape) {
  readAsPosed(world, [c.a.index]);   // the carrier's arms as they stand (skin-distance.js)
  const carrier = world.state.figures[c.a.index], joints = structuredClone(carrier.joints), position = world.state.figures[c.b.index].position.slice();
  const resting = () => Math.max(0, ...supportDepths(world, c).map(rest => -rest.depth)), before = resting();
  holdBody(world, c, shape, pressing);
  settleOnArms(world, c);
  if (resting() <= Math.max(before, LIMIT)) return;
  carrier.joints = joints;
  world.state.figures[c.b.index].position = position;
  world.refresh(c.a);
  world.refresh(c.b);
}

/** Carry: the carrier stands on the floor, the carried body takes the word's pose and place, the carrier's hands hold it,
 * the carried body settles onto the arms, and its arm goes round the carrier as the word says. */
export function carryPair(world, c) {
  const shape = CARRIED[c.how];
  const carrier = world.state.figures[c.a.index];
  Object.entries(shape.carrier).forEach(([joint, angles]) => setJoint(carrier, joint, angles));   // the carrier's lean
  world.refresh(c.a);
  placeOnGround(world, {who: c.a, feet: 'any'});
  const axes = carrierAxes(world, c.a);
  for (const arm of shape.arms) reachFigure(world, {elbow: arm.elbow, palm: null, fingers: null}, {...c.a, point: arm.hand}, arm.spot(world, c.a, axes), () => world.refresh(c.a));
  hangCarried(world, c, shape);
  clearOfTrunk(world, c, shape.fit);
  holdBody(world, c, shape);
  settleOnArms(world, c);
  holdBody(world, c, shape);
  settleOnArms(world, c);
  restOnBoth(world, c);
  if (shape.backOff) backOff(world, c);
  settleOnArms(world, c);
  relayPressing(world, c, shape);
  for (const limp of shape.limp) reachFigure(world, {elbow: 'out', palm: null, fingers: null}, {...c.b, point: limp.hand}, limp.at(world, c.b), () => world.refresh(c.b));
  for (const side of shape.hang ?? []) hangArm(world, c, side);
  hugCarrier(world, c);
}

const HANG_PAST = 3;   // what a mm of fold or press past the limit costs, against a metre of hang

/** A carried figure's arm ('L' or 'R') left hanging (978-R6-07: over a shoulder the arms rose and splayed up his back):
 * of a grid of its turns, the one whose wrist hangs lowest under its shoulder with its upper arm clear of its own trunk
 * and the arm clear of the carrier, read on the skin. */
function hangArm(world, c, side) {
  const rig = builtOf(world, c.b), fold = armFold(world.rigs[c.b.index], 'upperArm' + side), limit = LIMIT * 1000 - 1;
  readAsPosed(world, [c.a.index]);
  armGrid(world, c.b, side, () => {
    const past = foldExcess(fold, limit) + Math.max(0, (armPress(world, c.b.index, side, c.a.index) ?? -Infinity) - limit);
    return past * HANG_PAST - (jointPoint(rig, 'shoulder' + side).y - jointPoint(rig, 'wrist' + side).y);
  });
}

/** Hold a carry again after the clearing pass moved the pair (978 round 2): the carried body settled back onto its
 * supports and turned down onto both, the poses kept; the whole carry is not placed afresh. */
export function holdCarry(world, c) {
  settleOnArms(world, c);
  restOnBoth(world, c);
}

/** The carried figure's arm round the carrier, as the word says (again after a kiss has raised it). */
export function hugCarrier(world, c) {
  for (const job of handJobs(world, c.b, c.a, CARRIED[c.how].hugs, carrierAxes(world, c.a))) layHand(world, job);
}

/** How far a carry is from met: the worst support's gap (cm), with the carrier's feet and the carried feet as parts. */
export function carryMiss(world, c) {
  const rests = supportGaps(world, c), names = [c.a, c.b].map(ref => world.state.figures[ref.index].name);
  const standing = Math.abs(entityBounds(world, c.a).min.y - groundUnder(world, c.a)) * 100, lifted = (entityBounds(world, c.b).min.y - groundUnder(world, c.b)) * 100;
  const parts = rests.map(rest => ({text: `${rest.name} ${rest.gap.toFixed(1)} cm`, over: rest.gap > (c.within ?? REST)}));
  parts.push({text: `${names[0]} ${standing.toFixed(1)} cm off the floor`, over: standing > FLOOR}, {text: `${names[1]} ${lifted.toFixed(0)} cm up`, over: lifted < OFF});
  return {miss: Math.max(...rests.map(rest => rest.gap)), unit: 'cm', tolerance: REST, parts};
}

/** The parts a carry brings together, for the clearing pass to hold at 0: each support of the carried body on the
 * carrier parts it rests on: [{a: [figure index, Set of segments], b: [figure index, Set of segments]}]. */
export const carryTouches = (world, c) => CARRIED[c.how].rests.map(rest => ({a: [c.b.index, new Set(rest.parts)], b: [c.a.index, new Set(rest.on)]}));
