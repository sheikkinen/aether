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
import {armCrease, armFold, elbowCrease, foldExcess} from './skin-report.js';
import {armPress, handRest} from './hand-rest.js';
import {setJoint} from './limbs.js';
import {elbowPast} from './elbow-room.js';

export const HAND_GAP = 3;   // cm: a hand this near the partner's skin lies on it
const ELBOW_DEGREES = 5;     // degrees of an elbow past its room scored as a cm of fold (its fold grows about 1 mm a degree)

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
  if (best && skinnedHand(world, job) && (!best.done || creaseOf(world, job, best.joints) > CREASE_MOST)) best = foldFree(world, job, entry, saved, best);   // 978-R7: or short of its partner
  if (best) entry.joints = best.joints;
  world.refresh(job.hand);
  laid.set(key, now());
}

/** How deep a hand job's arm lies in its own body with the figure's joints as given, mm, as the judge reads it: its upper
 * arm in its trunk or its forearm in its upper arm (978-R7-03), whichever is deeper. */
function creaseOf(world, job, joints) {
  world.state.figures[job.hand.index].joints = joints;
  world.refresh(job.hand);
  const rig = world.rigs[job.hand.index], side = armOf(job.hand.point)[2].slice(-1);
  return Math.max(armCrease(rig, side) ?? 0, elbowCrease(rig, side) ?? 0) * 1000;
}

const CREASE_MOST = LIMIT * 1000 - 0.5;   // mm: an upper arm this deep in its own body, or less, is clear with room to spare
const FOLD_GAP = 1;   // cm: how much further off a hand may lie to lay its arm clear of its own chest
const CHECKS = 12;    // the grid's best arms read exactly

/** The best lay kept unless a grid of the arm's own turns finds one with its upper arm clear of its own trunk as the
 * judge reads it and its hand no more than FOLD_GAP further off (978-R6-01: no word nor
 * swing laid her arm round his neck clear of her chest; the grid lifts the elbows out and up), pressing no deeper than the
 * limit or the best lay; one within the limit first (978-R6: stance05 took one pressing her arm into his chest). A lay short
 * of its partner but clear is only bettered (978-R7). The grid ranks by the lay's fast read; its CHECKS best are read exactly. The figure is left as it was. */
function foldFree(world, job, entry, saved, best) {
  const segments = new Set(job.ways.flatMap(way => [...way.segments]));
  entry.joints = structuredClone(saved);
  const {ranked} = armGrid(world, job.hand, armOf(job.hand.point)[2].slice(-1), () => layScore(world, job, segments).score, CHECKS);
  let found = best;
  const folded = creaseOf(world, job, best.joints) > CREASE_MOST;
  for (const {joints} of ranked) {
    if (creaseOf(world, job, joints) > CREASE_MOST) continue;
    const now = layScore(world, job, segments);
    if (now.press > Math.max(LIMIT * 100, best.press) || now.gap > best.gap + FOLD_GAP) continue;
    const clear = now.press <= LIMIT * 100;
    if (!folded && now.score >= found.score) continue;   // a lay laid clear is bettered only (978-R7: the embrace's hands short of her back)
    if (found === best || (clear && !found.clear) || (clear === found.clear && now.gap < found.gap)) found = {...now, joints, clear};
  }
  entry.joints = best.joints;
  world.refresh(job.hand);
  return found;
}

/** Whether a hand job's hand is a skinned hand (its palm read on the skin). */
const skinnedHand = (world, job) => handRest(world, job.hand.index, armOf(job.hand.point)[2].slice(-1), job.on.index) !== null;

const GRID = {shoulder: [[-120, 30, 30], [-60, 60, 30], [-60, 120, 30]], elbow: [-150, -110, -70, -30]};   // degrees: from, to, step per axis
const FINE = 10;   // degrees: the best grid cell tried again this far either way

