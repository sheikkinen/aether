// Laying a hand on another body (B-32), for the embrace and the carry: a hand job is whose hand, on whom, and the ways
// to try, each a ray from a point inside the partner out to its skin (where the hand goes) over some of its segments.
// Each way and elbow word is tried, then (B-33) the elbow swung round the shoulder-to-hand line; the first whose hand
// meets the partner with no part of its arm deeper than the one limit in the partner or in its own body is kept, else
// the one with the lowest gap plus press. Both are read on the ball bodies with one distance (body-overlap.js, B-37).
import * as T from '../vendor/three.module.js';
import {readAsPosed} from './skin-distance.js';
import {reachFigure} from './hands.js';
import {handSpot} from './pair-place.js';
import {gapBetween, LIMIT, partsOverlap, placedBody} from './body-overlap.js';
import {armFold, foldExcess} from './skin-report.js';
import {armPress, handRest} from './hand-rest.js';

export const HAND_GAP = 3;   // cm: a hand this near the partner's skin lies on it

const ELBOWS = ['out', null, 'down', 'up', 'back'];
const SWING = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, -0.7, 0], [-0.7, -0.7, 0]]
  .map(([x, y, z]) => new T.Vector3(x, y, z));   // elbow leans in the chest's frame, after the words (B-33)
const TRIES = [...ELBOWS.map(elbow => ({elbow})), ...SWING.map(pole => ({elbow: null, pole}))];
const LIFTS = [0, 0.015, 0.03, 0.045];   // metres: a hand that presses in wherever it lies is tried a little off the skin
const SAME = 0.1;   // cm of score: a hand laid again only when another move made it worse than this

/** The arm segments of a hand point (overlap.js names): its upper arm, forearm and hand. */
export const armOf = point => ['upperArm', 'forearm', 'hand'].map(part => part + (point.startsWith('left') ? 'L' : 'R'));

/** How far a hand lies off its partner now (cm of ball gap, its nearest way). */
export const handOff = (world, job) => Math.min(...job.ways.map(way => layScore(world, job, way.segments).gap));

/** Lay one hand on its partner: each way and elbow word tried, keeping the first whose hand meets the partner with its
 * arm in nothing deeper than the one limit; else the lowest gap plus press. */
export function layHand(world, job, tries = TRIES, {again = false} = {}) {
  readAsPosed(world, [job.on.index]);   // the partner's skin as it stands now (skin-distance.js)
  tries = tries.map(each => (each && typeof each === 'object' ? each : {elbow: each}));   // a list of elbow words (carry.js) is a list of tries
  const entry = world.state.figures[job.hand.index], saved = structuredClone(entry.joints), key = `${job.hand.index}:${job.hand.point}:${job.on.index}`;
  const laid = (world.laidScores ??= new Map()), now = () => job.ways.map(way => layScore(world, job, way.segments)).reduce((best, each) => (each.score < best.score ? each : best));
  const lying = again ? now() : null, within = LIMIT * 100 + SAME;
  if (lying && !laid.has(key) && lying.gap <= within && lying.press <= within) laid.set(key, lying);   // laid before this world was made and still well: as it lies now
  const kept = laid.get(key);
  if (kept && lying && lying.gap <= Math.max(kept.gap, within) && lying.press <= Math.max(kept.press, LIMIT * 100) + SAME) return;   // laid again: a hand no farther off and pressing no deeper than when laid stays
  let best = null;
  for (const lift of LIFTS) {
    best = bestLay(world, job, tries, entry, saved, lift, best);
    if (best?.done) break;
  }
  if (best) entry.joints = best.joints;
  world.refresh(job.hand);
  laid.set(key, now());
}

/** The best of each way and elbow word for one lift of the hand off the skin (metres), against the best so far. */
function bestLay(world, job, tries, entry, saved, lift, best) {
  const refresh = () => world.refresh(job.hand);
  for (const way of job.ways) {
    entry.joints = structuredClone(saved);
    refresh();
    const out = way.way(), spot = handSpot(world, job.on, way.segments, way.from(), out, way.radius);   // the partner is still: one spot a way
    if (!spot) continue;
    best = bestOfWay(world, job, tries, {entry, saved, refresh}, {out, spot, segments: way.segments, lift}, best);
    if (best?.done) return best;
  }
  return best;
}

/** The best elbow try for one way and lift, against the best so far. */
function bestOfWay(world, job, tries, {entry, saved, refresh}, {out, spot, segments, lift}, best) {
  for (const {elbow, pole} of tries) {
    entry.joints = structuredClone(saved);
    refresh();
    reachFigure(world, {elbow, pole, palm: {direction: out.clone().negate()}, fingers: null}, job.hand, spot.clone().addScaledVector(out.clone().normalize(), lift), refresh);
    const {score, done} = layScore(world, job, segments);
    if (!best || score < best.score) best = {score, done, joints: structuredClone(entry.joints)};
    if (done) return best;
  }
  return best;
}

/** How well a hand lies as it is, in cm: its gap to the partner's segments plus three times its arm's overlap past the
 * one limit (into the partner, the partner's arms, its own body) and three times its upper arm's fold past it (into its
 * own trunk), and whether it is done (all within the limit). On skinned bodies the gap and the arm in the partner are read
 * on the skin, as the judge reads them (978-R5-01: the balls called a hand 6 cm in a thigh resting); else on the balls. */
function layScore(world, job, segments) {
  const arm = armOf(job.hand.point), side = arm[2].slice(-1), hand = placedBody(world, job.hand.index), partner = placedBody(world, job.on.index);
  const rest = handRest(world, job.hand.index, side, job.on.index, segments, partner), skinPress = rest ? armPress(world, job.hand.index, side, job.on.index, partner) : null;
  const gap = rest ? Math.max(0, rest.palm) / 10 : Math.max(0, gapBetween(hand, partner, ball => ball.segment === arm[2], ball => segments.has(ball.segment))) * 100;
  const fold = foldExcess(armFold(world.rigs[job.hand.index], arm[0]), LIMIT * 1000) / 10;   // cm past the limit: the upper arm in its own trunk (978-R4-01)
  const press = Math.max(partsOverlap(world, job.hand.index, arm).depth * 100, skinPress === null ? -Infinity : skinPress / 10), limit = LIMIT * 100;
  return {score: gap + Math.max(0, press - limit) * 3 + fold * 3, done: gap <= limit && press <= limit && fold <= 0, gap, press};
}
