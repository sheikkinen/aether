// Intended contact (B-32): the parts a pair word asks to touch (an embrace's arms round a trunk, chest to chest, a kiss's
// faces, a carried body on its carrier) are judged against the real skin, not the overlap lines' round capsules, which
// stand out past a flat back or a face by several centimetres. A point of one body counts as inside the other by how
// far it lies under the other's skin, read along the line from the segment's axis through it. Up to SOFT under the skin
// is the flesh giving: `overlap: Conan and Nefertiti: contact (asked), 1.2 cm into the skin at most near Nefertiti's
// chest`. Deeper is reported as passing through, as before, and counts for --strict.
import * as T from '../vendor/three.module.js';
import {bodyShape, depthIn, SEGMENT_IDS, segmentName, TRUNK} from './overlap.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const SOFT = 0.03;     // metres under the skin an asked contact may press
const CLEAR = 0.005;          // metres: a capsule depth under this is no contact at all
const DENSE = 15000;          // surface points read per body for the skin
const RAY = 0.015;            // metres: skin this near the line through a point is the skin over it
const CHECKED = 60;           // the deepest points (by capsule) read against the skin, each way

const HANDS = new Set(['handL', 'handR']);   // a hand's skin is its spread fingers: a hand is read in the other body, never as one
const ARMS = ['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR'];
const UPPER = [...ARMS, ...TRUNK, 'head', 'thighL', 'thighR'];   // arms, trunk, head and thighs: what an embrace presses together

/** The segments each pair word asks to touch: [the first figure's, the second's]. */
const ASKED = {
  embrace: () => [UPPER, UPPER],
  kiss: () => [['head'], ['head']],
  carry: () => [SEGMENT_IDS, SEGMENT_IDS],
};

/** The contacts a scene's pair words ask for: "i:j" figure pairs (i < j) to the set of "segment of i|segment of j". */
export function askedContacts(list) {
  const asked = new Map();
  for (const c of list.filter(each => ASKED[each.kind])) {
    const [first, second] = c.a.index < c.b.index ? [c.a, c.b] : [c.b, c.a], key = `${first.index}:${second.index}`;
    const [own, other] = ASKED[c.kind](), [mine, theirs] = first === c.a ? [own, other] : [other, own];
    if (!asked.has(key)) asked.set(key, new Set());
    for (const one of mine) for (const two of theirs) asked.get(key).add(`${one}|${two}`);
  }
  return asked;
}

/** How far a point lies under a body's skin near one segment (metres; negative: outside): the skin is read along the
 * line from the segment's axis through the point. */
function skinDepth(dense, capsule, p) {
  const axis = new T.Line3(capsule.a, capsule.b).closestPointToPoint(p, true, V()), out = p.clone().sub(axis), reach = out.length();
  if (reach < 1e-6) return capsule.radius;
  const unit = out.divideScalar(reach);
  let skin = 0;
  for (const q of dense.points) {
    if (q.segment !== capsule.id) continue;
    const off = q.at.clone().sub(axis), along = off.dot(unit);
    if (along > skin && off.addScaledVector(unit, -along).length() <= RAY) skin = along;
  }
  return skin ? skin - reach : -reach;
}

/** The asked points of one body inside the other's asked capsules, deepest first (by capsule), at most CHECKED. */
function askedInside(points, capsules, asked, flip) {
  const found = [];
  for (const p of points) for (const capsule of capsules) {
    if (HANDS.has(capsule.id) || !asked.has(flip ? `${capsule.id}|${p.segment}` : `${p.segment}|${capsule.id}`)) continue;
    const depth = depthIn(capsule, p.at);
    if (depth > CLEAR) found.push({p, capsule, depth});
  }
  return found.sort((x, y) => y.depth - x.depth).slice(0, CHECKED);
}

/** The asked contact between two figures: null when they do not touch where asked; else its line and its depth for
 * --strict (0 while within SOFT under the skin). */
