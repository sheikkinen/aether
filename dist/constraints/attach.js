// Attach (B-20): a figure's wrist, ankle, sole, hand or foot fixed to a point, as the point's kind says: a pin (a nail
// through the wrist) or a grip (a hand closed on a bar) brings the part there by its limb and, for a pinned hand, lays
// the palm out from the surface, the back of the hand on the wood; a rest (a footrest, a seat) lays a sole flat on the surface and lifts a part that
// went below it. Parts listed together sit side by side across the point, `gap` apart, left parts on the figure's left.
// The body itself is placed first, from all of a figure's attaches at once (settle.js).
import * as T from '../vendor/three.module.js';
import {builtOf, facingIn, figurePoint, jointPoint, pointIn} from './points.js';
import {reachWith, setJoint, toDegrees, turnPalm, worldTurn} from './limbs.js';
import {entryOf} from './placement.js';
import {LIMB_OF} from './figure-points.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const CM = 100;
const SPREAD = 0.1;   // a resting part may sit this far from its point across the surface (a footrest is wider than a sole)

/** The way an attach's point faces in the world: the prop point's facing, else up. */
export const facingOf = (world, c) => facingIn(world, c.to) ?? V(0, 1, 0);

/** The line across a point that listed parts are spread along: the figure's left when it faces out of the surface. */
function acrossOf(world, c, facing) {
  if (Math.abs(facing.y) < 0.9) return V(0, 1, 0).cross(facing).normalize();
  if (c.to.kind !== 'prop') return V(1, 0, 0);
  return V(1, 0, 0).applyQuaternion(builtOf(world, c.to).actor.getWorldQuaternion(new T.Quaternion())).setY(0).normalize();
}

const sideOf = part => part.point.startsWith('left') || /L$/.test(part.point) ? 1 : part.point.startsWith('right') || /R$/.test(part.point) ? -1 : 0;

/** Where each part of an attach goes, in the world, in the order the parts are listed. */
export function spotsOf(world, c) {
  const base = pointIn(world, c.to, c.offset);
  if (c.parts.length === 1) return [base];
  const across = acrossOf(world, c, facingOf(world, c)), order = c.parts.map((part, i) => [i, sideOf(part)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const spots = [];
  order.forEach(([i], k) => { spots[i] = base.clone().add(across.clone().multiplyScalar(((c.parts.length - 1) / 2 - k) * c.gap)); });
  return spots;
}

/** How far an attach is from met, cm: the worst part's distance to its spot; a rest's, its height off the surface (or
 * how far it slid off it). */
export function attachMiss(world, c) {
  const spots = spotsOf(world, c), facing = facingOf(world, c);
  return Math.max(...c.parts.map((part, i) => {
    const off = figurePoint(builtOf(world, part), part.point).sub(spots[i]);
    if (c.how !== 'rest') return off.length() * CM;
    const height = off.dot(facing), across = off.clone().sub(facing.clone().multiplyScalar(height)).length();
    return Math.max(Math.abs(height), across - SPREAD) * CM;
  }));
}

const isHand = point => /Hand|Wrist/.test(point);
const isFoot = point => /Foot|Sole|Ankle/.test(point);
const sideLetter = point => point.startsWith('left') ? 'L' : 'R';

/** Turn a pinned hand's palm the way the surface faces (out from the wood, the back of the hand on it, as a nailed hand
 * is painted), fingers running on from the forearm. */
function layPalm(world, part, facing) {
  const rig = builtOf(world, part), side = sideLetter(part.point), refresh = () => world.refresh(part);
  const along = jointPoint(rig, 'wrist' + side).sub(jointPoint(rig, 'elbow' + side)).normalize();
  turnPalm(rig, entryOf(world, part), side, facing, along, refresh);
}

/** Lay a foot's sole flat on a surface facing `up`, its toes kept pointing the way the figure faces. */
export function laySole(world, part, up) {
  const rig = builtOf(world, part), side = sideLetter(part.point), ankle = rig.joints['ankle' + side];
  const front = V(0, 0, 1).applyQuaternion(worldTurn(rig.joints.root)), toes = front.sub(up.clone().multiplyScalar(front.dot(up)));
  if (toes.lengthSq() < 1e-8) return;
  toes.normalize();
  const basis = new T.Matrix4().makeBasis(up.clone().cross(toes), up, toes), wanted = new T.Quaternion().setFromRotationMatrix(basis);
  setJoint(entryOf(world, part), 'ankle' + side, toDegrees(worldTurn(ankle.parent).invert().multiply(wanted)));
  world.refresh(part);
}

/** Meet a pin or grip: each part brought to its spot by its limb; a pinned hand's palm laid on the wood, then reached again. */
export function attachParts(world, c) {
  const spots = spotsOf(world, c), facing = facingIn(world, c.to), reach = () => c.parts.forEach((part, i) =>
    reachWith(builtOf(world, part), entryOf(world, part), part.point, spots[i], () => world.refresh(part), world.knees?.get(part.index)));
  reach();
  if (!facing || c.how === 'grip') return;
  c.parts.filter(part => isHand(part.point)).forEach(part => layPalm(world, part, facing));
  reach();
}

/** Meet a rest: soles laid flat on the surface, and a part below the surface or off it brought onto its spot. */
export function restParts(world, c) {
  const facing = facingOf(world, c), spots = spotsOf(world, c);
  c.parts.filter(part => isFoot(part.point)).forEach(part => laySole(world, part, facing));
  c.parts.forEach((part, i) => {
    const off = figurePoint(builtOf(world, part), part.point).sub(spots[i]), height = off.dot(facing);
    const across = off.clone().sub(facing.clone().multiplyScalar(height)).length();
    if (height >= 0 && height * CM <= (c.within ?? 2) && across <= SPREAD) return;
    reachWith(builtOf(world, part), entryOf(world, part), part.point, spots[i], () => world.refresh(part), world.knees?.get(part.index));
  });
}

/** The limb a part is moved by: [root joint, hinge joint, end joint]. */
export const limbOf = part => LIMB_OF[part.point];
