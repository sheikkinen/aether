// Contacts on the real skin (B-35): the questions the pair words ask of two bodies (how deep do these parts go into that
// body, where is its skin along a ray, how far is a hand off it, how near are the trunks), each answered by the one
// measure (skin-distance.js). A figure's skin is read once and kept on its rig until forgotten (a new phase, a pass
// round): it rides on the bones between, so turning joints needs no new read.
import {bodyShape, TRUNK} from './overlap.js';
import {NEAR, skinDepth, skinOf} from './skin-distance.js';

export const ARMS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);
const STEP = 0.01;          // metres: the walk out along a ray to the skin, before it is narrowed down
const LONGEST = 0.6;        // metres: the farthest a ray is walked

/** A figure's skin, read once and kept until forgetSkins. */
export const skinFor = rig => rig.skinRead ??= skinOf(rig);

/** Forget every figure's kept skin: the next question reads it again, as posed then. */
export function forgetSkins(world) {
  for (const rig of world.rigs) rig.skinRead = null;
}

const SAMPLED = 1000;        // surface points per body for these questions (the report reads 3000): a search's guide, not its judge

/** A figure's surface points of some segments, as posed now. */
export const pointsOf = (rig, segments) => bodyShape(rig, SAMPLED).points.filter(p => segments.has(p.segment));

/** How deep a body's parts go into another body's skin, metres (negative: the smallest gap, at most NEAR):
 * {depth, part, into}. `onto` limits which of the other body's segments count (the skin nearest the point); `near`
 * how far out a gap is read exactly (at most 16 cm). */
export function pressInto(fromRig, intoRig, segments, onto = null, near = NEAR) {
  const skin = skinFor(intoRig);
  let worst = {depth: -near, part: null, into: null};
  for (const p of pointsOf(fromRig, segments)) {
    const {depth, segment} = skinDepth(skin, p.at, null, near);
    if (segment && (!onto || onto.has(segment)) && depth > worst.depth) worst = {depth, part: p.segment, into: segment};
  }
  return worst;
}

const ALL_SEGMENTS = new Set(['pelvis', 'belly', 'chest', 'head', ...['L', 'R'].flatMap(s => ['upperArm', 'forearm', 'hand', 'thigh', 'shin', 'foot'].map(p => p + s))]);

/** How near a body's parts come to resting on some of another body's parts, metres (negative: the gap): a point inside
 * the other body at all presses by its depth there; a point outside is as far off as the supporting parts' skin. */
export function restDepth(fromRig, intoRig, segments, onto, near = NEAR) {
  const skin = skinFor(intoRig), others = new Set([...ALL_SEGMENTS].filter(id => !onto.has(id)));
  let best = -near;
  for (const p of pointsOf(fromRig, segments)) {
    const whole = skinDepth(skin, p.at, null, near).depth;
    const depth = whole > 0 ? whole : -Math.abs(skinDepth(skin, p.at, others, near).depth);   // the supports alone are an open skin: only the distance counts
    best = Math.max(best, depth);
  }
  return best;
}

/** How deep a figure's own arm parts go into its own trunk, metres: read against its skin without its arms. */
export function ownPress(rig, segments, near = NEAR) {
  const skin = skinFor(rig);
  let worst = -near;
  for (const p of pointsOf(rig, segments)) {
    const {depth, segment} = skinDepth(skin, p.at, ARMS, near);
    if (TRUNK.has(segment)) worst = Math.max(worst, depth);
  }
  return worst;
}

/** How far the two figures' trunks go into each other, metres (negative: the gap between them, at most NEAR). */
export function trunksInto(rigA, rigB) {
  return Math.max(pressInto(rigA, rigB, TRUNK, TRUNK).depth, pressInto(rigB, rigA, TRUNK, TRUNK).depth);
}

/** How far a point is off a body's skin, metres (negative: inside it). */
export const gapOff = (rig, p) => -skinDepth(skinFor(rig), p).depth;

/** Where a body's skin is along a ray from `from` (a point inside it) out `way`: the first point the ray leaves the
 * body; null when `from` is outside or the ray stays in. */
export function skinAlong(rig, from, way) {
  const skin = skinFor(rig), unit = way.clone().normalize(), at = t => from.clone().addScaledVector(unit, t);
  if (skinDepth(skin, from).depth <= 0) return null;
  let inside = 0;
  for (let t = STEP; t <= LONGEST; t += STEP) {
    if (skinDepth(skin, at(t)).depth > 0) { inside = t; continue; }
    let [lo, hi] = [inside, t];
    for (let k = 0; k < 8; k++) { const middle = (lo + hi) / 2; if (skinDepth(skin, at(middle)).depth > 0) lo = middle; else hi = middle; }
    return at(hi);
  }
  return null;
}
