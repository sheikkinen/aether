// Solid bodies, the model (B-35): each figure's 18 segments as tubes whose radius is read once from its skin, carried
// rigidly by the joint each hangs on, so a test after a joint turn needs no skin. Which pairs of segments may touch
// comes from what the scene asks (pair words: their own measure judges those), the rest must stay clear; a figure's
// forearms and hands are kept out of its own trunk. The pass enforces what the report checks, no more. Depth is the report's: a segment's surface points inside another's tube.
import * as T from '../vendor/three.module.js';
import {bodyShape, TRUNK} from './overlap.js';
import {askedContacts} from './asked.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const CLEAR = 0.005;      // metres two tubes may overlap and count as clear (the median radius is not the skin)
const OWN_TRUNK = 0.04;          // a forearm or hand on its own trunk is a touch up to this (overlap.js OWN_TOUCH)
const REACHING = ['forearmL', 'forearmR', 'handL', 'handR'];

/** The pairs of one figure's own segments to keep apart: what the report checks, forearms and hands against the
 * trunk (overlap.js selfLine). */
const OWN_PAIRS = REACHING.flatMap(part => [...TRUNK].map(into => [part, into, OWN_TRUNK]));

const SAMPLES_PER_PART = 48;   // surface points kept per segment, spread over it

/** A figure's segments read from its skin as posed now: per segment its tube (radius, two ends) and a spread of its
 * surface points, all in the frame of the joint that carries it, so they follow the joint without the skin. */
export function tubesOf(rig) {
  rig.actor.updateMatrixWorld(true);
  const shape = bodyShape(rig);
  return shape.capsules.filter(capsule => capsule.radius > 0).map(capsule => {
    const node = rig.boneOf?.[capsule.carries[0]] ?? rig.joints[capsule.carries[0]], back = node.matrixWorld.clone().invert(), own = shape.points.filter(p => p.segment === capsule.id);
    const step = Math.max(1, Math.floor(own.length / SAMPLES_PER_PART)), points = own.filter((_, k) => k % step === 0).map(p => p.at.clone().applyMatrix4(back));
    const axis = new T.Line3(capsule.a, capsule.b), reach = Math.max(capsule.radius, ...own.map(p => axis.closestPointToPoint(p.at, true, V()).distanceTo(p.at)));
    return {id: capsule.id, joint: capsule.carries[0], radius: capsule.radius, reach, node, points, a: capsule.a.clone().applyMatrix4(back), b: capsule.b.clone().applyMatrix4(back)};
  });
}

/** Each segment as the rig is posed now, in the world: id → {a, b, radius, reach, points}. */
export function placedTubes(rig, tubes) {
  rig.actor.updateMatrixWorld(true);
  return new Map(tubes.map(tube => {
    const m = tube.node.matrixWorld;
    return [tube.id, {a: tube.a.clone().applyMatrix4(m), b: tube.b.clone().applyMatrix4(m), radius: tube.radius, reach: tube.reach, points: tube.points.map(p => p.clone().applyMatrix4(m))}];
  }));
}

const p1 = V(), p2 = V(), d1 = V(), d2 = V(), r = V();
/** The shortest distance between two line segments a1–b1 and a2–b2. */
function segmentGap(a1, b1, a2, b2) {
  d1.subVectors(b1, a1); d2.subVectors(b2, a2); r.subVectors(a1, a2);
  const aa = d1.dot(d1), ee = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), denom = aa * ee - b * b;
  let s = denom > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * ee) / denom)) : 0;
  let t = ee > 1e-12 ? (b * s + f) / ee : 0;
  if (t < 0) { t = 0; s = aa > 1e-12 ? Math.min(1, Math.max(0, -c / aa)) : 0; }
  else if (t > 1) { t = 1; s = aa > 1e-12 ? Math.min(1, Math.max(0, (b - c) / aa)) : 0; }
  p1.copy(a1).addScaledVector(d1, s); p2.copy(a2).addScaledVector(d2, t);
  return p1.distanceTo(p2);
}

const q = V(), line = new T.Line3();
/** How deep one segment's surface points go into another's tube past what they may (metres; 0 when clear): the
 * report's own measure (overlap.js `deepest`), on points that follow their joint. */
export function overlapPast(part, into, allowed) {
  if (!part || !into) return 0;
  if (segmentGap(part.a, part.b, into.a, into.b) > part.reach + into.radius - allowed) return 0;   // too far apart to touch
  line.set(into.a, into.b);
  let worst = 0;
  for (const p of part.points) worst = Math.max(worst, into.radius - line.closestPointToPoint(p, true, q).distanceTo(p) - allowed);
  return worst;
}

/** Every pair to keep apart in a scene: {i, j, part, into, allowed}, figure i's part against figure j's (i may equal j
 * for a figure's own limbs). Pairs a pair word asks to touch are its own measure's, left out here. */
export function solidPairs(count, list) {
  const asked = askedContacts(list), pairs = [];
  const ids = ['pelvis', 'belly', 'chest', 'head', ...['L', 'R'].flatMap(s => ['upperArm', 'forearm', 'hand', 'thigh', 'shin', 'foot'].map(p => p + s))];
  for (let i = 0; i < count; i++) {
    for (const [part, into, allowed] of OWN_PAIRS) pairs.push({i, j: i, part, into, allowed});
    for (let j = i + 1; j < count; j++) {
      const touching = asked.get(`${i}:${j}`) ?? new Set();
      for (const part of ids) for (const into of ids) {   // i's part into j's segment, and j's part into i's segment
        if (!touching.has(`${part}|${into}`)) pairs.push({i, j, part, into, allowed: CLEAR});
        if (!touching.has(`${into}|${part}`)) pairs.push({i: j, j: i, part, into, allowed: CLEAR});
      }
    }
  }
  return pairs;
}

/** The deepest overlap past what it may among the pairs, with the pairs that overlap: {total (sum of squares, cm²),
 * worst: {pair, depth (cm)}, over: [pairs]}. */
export function overlapScore(placed, pairs) {
  let total = 0, worst = {pair: null, depth: 0};
  const over = [];
  for (const pair of pairs) {
    const depth = overlapPast(placed[pair.i].get(pair.part), placed[pair.j].get(pair.into), pair.allowed) * 100;
    if (depth <= 0) continue;
    total += depth * depth;
    over.push(pair);
    if (depth > worst.depth) worst = {pair, depth};
  }
  return {total, worst, over};
}
