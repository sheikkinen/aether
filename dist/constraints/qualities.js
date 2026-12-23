// Pose qualities (B-21): sag, twist, arch and slump, each a relation with a strength 0-1, met after the limbs are solved
// and before the heads turn and the final stand on the ground. They are spread over the joints the figure already has
// (spine, chest, neck, head, and for a free figure its legs), within the joint-limit tables: no new bones, and fingers
// stay as they are. A held figure is settled again on its attaches afterwards and every attach is met again, so a
// quality never breaks a pin, grip or rest; a stronger quality that would is tried weaker (solve.js keeps the first
// that leaves the met constraints met).
//   sag    gravity on a held or resting body: a held body hangs lower on straighter arms (its knees yield to its
//          pinned feet) and its head drops; with a side, its knees fall to that side (readable from the front, where
//          a forward knee bend is not). A free body
//          bends its knees and hips and its head drops.
//   twist  the chest turns against the hips about the spine, to the figure's left or right.
//   arch   the back bends backward, the chest forward.
//   slump  the spine and neck fold forward, the shoulders round.
// On a held body the arms hold the chest where it is, so a trunk quality turns the hips under it instead: a nailed
// thief's twist turns his hips and legs away, his arch pushes his belly out from the wood.
import * as T from '../vendor/three.module.js';
import {builtOf, figurePoint, jointPoint} from './points.js';
import {entryOf} from './placement.js';
import {setJoint, toDegrees, worldTurn} from './limbs.js';
import {entityBounds} from './points.js';
import {attachParts, limbOf} from './attach.js';
import {holdsByFigure, resettle, STRAIGHT} from './settle.js';

export const QUALITIES = Object.freeze(['sag', 'twist', 'arch', 'slump']);
const TWIST = 50;      // degrees the chest turns against the hips at strength 1
const ARCH = 36;       // degrees the trunk bends backward at strength 1
const SLUMP = 44;      // degrees the trunk folds forward at strength 1
const HANG = 0.995;    // a held limb's stretch at sag 1 (settle's own is 0.97: the elbows bent, a shallow U)
const KNEE = 30;       // degrees a free body's knees yield at sag 1; its hips take half
const HEAD = [18, 22]; // degrees the neck and head drop at sag 1 (a look_at met later turns them again)
const KNEES_SIDE = 0.9; // how far toward the side the knees point at sag 1 (0 forward, 1 straight out)
const round = n => Math.round(n * 1000) / 1000;

/** Each quality's share of its turn on the spine and chest, and the axis it turns (0 X: forward, 1 Y: to the left). */
const TRUNK = {twist: {axis: 1, total: TWIST}, arch: {axis: 0, total: -ARCH}, slump: {axis: 0, total: SLUMP}};

/** The figure a quality acts on, and its signed strength (a right twist turns the other way). */
const amountOf = c => c.strength * (c.side === 'right' ? -1 : 1);

/** The limb stretch a figure's sag asks for (settle's 0.97 when it has none). */
export function stretchOf(list, index) {
  const sag = list.find(c => c.kind === 'sag' && c.who.index === index);
  return sag ? STRAIGHT + (HANG - STRAIGHT) * sag.strength : STRAIGHT;
}

/** Set one axis of a joint, the other two kept. */
function setAxis(figure, joint, axis, angle) {
  const angles = (figure.joints[joint] ?? [0, 0, 0]).slice();
  angles[axis] = angle;
  setJoint(figure, joint, angles);
}

/** Drop the head: the neck and head bend forward at least this far. */
function dropHead(figure, share) {
  setAxis(figure, 'neck', 0, Math.max(figure.joints.neck?.[0] ?? 0, HEAD[0] * share));
  setAxis(figure, 'head', 0, Math.max(figure.joints.head?.[0] ?? 0, HEAD[1] * share));
}

/** A free body's sag: the knees bend, the hips take half, the ankles keep the soles flat, and the body comes down so
 * its lowest point stays where it was. */
function sagFree(world, ref, figure, strength) {
  const before = entityBounds(world, ref).min.y, knee = KNEE * strength;
  for (const side of ['L', 'R']) {
    setAxis(figure, 'hip' + side, 0, (figure.joints['hip' + side]?.[0] ?? 0) - knee / 2);
    setAxis(figure, 'knee' + side, 0, (figure.joints['knee' + side]?.[0] ?? 0) + knee);
    setAxis(figure, 'ankle' + side, 0, (figure.joints['ankle' + side]?.[0] ?? 0) - knee / 2);
  }
  world.refresh(ref);
  const scale = builtOf(world, ref).actor.scale.x, drop = (entityBounds(world, ref).min.y - before) / scale;
  figure.position = [figure.position[0], round(Math.max(0, figure.position[1] - drop)), figure.position[2]];
  world.refresh(ref);
}

/** The world turns of a held figure's resting feet, to lay them back as they were once its legs moved. */
function restingFeet(world, list, index) {
  const rig = builtOf(world, {kind: 'figure', index});
  return list.filter(c => c.kind === 'attach' && c.how === 'rest' && c.parts[0].index === index).flatMap(c => c.parts)
    .filter(part => /Sole|Foot|Ankle/.test(part.point)).map(part => {
      const joint = 'ankle' + (part.point.startsWith('left') ? 'L' : 'R');
      return {joint, turn: rig.joints[joint].getWorldQuaternion(new T.Quaternion())};
    });
}

