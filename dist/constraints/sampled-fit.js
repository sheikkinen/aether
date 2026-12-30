// What a ball body learns from many poses (B-37). Two things are read, never listed by hand:
// - the parts that always touch (an upper arm and its shoulder, a thigh and the hips): a pair of parts whose balls
//   overlap in more than ALWAYS of the library's poses and seeded random poses within the joint limits. Their overlap is how a body is built, not a fault, so one figure's own
//   penalty leaves them out (as cuRobo and Herrmann et al. 2026 derive their self-collision exclusions); so are parts
//   joined at a joint (jointParts: a part and the nearest part up its joint chain that has balls), which Herrmann et al.
//   leave out too;
// - each ball's radius (balls.js): the least clearance its centre has in its own part's skin over the library's poses
//   (people's poses, as Herrmann et al. fit over recorded motion; random ones bend joints until the skin folds), so a ball
//   at a joint stays inside the skin as the joint bends and the skin there pinches
//   (docs/research/aether-b37/best-practices-outside-view.md).
import {JOINTS, PRESETS} from '../rig.js';
import {HUMAN_LIMITS} from '../joint-limits.js';
import {segmentOfJoint} from './overlap.js';

const ALWAYS = 0.9;     // the share of sampled poses a pair must overlap in to count as always touching
const RANDOM = 32;      // seeded random poses, beside the library's
const LIMIT = 0.005;    // metres: an overlap this deep counts (the one rule's limit)

/** A seeded random number source (mulberry32): the same poses on every machine. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The poses sampled: rest and each library pose, then (with `random`) RANDOM poses with every limited joint drawn
 * within its limits. */
function sampledPoses(random) {
  const draw = seeded(37), rest = Object.fromEntries(JOINTS.map(([id]) => [id, [0, 0, 0]]));
  const library = Object.values(PRESETS).map(preset => ({...rest, ...structuredClone(preset.joints)}));
  const drawn = Array.from({length: random ? RANDOM : 0}, () => ({...rest, ...Object.fromEntries(Object.entries(HUMAN_LIMITS)
    .map(([id, row]) => [id, row.map(([low, high]) => low + (high - low) * draw())]))}));
  return [rest, ...library, ...drawn];
}

/** The pairs of parts ("a|b", a before b) whose balls overlap in this pose. */
function overlappingPairs(balls, at) {
  const found = new Set();
  for (let i = 0; i < balls.length; i++) for (let k = i + 1; k < balls.length; k++) {
    const [a, b] = [balls[i].segment, balls[k].segment];
    if (a === b) continue;
    if (balls[i].radius + balls[k].radius - at[i].distanceTo(at[k]) > LIMIT) found.add(a < b ? `${a}|${b}` : `${b}|${a}`);
  }
  return found;
}

/** Pose the figure through the sampled poses, calling `visit()` in each, then put its joints back. `refresh` re-poses
 * it from `figure.joints`; `random` adds the random poses to the library's. */
export function throughPoses(figure, refresh, visit, random = false) {
  const was = figure.joints;
  for (const joints of sampledPoses(random)) {
    figure.joints = joints;
    refresh();
    visit();
  }
  figure.joints = was;
  refresh();
}

/** The pairs of a figure's parts joined at a joint: each part with balls and the nearest part up its joint chain that has
 * balls too (a mannequin's shoulder hangs off its chest joint, whose shapes are its waist's) ([`a|b`]). */
export function jointParts(balls) {
  const parent = Object.fromEntries(JOINTS.map(([id, , up]) => [id, up])), withBalls = new Set(balls.map(ball => ball.segment)), pairs = new Set();
  for (const [joint] of JOINTS) {
    const part = segmentOfJoint(joint);
    if (!withBalls.has(part)) continue;
    let up = parent[joint];
    while (up && (segmentOfJoint(up) === part || !withBalls.has(segmentOfJoint(up)))) up = parent[up];
    if (up) pairs.add([part, segmentOfJoint(up)].sort().join('|'));
  }
  return [...pairs].sort();
}

/** The pairs of a figure's parts that always touch: [`a|b`]. `place` gives the ball centres as posed now. */
export function touchingParts(balls, place, figure, refresh) {
  const counts = new Map();
  let poses = 0;
  throughPoses(figure, refresh, () => {
    poses++;
    for (const pair of overlappingPairs(balls, place())) counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }, true);
  return [...counts].filter(([, count]) => count > ALWAYS * poses).map(([pair]) => pair).sort();
}
