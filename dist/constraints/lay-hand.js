// Laying a hand on another body (B-32), for the embrace and the carry: a hand job is whose hand, on whom, and the ways
// to try, each a ray from a point inside the partner out to its skin (where the hand goes) over some of its segments.
// Each way and elbow word is tried, then (B-33) the elbow swung round the shoulder-to-hand line; the first whose hand
// lies on the skin with no part of its arm deeper in the partner than an asked contact may press (SOFT), no partner's
// arm through it and its own trunk clear, is kept, else the one with the lowest gap plus press. B-35: all of it read on
// the real skin (skin-contact.js).
import * as T from '../vendor/three.module.js';
import {reachFigure} from './hands.js';
import {clearPath} from './clear-path.js';
import {handGap, handSpot, pointOf} from './pair-place.js';
import {LIMIT as SOFT} from './skin-distance.js';   // B-35: one limit for every part
import {builtOf} from './points.js';
import {ARMS, ownPress, pressInto} from './skin-contact.js';
import {CLEAR} from './skin-report.js';

export const HAND_GAP = 3;   // cm: a hand this near the partner's skin lies on it
const READ = 0.04;           // metres: how far an arm is read exactly; deeper is found only inside a core, so it covers SOFT

const ELBOWS = ['out', null, 'down', 'up', 'back'];
const SWING = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, -0.7, 0], [-0.7, -0.7, 0]]
  .map(([x, y, z]) => new T.Vector3(x, y, z));   // elbow leans in the chest's frame, after the words (B-33)
const TRIES = [...ELBOWS.map(elbow => ({elbow})), ...SWING.map(pole => ({elbow: null, pole}))];
const LIFTS = [0, 0.015, 0.03, 0.045];   // metres: a hand that presses in wherever it lies is tried a little off the skin

/** The arm segments of a hand point (overlap.js names): its upper arm, forearm and hand. */
export const armOf = point => ['upperArm', 'forearm', 'hand'].map(part => part + (point.startsWith('left') ? 'L' : 'R'));

/** Lay one hand on its partner: each way and elbow word tried, keeping the first whose hand lies within HAND_GAP with
 * its arm no deeper than the skin's give in the partner; else the lowest gap plus press. */
export function layHand(world, job, tries = TRIES, {again = false, cleared = false} = {}) {
  tries = tries.map(each => (each && typeof each === 'object' ? each : {elbow: each}));   // a list of elbow words (carry.js) is a list of tries
  const entry = world.state.figures[job.hand.index], saved = structuredClone(entry.joints);
  if (again && layScore(world, job).done) return;   // laid again: a hand lying well stays
  let best = null;
  for (const lift of LIFTS) {
    best = bestLay(world, job, tries, entry, saved, lift, best);
    if (best?.done) break;
  }
  if (best) entry.joints = best.joints;
  world.refresh(job.hand);
  if (!cleared && !again) clearPath(world, job, armOf(job.hand.point), () => layHand(world, job, tries, {cleared: true}));   // B-36: on the first laying only; a hand laid again keeps the room made
}

/** The best of each way and elbow word for one lift of the hand off the skin (metres), against the best so far. */
function bestLay(world, job, tries, entry, saved, lift, best) {
  const refresh = () => world.refresh(job.hand);
  for (const way of job.ways) {
    entry.joints = structuredClone(saved);
    refresh();
    const out = way.way(), spot = handSpot(world, job.on, way.from(), out);   // the partner is still: one spot a way
    if (!spot) continue;
    best = bestOfWay(world, job, tries, {entry, saved, refresh}, {out, spot, lift}, best);
    if (best?.done) return best;
  }
  return best;
}

/** The best elbow try for one way and lift, against the best so far. */
function bestOfWay(world, job, tries, {entry, saved, refresh}, {out, spot, lift}, best) {
  for (const {elbow, pole} of tries) {
    entry.joints = structuredClone(saved);
    refresh();
    reachFigure(world, {elbow, pole, palm: {direction: out.clone().negate()}, fingers: null}, job.hand, spot.clone().addScaledVector(out.clone().normalize(), lift), refresh);
    const {score, done} = layScore(world, job);
    if (!best || score < best.score) best = {score, done, joints: structuredClone(entry.joints)};
    if (done) return best;
  }
  return best;
}

/** How well a hand lies as it is: its gap off the partner's skin plus three times how far its arm goes past what it
 * may (into the partner past SOFT, the partner's arms into it past SOFT, its forearm and hand into its own trunk past
 * CLEAR), and whether it
 * is done (on the skin, nothing past). */
function layScore(world, job) {
  const [mine, theirs] = [job.hand, job.on].map(ref => builtOf(world, ref)), arm = new Set(armOf(job.hand.point));
  const reaching = new Set([...arm].filter(part => !part.startsWith('upperArm')));   // the upper arm grows from the trunk: only the forearm and hand are kept out of it
  const gap = handGap(theirs, pointOf(world, job.hand, job.hand.point)) * 100;
  const partner = job.settles ? -Infinity : pressInto(mine, theirs, arm, null, READ).depth - SOFT;   // a body still to be settled onto the arm
  const past = Math.max(partner, pressInto(theirs, mine, ARMS, arm, READ).depth - SOFT, ownPress(mine, reaching, READ) - CLEAR) * 100;
  return {score: gap + Math.max(0, past) * 3, done: gap <= HAND_GAP && past <= 0};
}