/** Meet a held figure's attaches again after its body changed: settled at its sag's stretch, its pins and grips met
 * again, and its resting feet turned back to lie as they lay (a pinned ankle has not moved, so its sole is still on
 * the rest; reaching the sole again pulled the ankle off its nail). */
function holdAgain(world, list, index, feet) {
  const holds = holdsByFigure(world, list).get(index), ref = {kind: 'figure', index};
  if (!resettle(world, holds, index, stretchOf(list, index))) return false;
  list.filter(c => c.kind === 'attach' && c.how !== 'rest' && c.parts[0].index === index).forEach(c => attachParts(world, c));
  const rig = builtOf(world, ref), figure = entryOf(world, ref);
  for (const {joint, turn} of feet) {
    setJoint(figure, joint, toDegrees(worldTurn(rig.joints[joint].parent).invert().multiply(turn)));
    world.refresh(ref);
  }
  return true;
}

/** A held body's sag with a side: the knees turned toward it, in the pelvis's frame. (B-21 tried swinging the hips the
 * other way too: with the feet nailed under the body, the moved hips lifted the body off its straight arms.) */
function kneesToSide(world, ref, strength, side) {
  const sign = side === 'left' ? 1 : -1;
  world.knees ??= new Map();
  world.knees.set(ref.index, new T.Vector3(sign * KNEES_SIDE * strength, 0, 1 - 0.6 * strength).normalize());
}

const turnOf = angles => new T.Quaternion().setFromEuler(new T.Euler(...(angles ?? [0, 0, 0]).map(angle => angle * Math.PI / 180), 'XYZ'));

/** The chest's turn against the figure's frame: root, then spine, then chest. */
const chestTurn = figure => turnOf(figure.joints.root).multiply(turnOf(figure.joints.spine)).multiply(turnOf(figure.joints.chest));

/** Turn the root so the chest keeps the turn it had (a held body's arms hold its chest: the hips move instead). */
function keepChest(figure, chest) {
  const root = chest.multiply(turnOf(figure.joints.spine).multiply(turnOf(figure.joints.chest)).invert());
  figure.joints.root = new T.Euler().setFromQuaternion(root, 'XYZ').toArray().slice(0, 3).map(angle => round(angle * 180 / Math.PI));
}

/** Apply a quality at `share` of its strength to its figure, then hold the figure on its attaches again. */
export function applyQuality(world, list, c, share = 1) {
  const ref = c.who, figure = entryOf(world, ref), amount = amountOf(c) * share, feet = restingFeet(world, list, ref.index);
  if (c.kind === 'sag') {
    dropHead(figure, c.strength * share);
    world.refresh(ref);
    if (c.side && holdsByFigure(world, list).has(ref.index)) kneesToSide(world, ref, c.strength * share, c.side);
    if (!holdAgain(world, list, ref.index, feet)) sagFree(world, ref, figure, c.strength * share);
    return;
  }
  const {axis, total} = TRUNK[c.kind], held = holdsByFigure(world, list).has(ref.index), chest = held ? chestTurn(figure) : null;
  setAxis(figure, 'spine', axis, total * amount * 0.45);
  setAxis(figure, 'chest', axis, total * amount * 0.55);
  if (chest) keepChest(figure, chest);
  if (c.kind === 'slump') setAxis(figure, 'neck', 0, Math.max(figure.joints.neck?.[0] ?? 0, 20 * amount));
  world.refresh(ref);
  holdAgain(world, list, ref.index, feet);
}

/** How far a held limb is from its wanted stretch, cm (0 when it is at least that straight). */
function stretchShort(rig, part, stretch) {
  const [root, hinge] = limbOf(part), length = jointPoint(rig, root).distanceTo(jointPoint(rig, hinge)) + jointPoint(rig, hinge).distanceTo(figurePoint(rig, part.point));
  return Math.max(0, stretch * length - jointPoint(rig, root).distanceTo(figurePoint(rig, part.point))) * 100;
}

/** How far a quality is from met: a trunk quality in degrees off its turn; a sag on a held body in cm short of its
 * hanging stretch (its straightest held arm: a twisted body hangs from one), on a free body in degrees of knee bend short of its yield. */
export function qualityMiss(world, list, c) {
  const figure = entryOf(world, c.who), joint = id => figure.joints?.[id] ?? [0, 0, 0];
  if (c.kind !== 'sag') {
    const {axis, total} = TRUNK[c.kind];
    return {miss: Math.abs(joint('spine')[axis] + joint('chest')[axis] - total * amountOf(c)), unit: '°'};
  }
  const holds = (holdsByFigure(world, list).get(c.who.index) ?? []).filter(hold => hold.how !== 'rest' && /Wrist|Hand/.test(hold.part.point));
  if (holds.length) {
    const rig = builtOf(world, c.who), stretch = stretchOf(list, c.who.index);
    return {miss: Math.min(...holds.map(hold => stretchShort(rig, hold.part, stretch))), unit: 'cm'};   // it hangs from its straightest arm
  }
  const bend = Math.min(joint('kneeL')[0], joint('kneeR')[0]);
  return {miss: Math.max(0, KNEE * c.strength - bend), unit: '°'};
}