/** The best of a grid of one arm's turns ('L' or 'R': the shoulder's three axes, mirrored for the right, and the elbow),
 * then of the turns round it, by `score` (lower is better); the figure is left in the best ({score, joints, ranked: the
 * `keep` best, best first}). Used where
 * an arm is laid by its look, not reached to one spot: a hand on a partner that no word lays clear of its own chest
 * (978-R6-01: her arm round his neck, elbows out and up), a carried figure's hanging arms (978-R6-07). */
export function armGrid(world, ref, side, score, keep = 1) {
  const entry = world.state.figures[ref.index], base = structuredClone(entry.joints), mirror = side === 'L' ? 1 : -1;
  const at = ([x, y, z], e) => {
    entry.joints = structuredClone(base);
    setJoint(entry, 'shoulder' + side, [x, y, z * mirror]);   // within the human limits
    setJoint(entry, 'elbow' + side, [e, 0, 0]);
    world.refresh(ref);
    return score();
  };
  const span = ([from, to, step]) => { const out = []; for (let v = from; v <= to; v += step) out.push(v); return out; };
  const tried = [];
  const visit = (turn, e) => tried.push({score: at(turn, e), turn, e});
  const [xs, ys, zs] = GRID.shoulder.map(span);
  for (const x of xs) for (const y of ys) for (const z of zs) for (const e of GRID.elbow) visit([x, y, z], e);
  const {turn, e} = tried.reduce((low, each) => (each.score < low.score ? each : low));
  for (const dx of [-FINE, 0, FINE]) for (const dy of [-FINE, 0, FINE]) for (const dz of [-FINE, 0, FINE]) for (const de of [-FINE, 0, FINE]) visit([turn[0] + dx, turn[1] + dy, turn[2] + dz], e + de);
  tried.sort((x, y) => x.score - y.score);
  const ranked = tried.slice(0, keep).map(each => { at(each.turn, each.e); return {score: each.score, joints: structuredClone(entry.joints)}; });
  at(tried[0].turn, tried[0].e);
  return {...ranked[0], ranked};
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
    const scored = layScore(world, job, segments);
    if (!best || scored.score < best.score) best = {...scored, joints: structuredClone(entry.joints)};
    if (scored.done) return best;
  }
  return best;
}

/** How well a hand lies as it is, in cm: its gap to the partner's segments plus three times its arm's overlap past the
 * one limit (into the partner, the partner's arms, its own body) and three times its arm's folds past it (the upper arm into
 * its own trunk, the elbow past its room), and whether it is done (all within the limit). On skinned bodies the gap and the arm in the partner are read
 * on the skin, as the judge reads them (978-R5-01: the balls called a hand 6 cm in a thigh resting); else on the balls. */
function layScore(world, job, segments) {
  const arm = armOf(job.hand.point), side = arm[2].slice(-1), hand = placedBody(world, job.hand.index), partner = placedBody(world, job.on.index);
  const rest = handRest(world, job.hand.index, side, job.on.index, segments, partner), skinPress = rest ? armPress(world, job.hand.index, side, job.on.index, partner) : null;
  const gap = rest ? Math.max(0, rest.palm) / 10 : Math.max(0, gapBetween(hand, partner, ball => ball.segment === arm[2], ball => segments.has(ball.segment))) * 100;
  const fold = foldExcess(armFold(world.rigs[job.hand.index], arm[0]), LIMIT * 1000) / 10 + elbowPast(world, job.hand.index, side) / ELBOW_DEGREES;   // cm past
  // the limit: the upper arm in its own trunk (978-R4-01); the elbow bent past its room, ELBOW_DEGREES a cm (978-R7-03)
  const press = Math.max(partsOverlap(world, job.hand.index, arm).depth * 100, skinPress === null ? -Infinity : skinPress / 10), limit = LIMIT * 100;
  return {score: gap + Math.max(0, press - limit) * 3 + fold * 3, done: gap <= limit && press <= limit && fold <= 0, gap, press, fold};
}
