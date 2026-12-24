// Laying a hand on another body (B-32), for the embrace and the carry: a hand job is whose hand, on whom, and the ways
// to try, each a ray from a point inside the partner out to its skin (where the hand goes) over some of its segments.
// Each way and elbow word is tried; the first whose hand lies on the skin with its arm no deeper in the partner than
// the skin's give is kept, else the one with the lowest gap plus press.
import {reachFigure} from './hands.js';
import {handGap, handSpot, pointOf, shapeOf} from './pair-place.js';
import {skinPress, SOFT} from './asked.js';
import {builtOf} from './points.js';

export const HAND_GAP = 3;   // cm: a hand this near the partner's skin lies on it

const ELBOWS = ['out', null, 'down', 'up', 'back'];
const LIFTS = [0, 0.015, 0.03, 0.045];   // metres: a hand that presses in wherever it lies is tried a little off the skin

/** The arm segments of a hand point (overlap.js names): its upper arm, forearm and hand. */
export const armOf = point => ['upperArm', 'forearm', 'hand'].map(part => part + (point.startsWith('left') ? 'L' : 'R'));

/** Lay one hand on its partner: each way and elbow word tried, keeping the first whose hand lies within HAND_GAP with
 * its arm no deeper than the skin's give in the partner; else the lowest gap plus press. */
export function layHand(world, job, elbows = ELBOWS) {
  const entry = world.state.figures[job.hand.index], saved = structuredClone(entry.joints);
  let best = null;
  for (const lift of LIFTS) {
    best = bestLay(world, job, elbows, entry, saved, lift, best);
    if (best?.done) break;
  }
  if (best) entry.joints = best.joints;
  world.refresh(job.hand);
}

/** The best of each way and elbow word for one lift of the hand off the skin (metres), against the best so far. */
function bestLay(world, job, elbows, entry, saved, lift, best) {
  const [mine, theirs] = [job.hand, job.on].map(ref => builtOf(world, ref)), refresh = () => world.refresh(job.hand);
  for (const way of job.ways) for (const elbow of elbows) {
    entry.joints = structuredClone(saved);
    refresh();
    const out = way.way(), spot = handSpot(world, job.on, way.segments, way.from(), out, way.radius);
    if (!spot) continue;
    reachFigure(world, {elbow, palm: {direction: out.clone().negate()}, fingers: null}, job.hand, spot.addScaledVector(out.clone().normalize(), lift), refresh);
    const gap = handGap(shapeOf(world, job.on), pointOf(world, job.hand, job.hand.point), way.segments) * 100;
    const press = skinPress(mine, theirs, armOf(job.hand.point)) * 100, score = gap + Math.max(0, press - SOFT * 100 / 2) * 3;
    const done = gap <= HAND_GAP && press <= SOFT * 100 / 2;
    if (!best || score < best.score) best = {score, done, joints: structuredClone(entry.joints)};
    if (done) return best;
  }
  return best;
}
