// Two figures placed for a kiss, an embrace or a carry (B-32): turned to face each other (or one behind the other) and
// brought together until their skins touch (B-35: read on the real skin, skin-contact.js). Also the skin along a ray
// (where a hand lies on a back) and how far a hand is from lying on a body.
import * as T from '../vendor/three.module.js';
import {builtOf, entityRoot, entityYaw, figurePoint, jointPoint} from './points.js';
import {placeFacing, shiftEntity} from './placement.js';
import {gapOff, skinAlong, trunksInto} from './skin-contact.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const PRESS = 0;         // metres: two trunks placed together meet at the skin (B-35: nothing presses in)
export const HAND_HALF = 0.02;  // metres: a flat hand's middle lies this far off the skin it rests on
const NEAR = 0.15, FAR = 0.9;   // metres between the two roots the placement searches

/** A figure's body as posed, for the skin questions (skin-contact.js reads and keeps its skin). */
export const shapeOf = (world, ref) => builtOf(world, ref);

/** A figure's front on the floor, a unit vector. */
export const frontOf = (world, ref) => V(0, 0, 1).applyAxisAngle(V(0, 1, 0), entityYaw(world, ref));

/** How deep the two figures' trunks go into each other's skin (metres; negative: the gap between them, at most 5 cm). */
export const trunkDepth = (world, a, b) => trunksInto(builtOf(world, a), builtOf(world, b));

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

/** Where a body's skin is along a ray from `from` (a point inside it) out `way`; null when none lies there. */
export const surfaceAlong = (rig, from, way) => skinAlong(rig, from, way);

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

/** Where a hand should lie on a body: its skin out along the ray, moved HAND_HALF further out; null when no skin. */
export function handSpot(world, ref, from, way) {
  const surface = skinAlong(builtOf(world, ref), from, way);
  return surface ? surface.addScaledVector(way.clone().normalize(), HAND_HALF) : null;
}

/** How far a hand point is from lying on a body (metres; `rig`, shapeOf): its distance off the skin, past HAND_HALF
 * either way. */
export const handGap = (rig, hand) => Math.abs(gapOff(rig, hand) - HAND_HALF);

/** A figure's named point, for the pair words. */
export const pointOf = (world, ref, name) => figurePoint(builtOf(world, ref), name);
