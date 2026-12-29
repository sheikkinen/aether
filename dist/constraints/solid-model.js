// Solid bodies, the model (B-35): each figure's segments carry a spread of their surface points (and a tube, used only to
// skip parts far apart), all in the frame of the bone each rides on, so they follow a joint turn without new skin. The
// score is the one rule on the real skin (skin-distance.js): a part a pair word asks to touch the other body may press
// SOFT into it, every other part keeps CLEAR; a figure's forearms and hands keep CLEAR of its own trunk.
import * as T from '../vendor/three.module.js';
import {bodyShape, TRUNK} from './overlap.js';
import {askedContacts, SOFT} from './asked.js';
import {skinDepth} from './skin-distance.js';
import {ARMS, skinFor} from './skin-contact.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const CLEAR = 0.005;      // metres into the skin that still counts as clear
const REACHING = ['forearmL', 'forearmR', 'handL', 'handR'];
const READ = 0.07;               // metres: how far the pass reads the skin exactly; a point deeper than this is found only
                                 // inside a core, so it must cover SOFT and a margin
const AIM = 0.003;                // metres: the pass aims this far inside the rule, for the skin between its sample points
const NEAR_TUBES = 0.02;         // metres: two parts whose tubes are farther apart than their reach plus this cannot touch

const SAMPLES_PER_PART = 120;  // surface points kept per segment, spread over it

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

/** The figure pairs' asked contacts, both ways: "i:j" (any order) to the set of "i's segment|j's segment"; and "own:i" to
 * the hands figure i lays on its own body. */
/** The asked contacts a body can give way in: a head is bone under thin skin, so a face never presses into anything,
 * not even in a kiss (its lips meet at the surface); every pair with a head keeps CLEAR. */
export function firmContacts(list) {
  return new Map([...askedContacts(list)].map(([key, set]) => [key, new Set([...set].filter(pair => !pair.split('|').includes('head')))]));
}

/** The hands a scene lays on their own figure's body (a reach whose target is on the same figure): figure index to the
 * set of its hand segments, which may press SOFT into its own trunk like any asked contact. */
export function ownAsked(list) {
  const out = new Map(), HAND = {leftHand: 'handL', rightHand: 'handR'};
  for (const c of list.filter(each => each.kind === 'reach' && each.end?.kind === 'figure' && each.target?.kind === 'figure')) {
    if (c.end.index !== c.target.index || !HAND[c.end.point]) continue;
    if (!out.has(c.end.index)) out.set(c.end.index, new Set());
    out.get(c.end.index).add(HAND[c.end.point]);
  }
  return out;
}

export function askedBothWays(list) {
  const out = new Map();
  for (const [key, set] of firmContacts(list)) {
    const [i, j] = key.split(':');
    out.set(`${i}:${j}`, set);
    out.set(`${j}:${i}`, new Set([...set].map(pair => pair.split('|').reverse().join('|'))));
  }
  for (const [index, hands] of ownAsked(list)) out.set(`own:${index}`, hands);
  return out;
}

/** Whether a part's tube comes near any of another figure's tubes. */
const nearAny = (tube, others) => [...others.values()].some(other => segmentGap(tube.a, tube.b, other.a, other.b) <= tube.reach + other.reach + NEAR_TUBES);

/** Each part past what it may, as worst depth per (figure, part, other figure, its segment): key to {pair, depth}. */
function pastAllowance(placed, rigs, asked) {
  const found = new Map(), note = (pair, depth) => {
    const key = `${pair.i}|${pair.part}|${pair.j}|${pair.into}`;
    if (!found.has(key) || found.get(key).depth < depth) found.set(key, {pair, depth});
  };
  placed.forEach((tubes, i) => placed.forEach((others, j) => {
    if (i === j) return;
    const skin = skinFor(rigs[j]), touching = asked.get(`${i}:${j}`) ?? new Set();
    for (const [part, tube] of tubes) {
      if (!nearAny(tube, others)) continue;
      for (const p of tube.points) {
        const {depth, segment} = skinDepth(skin, p, null, READ);
        const rule = touching.has(`${part}|${segment}`) ? SOFT : CLEAR, allowed = rule - AIM;
        if (segment && depth > allowed) note({i, j, part, into: segment, allowed, rule}, depth);
      }
    }
  }));
  placed.forEach((tubes, i) => {
    const skin = skinFor(rigs[i]);
    for (const part of REACHING) for (const p of tubes.get(part)?.points ?? []) {
      const {depth, segment} = skinDepth(skin, p, ARMS, READ), rule = asked.get(`own:${i}`)?.has(part) ? SOFT : CLEAR;
      if (TRUNK.has(segment) && depth > rule - AIM) note({i, j: i, part, into: segment, allowed: rule - AIM, rule}, depth);
    }
  });
  return found;
}

/** The scene's score by the one rule: {total (sum of squares past allowance, cm²), worst: {pair, depth (cm)}, over:
 * [pairs]}. */
export function skinScore(placed, rigs, asked) {
  let total = 0, worst = {pair: null, depth: 0};
  const over = [];
  for (const {pair, depth} of pastAllowance(placed, rigs, asked).values()) {
    total += ((depth - pair.allowed) * 100) ** 2;
    over.push(pair);
    if (depth * 100 > worst.depth) worst = {pair, depth: depth * 100};
  }
  return {total, worst, over};
}

const FULL = 3000;   // surface points per body in the full check (as the report reads)

/** The full check after a pass: every surface point (as the report reads them) past the rule joins its part's sample,
 * in the frame of the bone it rides on, so the pass sees it next time. Gives how many joined. */
export function addMissed(rigs, tubes, asked) {
  let added = 0;
  rigs.forEach((rig, i) => {
    rig.actor.updateMatrixWorld(true);
    const byPart = new Map(tubes[i].map(tube => [tube.id, tube])), points = bodyShape(rig, FULL).points;
    rigs.forEach((other, j) => {
      const skin = skinFor(other), touching = asked.get(`${i}:${j}`) ?? new Set();
      for (const p of points) {
        const tube = byPart.get(p.segment);
        if (!tube || (i === j && !REACHING.includes(p.segment))) continue;
        const {depth, segment} = i === j ? skinDepth(skin, p.at, ARMS, READ) : skinDepth(skin, p.at, null, READ);
        const own = asked.get(`own:${i}`)?.has(p.segment) ? SOFT : CLEAR;
        const allowed = i === j ? (TRUNK.has(segment) ? own : Infinity) : touching.has(`${p.segment}|${segment}`) ? SOFT : CLEAR;
        if (!segment || depth <= allowed) continue;
        tube.points.push(p.at.clone().applyMatrix4(tube.node.matrixWorld.clone().invert()));
        added++;
      }
    });
  });
  return added;
}
