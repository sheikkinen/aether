// The clearing pass (B-37 phase 4, the outside view's recommendation): after the pair words, the one penalty on the ball
// bodies (body-overlap.js overlapTotal) is lowered by steps down its slope over the joints of the parts that overlap and
// the figures' roots. Every constraint already met stays met, a foot on the floor within the one limit of it, and every
// touch a pair word declares (a hand on its partner, two trunks, two heads, a body on the arms that carry it;
// pairs.js declaredTouches) is held at 0. Then the real skin judges (skin-report.js); where it finds a part past the
// one limit, its deepest point is added as a temporary pair of balls and the pass runs once more. The balls stand in
// for the skin and miss some of it; the judge's point is what they missed. Pushing that point away from the nearest
// ball it went into can, on a thin part, drive it through to the far side: the judge reads it again after.
import * as T from '../vendor/three.module.js';
import {JOINTS} from '../rig.js';
import {gapBetween, LIMIT, overlapTotal, placedBody} from './body-overlap.js';
import {measure} from './measure.js';
import {segmentOfJoint} from './overlap.js';
import {placeBound} from './ball-binding.js';
import {skinLines} from './skin-report.js';
import {declaredTouches} from './pairs.js';

const TURNS = [4, 2, 1, 0.5, 0.25];           // degrees the steepest coordinate turns in one step, coarse to fine
const SHIFT_PER_DEGREE = 0.0025;         // metres a root moves for each degree of the turn size
const ROUNDS = 40;                       // steps down the slope at most
const PROBE = 0.25;                      // degrees each way to read a coordinate's slope
const BETTER = 1e-5;                     // metres of penalty a try must take off to be kept
const PARENT = Object.fromEntries(JOINTS.map(([id, , up]) => [id, up]));
const MOVES = Object.groupBy(JOINTS.filter(([id]) => id !== 'root'), ([id]) => segmentOfJoint(id));

/** The joints that move a part: its own and those up its chain to the root (the root's turn left out: tilting a whole
 * body made the carries and the kiss worse; the root moves only by its position). */
function jointsOf(part) {
  const out = new Set();
  for (const [own] of MOVES[part] ?? []) for (let joint = own; joint && joint !== 'root'; joint = PARENT[joint]) out.add(joint);
  return [...out];
}

/** A temporary pair of balls at a judge's fault: a point ball at the deepest point, bound as the nearest ball of its part
 * is, and a ball round the nearest ball of the part it went into, as wide as reaches the fault's depth past the point. */
function faultPair(bodies, fault) {
  const nearestOf = (index, segment) => {
    const body = bodies[index], own = body.balls.map((ball, k) => [ball, body.at[k]]).filter(([ball]) => ball.segment === segment);
    return own.length ? own.reduce((best, each) => (each[1].distanceTo(fault.at) < best[1].distanceTo(fault.at) ? each : best)) : null;
  };
  const going = nearestOf(fault.figures[0], fault.part), into = nearestOf(fault.figures[1], fault.segment);
  if (!going || !into) return null;
  const offset = fault.at.clone().sub(going[1]).applyQuaternion(nodeTurn(going[0].bound).invert());
  const pair = [{index: fault.figures[0], part: fault.part, radius: 0.001, bound: going[0].bound, offset},   // the deepest point itself
    {index: fault.figures[1], part: fault.segment, radius: into[1].distanceTo(fault.at) + fault.depth, bound: into[0].bound, offset: new T.Vector3()}];   // round the nearest ball it went into, reaching as far past the point as the point is deep: cleared only by moving the point out, away from that ball
  return pair;
}

/** The turn of the bone carrying most of a bound ball, as posed now. */
function nodeTurn(bound) {
  const heaviest = bound.reduce((best, each) => (each.weight > best.weight ? each : best));
  return heaviest.node.getWorldQuaternion(new T.Quaternion());
}

/** Where a temporary ball is now: its bound centre plus its offset turned with its heaviest bone. */
const placeExtra = ball => placeBound(ball.bound, new T.Vector3()).add(ball.offset.clone().applyQuaternion(nodeTurn(ball.bound)));

/** The pass's penalty for the pose now: the ball overlap between and within the figures, the temporary pairs' overlap,
 * and how far each kept touch has come apart (metres). */
function penalty(world, figures, extra, touches) {
  const bodies = world.state.figures.map((figure, index) => (figures.includes(index) ? placedBody(world, index) : null));
  let total = 0;
  for (const i of figures) {
    total += overlapTotal(bodies[i], bodies[i], true);
    for (const j of figures) if (j > i) total += overlapTotal(bodies[i], bodies[j]);
  }
  for (const [a, b] of extra) total += Math.max(0, a.radius + b.radius - placeExtra(a).distanceTo(placeExtra(b)));
  for (const {a, b} of touches) total += Math.max(0, gapBetween(bodies[a[0]], bodies[b[0]], ball => a[1].has(ball.segment), ball => b[1].has(ball.segment)));
  return {total, bodies};
}

