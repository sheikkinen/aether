// Clear path (B-36): a hand laid on another body may reach it through the partner's arm when that arm hangs tight at
// its side. After a hand is laid, its arm is read against the partner's arms on the ball bodies (balls.js); while it
// passes more than LIMIT into one, the partner's elbow on that side is lifted away from its own trunk, a step at a time,
// and the hand laid again; the try with the least overlap is kept. The same for every hand laid: embrace and carry.
import {ballsOf, placeBalls} from './balls.js';
import {jointPoint} from './points.js';
import {LIMIT} from './skin-distance.js';
import {clampJoint, HUMAN_LIMITS} from '../joint-limits.js';

const STEP = 10, MOST = 40;   // degrees: how far the partner's elbow is lifted per try, and at most
const SIDES = {L: {shoulder: 'shoulderL', elbow: 'elbowL', parts: ['upperArmL', 'forearmL']}, R: {shoulder: 'shoulderR', elbow: 'elbowR', parts: ['upperArmR', 'forearmR']}};

/** A figure's balls placed as it is posed now. */
function placedBalls(world, ref) {
  const figure = world.state.figures[ref.index], balls = ballsOf(world.rigs[ref.index], figure, () => world.refresh({kind: 'figure', index: ref.index}));
  return {balls, at: placeBalls(balls)};
}

/** How far (cm) the hand's arm passes into each of the partner's arms: {L, R}. */
function throughArms(world, job, armParts) {
  const mine = placedBalls(world, job.hand), theirs = placedBalls(world, job.on), out = {L: 0, R: 0};
  mine.balls.forEach((ball, a) => {
    if (!armParts.includes(ball.segment)) return;
    theirs.balls.forEach((other, b) => {
      const side = SIDES.L.parts.includes(other.segment) ? 'L' : SIDES.R.parts.includes(other.segment) ? 'R' : null;
      if (!side) return;
      const depth = (ball.radius + other.radius - mine.at[a].distanceTo(theirs.at[b])) * 100;
      if (depth > out[side]) out[side] = depth;
    });
  });
  return out;
}

/** The shoulder turn (axis, sign) that moves a figure's elbow farthest from its own chest, per STEP degrees. */
function liftOf(world, ref, side) {
  const figure = world.state.figures[ref.index], rig = world.rigs[ref.index], {shoulder, elbow} = SIDES[side];
  const was = (figure.joints[shoulder] ?? [0, 0, 0]).slice(), away = () => jointPoint(rig, elbow).distanceTo(jointPoint(rig, 'chest'));
  const base = away();
  let best = null;
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const angles = was.slice();
    angles[axis] += sign * STEP;
    figure.joints[shoulder] = clampJoint(HUMAN_LIMITS, shoulder, angles).angles;
    world.refresh(ref);
    const gain = away() - base;
    if (!best || gain > best.gain) best = {axis, sign, gain};
  }
  figure.joints[shoulder] = was;
  world.refresh(ref);
  return best;
}

/** Lift the partner's elbow out of a laid arm's way and lay the hand again (`lay`), keeping the try with the least
 * overlap; does nothing when the arm already keeps out of the partner's arms. */
export function clearPath(world, job, armParts, lay) {
  let through = throughArms(world, job, armParts);
  const side = through.L >= through.R ? 'L' : 'R';
  if (through[side] * 0.01 <= LIMIT) return;
  const partner = world.state.figures[job.on.index], mine = world.state.figures[job.hand.index], {shoulder} = SIDES[side];
  const lift = liftOf(world, job.on, side), start = (partner.joints[shoulder] ?? [0, 0, 0]).slice();
  let best = {depth: through[side], theirs: start, ours: structuredClone(mine.joints)};
  for (let lifted = STEP; lifted <= MOST; lifted += STEP) {
    const angles = start.slice();
    angles[lift.axis] += lift.sign * lifted;
    partner.joints[shoulder] = clampJoint(HUMAN_LIMITS, shoulder, angles).angles;
    world.refresh(job.on);
    lay();
    through = throughArms(world, job, armParts);
    if (through[side] < best.depth - 0.1) best = {depth: through[side], theirs: partner.joints[shoulder].slice(), ours: structuredClone(mine.joints)};
    if (best.depth * 0.01 <= LIMIT) break;
  }
  partner.joints[shoulder] = best.theirs;
  mine.joints = best.ours;
  world.refresh(job.on);
  world.refresh(job.hand);
}
