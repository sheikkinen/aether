// Two figures placed for a kiss, an embrace or a carry (B-32): turned to face each other (or one behind the other) and
// brought together until their trunks touch, measured the way the overlap lines measure bodies (overlap.js: surface
// points against capsules), so a placement the solve calls touching is one the report calls a touch. Also the body's
// surface along a ray (where a hand lies on a back) and how far a hand is from lying on a trunk.
import * as T from '../vendor/three.module.js';
import {bodyShape, deepest, TRUNK} from './overlap.js';
import {builtOf, entityRoot, entityYaw, figurePoint, jointPoint} from './points.js';
import {placeFacing, shiftEntity} from './placement.js';
import {skinPress, SOFT} from './asked.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const PRESS = 0.01;      // metres: two trunks placed together press this far into each other
export const HAND_HALF = 0.02;  // metres: a flat hand's middle lies this far off the skin it rests on
const NEAR = 0.15, FAR = 0.9;   // metres between the two roots the placement searches
const DENSE = 15000;            // surface points read per body for where a hand lies (the overlap lines read 3000)

/** A figure's body as posed, read densely enough to find its skin under a hand (overlap.js bodyShape). */
export const shapeOf = (world, ref) => bodyShape(builtOf(world, ref), DENSE);

/** A figure's front on the floor, a unit vector. */
export const frontOf = (world, ref) => V(0, 0, 1).applyAxisAngle(V(0, 1, 0), entityYaw(world, ref));

/** How deep the two figures' trunks go into each other (metres; negative: the gap between them). */
export function trunkDepth(world, a, b) {
  const [sa, sb] = [a, b].map(ref => bodyShape(builtOf(world, ref))), trunkPoints = shape => shape.points.filter(p => TRUNK.has(p.segment));
  const trunkCapsules = shape => shape.capsules.filter(capsule => TRUNK.has(capsule.id));
  const inB = deepest(trunkPoints(sa), trunkCapsules(sb)), inA = deepest(trunkPoints(sb), trunkCapsules(sa));
  return Math.max(inB.depth, inA.depth);
}

/** Turn the pair: the first toward the second, the second toward the first (`behind`: away from it, the first at its back). */
export function turnPair(world, a, b, behind = false) {
  placeFacing(world, {who: a, toward: b});
  const from = entityRoot(world, a), at = entityRoot(world, b), away = at.clone().add(at.clone().sub(from).setY(0));
  placeFacing(world, {who: b, toward: behind ? {kind: 'world', at: away.toArray()} : a});
}

/** Move the second figure along the line between the roots until the trunks press PRESS into each other (bisection on
 * the distance; the trunks' depth falls as the distance grows). */
export function closePair(world, a, b, press = PRESS) {
  const line = () => entityRoot(world, b).sub(entityRoot(world, a)).setY(0);
  const way = line().lengthSq() > 1e-8 ? line().normalize() : frontOf(world, a);
  const put = distance => { const now = line(), goal = way.clone().multiplyScalar(distance); shiftEntity(world, b, goal.x - now.x, goal.z - now.z); };
  let [lo, hi] = [NEAR, FAR];
  for (let step = 0; step < 14; step++) {
    const middle = (lo + hi) / 2;
    put(middle);
    if (trunkDepth(world, a, b) > press) lo = middle; else hi = middle;
  }
  put(hi);
}

/** Step the second figure back along the line between the roots, 5 mm at a time, until the two trunks press no deeper
 * under each other's skin than the skin gives (half of SOFT): a body whose capsules sit inside its skin (the mannequin)
 * would otherwise be placed too close. */
export function easePair(world, a, b) {
  const [ra, rb] = [a, b].map(ref => builtOf(world, ref)), trunk = [...TRUNK];
  for (let step = 0; step < 12; step++) {
    if (Math.max(skinPress(ra, rb, trunk), skinPress(rb, ra, trunk)) <= SOFT / 2) return;
    const way = entityRoot(world, b).sub(entityRoot(world, a)).setY(0).normalize().multiplyScalar(0.005);
    shiftEntity(world, b, way.x, way.z);
  }
}

/** Where a body's surface (`shape`, shapeOf) is along a ray from `from` (a world point inside it) out `way`: the surface
 * points of the named segments within `radius` of the ray, the farthest out; null when none lie there. */
export function surfaceAlong(shape, segments, from, way, radius = 0.02) {
  const unit = way.clone().normalize();
  let best = null, reach = 0;
  for (const p of shape.points) {
    if (!segments.has(p.segment)) continue;
    const off = p.at.clone().sub(from), along = off.dot(unit);
    if (along <= reach || off.addScaledVector(unit, -along).length() > radius) continue;
    reach = along; best = p.at.clone();
  }
  return best;
}

/** A point on a figure's trunk axis, a share of the way from one joint to the next (root, spine, chest, neck). */
export function trunkAxis(world, ref, from, to, share) {
  const rig = builtOf(world, ref);
  return jointPoint(rig, from).lerp(jointPoint(rig, to), share);
}

/** A direction in a figure's own floor frame: `side` toward its left (+) or right (-), `front` toward its front. */
export function ownWay(world, ref, side, front, up = 0) {
  const yaw = entityYaw(world, ref);
  return V(side, up, front).applyAxisAngle(V(0, 1, 0), yaw).normalize();
}

/** Where a hand should lie on a body: the surface out along the ray (`radius` wide: a limb's skin is read thinner than a
 * trunk's), moved HAND_HALF further out; null when no surface. */
export function handSpot(world, ref, segments, from, way, radius = 0.02) {
  const surface = surfaceAlong(shapeOf(world, ref), segments, from, way, radius);
  return surface ? surface.addScaledVector(way.clone().normalize(), HAND_HALF) : null;
}

/** How far a hand point is from lying on a body's segments (metres; `shape`, shapeOf): its distance to the surface along
 * the ray from the nearest segment axis point through it, past HAND_HALF either way; Infinity when no surface lies there. */
export function handGap(shape, hand, segments) {
  const line = new T.Line3();
  const axis = shape.capsules.filter(capsule => segments.has(capsule.id))
    .map(capsule => line.set(capsule.a, capsule.b).closestPointToPoint(hand, true, V()))
    .reduce((best, p) => !best || p.distanceTo(hand) < best.distanceTo(hand) ? p : best, null);
  if (!axis) return Infinity;
  const surface = surfaceAlong(shape, segments, axis, hand.clone().sub(axis), 0.03);
  if (!surface) return Infinity;
  return Math.abs(hand.distanceTo(axis) - surface.distanceTo(axis) - HAND_HALF);
}

/** A figure's named point, for the pair words. */
export const pointOf = (world, ref, name) => figurePoint(builtOf(world, ref), name);