export function askedLine(names, rigs, shapes, asked) {
  const ways = [[0, 1, false], [1, 0, true]].map(([from, into, flip]) => askedInside(shapes[from].points, shapes[into].capsules, asked, flip).map(hit => ({...hit, from, into})));
  const hits = ways.flat();
  if (!hits.length) return null;
  const dense = rigs.map(rig => bodyShape(rig, DENSE));
  const worst = hits.map(hit => ({...hit, skin: skinDepth(dense[hit.into], hit.capsule, hit.p.at)})).reduce((best, hit) => hit.skin > best.skin ? hit : best);
  const cm = (Math.max(0, worst.skin) * 100).toFixed(1), near = `${names[worst.into]}'s ${segmentName(worst.capsule.id)}`;
  if (worst.skin <= SOFT) return {line: `overlap: ${names[0]} and ${names[1]}: contact (asked), ${cm} cm into the skin at most near ${near}`, depth: 0};
  return {line: `overlap: ${names[worst.from]}'s ${segmentName(worst.p.segment)} is ${cm} cm under ${near}'s skin (past an asked contact)`, depth: worst.skin * 100};
}

/** Each named segment of one figure at its deepest under another figure's skin: [{segment, depth (metres, 0 when
 * clear), near (the capsule id it is under, or null)}]. Each segment is read on its own, its own CHECKED deepest points
 * by capsule, so a hand lying on a back never hides a forearm through the chest (B-33). */
export function segmentPress(rigFrom, rigInto, segments, read = partnerRead(rigInto), fromShape = bodyShape(rigFrom)) {
  const into = read.shape, points = fromShape.points;
  return segments.map(segment => {
    const hits = [];
    for (const p of points) {
      if (p.segment !== segment) continue;
      for (const capsule of into.capsules) {
        if (HANDS.has(capsule.id)) continue;
        const depth = depthIn(capsule, p.at);
        if (depth > CLEAR) hits.push({p, capsule, depth});
      }
    }
    if (!hits.length) return {segment, depth: 0, near: null};
    const dense = read.dense();
    const worst = hits.sort((x, y) => y.depth - x.depth).slice(0, CHECKED).map(hit => ({near: hit.capsule.id, depth: skinDepth(dense, hit.capsule, hit.p.at)}))
      .reduce((best, hit) => hit.depth > best.depth ? hit : best);
    return {segment, depth: Math.max(0, worst.depth), near: worst.depth > 0 ? worst.near : null};
  });
}

/** How far a figure's named segments press under another figure's skin at most (metres; 0 when clear): what the pair
 * words lower while they choose a way for a body (the deepest points of all the segments together). */
export function skinPress(rigFrom, rigInto, segments) {
  const into = bodyShape(rigInto), points = bodyShape(rigFrom).points.filter(p => segments.includes(p.segment));
  const hits = [];
  for (const p of points) for (const capsule of into.capsules) {
    if (HANDS.has(capsule.id)) continue;
    const depth = depthIn(capsule, p.at);
    if (depth > CLEAR) hits.push({p, capsule, depth});
  }
  if (!hits.length) return 0;
  const dense = bodyShape(rigInto, DENSE);
  return Math.max(0, ...hits.sort((x, y) => y.depth - x.depth).slice(0, CHECKED).map(hit => skinDepth(dense, hit.capsule, hit.p.at)));
}

/** A figure's body read once for the arms laid on it while it stays still (B-33): its capsules and points, and its
 * dense skin read only when first asked for. */
export function partnerRead(rig) {
  let dense = null;
  return {shape: bodyShape(rig), dense: () => dense ??= bodyShape(rig, DENSE)};
}

/** How deep an arm (upper arm, forearm and hand, each read on its own) is under another figure's skin at most (metres):
 * what laying a hand lowers (B-33). `read` (partnerRead) saves reading a still partner again for every try. */
export function armPress(rigFrom, rigInto, segments, read = partnerRead(rigInto), fromShape = bodyShape(rigFrom)) {
  return Math.max(0, ...segmentPress(rigFrom, rigInto, segments, read, fromShape).map(each => each.depth));
}

/** How deep the partner's arm points lie inside this figure's arm capsules at most (metres; 0 when clear): an arm
 * crossing an arm, read the other way round from armPress, by capsule (an arm is round). */
export function armCross(shapeMine, segments, read) {
  const mine = shapeMine.capsules.filter(capsule => segments.includes(capsule.id) && !HANDS.has(capsule.id));
  let deepestIn = 0;
  for (const p of read.shape.points) {
    if (!/^(upperArm|forearm)/.test(p.segment)) continue;
    for (const capsule of mine) deepestIn = Math.max(deepestIn, depthIn(capsule, p.at));
  }
  return deepestIn;
}