/** The parts now overlapping something, per figure: index → Set of segments. */
function overlappingParts(bodies, figures, extra) {
  const parts = new Map(figures.map(index => [index, new Set()]));
  for (const i of figures) for (const j of figures) {
    const a = bodies[i], b = bodies[j];
    a.balls.forEach((ball, k) => b.balls.forEach((other, m) => {
      if ((i === j && (ball.segment === other.segment || a.touching.has([ball.segment, other.segment].sort().join('|')))) || (i === j && k >= m)) return;
      if (ball.radius + other.radius > a.at[k].distanceTo(b.at[m])) parts.get(i).add(ball.segment), parts.get(j).add(other.segment);
    }));
  }
  for (const fault of extra.flat()) parts.get(fault.index)?.add(fault.part);
  return parts;
}

/** The coordinates the pass may change now: each joint of an overlapping part on each axis, and each root on each axis
 * (a figure on the ground is kept there by its met on_ground). */
function coordinates(bodies, figures, extra) {
  const out = [];
  for (const [index, parts] of overlappingParts(bodies, figures, extra)) {
    if (!parts.size) continue;
    for (const joint of new Set([...parts].flatMap(jointsOf))) for (const axis of [0, 1, 2]) out.push({index, joint, axis});
    for (const axis of [0, 1, 2]) out.push({index, root: axis});
  }
  return out;
}

/** A coordinate's value now (degrees; a root's offset in its turn-size units) and a setter. */
function access(world, {index, joint, axis, root}) {
  const figure = world.state.figures[index];
  if (root !== undefined) return {get: () => figure.position[root] / SHIFT_PER_DEGREE, set: value => { figure.position[root] = value * SHIFT_PER_DEGREE; }};
  return {get: () => figure.joints?.[joint]?.[axis] ?? 0,
    set: value => { const angles = (figure.joints ??= {})[joint]?.slice() ?? [0, 0, 0]; angles[axis] = value; figure.joints[joint] = angles; }};
}

/** Set every coordinate to `values` and re-pose the figures they belong to. */
function setAll(world, coords, values) {
  coords.forEach((coord, k) => access(world, coord).set(values[k]));
  for (const index of new Set(coords.map(coord => coord.index))) world.refresh({kind: 'figure', index});
}

/** The penalty's slope along each coordinate (per degree), by a small step each way. */
function slope(world, coords, values, penalize) {
  return coords.map((coord, k) => {
    const {set} = access(world, coord), refresh = () => world.refresh({kind: 'figure', index: coord.index});
    set(values[k] + PROBE); refresh();
    const up = penalize();
    set(values[k] - PROBE); refresh();
    const down = penalize();
    set(values[k]); refresh();
    return (up - down) / (2 * PROBE);
  });
}

/** Lower the penalty by steps down its slope over all the coordinates at once, each step the largest turn (coarse to
 * fine) that lowers it with every kept constraint still met and every foot within the one limit of the floor it stood
 * on; returns the penalty left. */
function lower(world, kept, figures, extra, touches) {
  const start = new Map(kept.map(c => [c, measure(world, c)]));
  const holds = () => kept.every(c => { const now = measure(world, c);   // met; a foot on the floor is a touch, held within the one limit of where it was
    return now.met && (c.kind !== 'on_ground' || now.miss <= start.get(c).miss + LIMIT * 100); });
  const penalize = () => penalty(world, figures, extra, touches).total;
  let now = penalty(world, figures, extra, touches);
  for (let round = 0; round < ROUNDS && now.total > 0; round++) {
    const coords = coordinates(now.bodies, figures, extra), values = coords.map(coord => access(world, coord).get());
    const grad = slope(world, coords, values, penalize), steepest = Math.max(...grad.map(Math.abs));
    if (!(steepest > 0)) break;
    let moved = false;
    for (const turn of TURNS) {
      setAll(world, coords, values.map((value, k) => value - (grad[k] / steepest) * turn));
      const after = penalize();
      if (after < now.total - BETTER && holds()) { moved = true; break; }
    }
    if (!moved) { setAll(world, coords, values); break; }
    now = penalty(world, figures, extra, touches);
  }
  return now.total;
}

/** Clear a solved scene's pair figures (`figures`, indexes), keeping `kept` met, and judge it on the real skin; the
 * judge's faults come back once as temporary pairs. Returns the skin judgement of the final pose ({lines, past, faults}). */
export function clearScene(world, kept, figures) {
  const touches = declaredTouches(world, world.list);
  const judge = () => skinLines(world.state, world.rigs, world.list);
  lower(world, kept, figures, [], touches);
  const first = judge();
  if (first.past <= 0) return first;
  const bodies = world.state.figures.map((figure, index) => (figures.includes(index) ? placedBody(world, index) : null));
  const extra = first.faults.filter(fault => fault.figures.every(index => figures.includes(index))).map(fault => faultPair(bodies, fault)).filter(Boolean);
  if (!extra.length) return first;
  lower(world, kept, figures, extra, touches);
  return judge();
}
