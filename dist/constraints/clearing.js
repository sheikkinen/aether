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
import {gapBetween, LIMIT, overlappingPairs, overlapTotal, placedBody} from './body-overlap.js';
import {measure} from './measure.js';
import {placeOnGround} from './placement.js';
import {segmentOfJoint} from './overlap.js';
import {livePoint, skinLines} from './skin-report.js';
import {skinDepth, skinFor} from './skin-distance.js';
import {declaredTouches, pairHold, PAIR_KINDS} from './pairs.js';

const TURNS = [4, 2, 1, 0.5, 0.25, 0.1, 0.04];         // degrees the steepest coordinate turns in one step, coarse to fine
const SHIFT_PER_DEGREE = 0.0025;         // metres a root moves for each degree of the turn size
const ROUNDS = 40;                       // steps down the slope at most
const PROBE = 0.25;                      // degrees each way to read a coordinate's slope
const TOUCH_WEIGHT = 30;                 // a touch is one distance, an overlap sums over many ball pairs: a touch counts as much as this many
const FEEDBACK = 4;                      // rounds of the judge's points fed back, while each brings the worst part nearer
const SLACKS = [1.5, 2];                 // how far a pair word or foot may drift during a pass, times its limit (held again after it): narrow first, then wide from the same start if skin is still inside skin
const SKIN_WEIGHT = 100;                 // a followed point's depth in the real skin counts more than a touch's gap: clear first, then touch
const CLEARED = 0.02;                    // metres: a followed point this far out is dropped before the next pass
const READ = 0.05;                       // metres: how far out a followed point's skin is read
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

/** A judged point past the limit, to follow while the pose moves (round 2): the figure it is on and the one it went
 * into, its part and the part it went into, its vertices (livePoint) and the parts left out of its read. */
const spotOf = (fault, spot) => ({from: fault.figures[0], into: fault.figures[1], part: fault.part, segment: spot.into ?? fault.segment, source: spot.source, except: spot.except ?? null});

/** How deep a followed point is in the skin it went into now, metres (negative: outside), read on the real skin. */
const spotDepth = (world, spot) => skinDepth(skinFor(world.rigs[spot.into]), livePoint(spot.source, SPOT), spot.except, READ).depth;
const SPOT = new T.Vector3();

/** How far a declared touch is apart now (metres; negative: pressed in): the word's own gap, else the ball gap. */
const touchGap = (bodies, {a, b, gap}) => (gap ? gap() : gapBetween(bodies[a[0]], bodies[b[0]], ball => a[1].has(ball.segment), ball => b[1].has(ball.segment)));

/** The middle of some of a placed body's balls, by index (a new vector). */
const middleOf = (body, members) => members.reduce((sum, k) => sum.add(body.at[k]), new T.Vector3()).divideScalar(members.length);

/** A touch of one part (a hand) held where its word laid it (978 round 2: a hand slid from the back to the hips still
 * touched the trunk): the part's balls' middle kept in the partner's nearest bone, as a touch whose gap is how far it
 * has drifted (metres), or null for a touch of more parts. */
function anchored(world, touch) {
  if (!touch.a || touch.a[1].size !== 1) return null;
  const mine = placedBody(world, touch.a[0]), theirs = placedBody(world, touch.b[0]);
  const members = mine.balls.flatMap((ball, k) => (touch.a[1].has(ball.segment) ? [k] : [])), middle = middleOf(mine, members);
  const nearest = theirs.balls.map((ball, k) => [ball, k]).filter(([ball]) => touch.b[1].has(ball.segment))
    .reduce((best, [ball, k]) => (theirs.at[k].distanceTo(middle) < best.far ? {ball, far: theirs.at[k].distanceTo(middle)} : best), {ball: null, far: Infinity}).ball;
  if (!nearest || !members.length) return null;
  const bone = nearest.bound[0].node, laid = bone.worldToLocal(middle.clone());
  return {parts: [[touch.a[0], [...touch.a[1]][0]], [touch.b[0], nearest.segment]],
    gap: () => middleOf(placedBody(world, touch.a[0]), members).distanceTo(bone.localToWorld(laid.clone()))};
}

/** The parts of each declared touch, per figure: [[figure index, segment]]. */
const touchParts = ({a, b, parts}) => parts ?? [...[...a[1]].map(segment => [a[0], segment]), ...[...b[1]].map(segment => [b[0], segment])];

/** The pass's penalty for the pose now: the ball overlap between and within the figures, the followed points' depth in the real skin,
 * and how far each kept touch has come apart (metres). */
function penalty(world, figures, extra, touches) {
  const bodies = world.state.figures.map((figure, index) => (figures.includes(index) ? placedBody(world, index) : null));
  let total = 0;
  for (const i of figures) {
    total += overlapTotal(bodies[i], bodies[i], true);
    for (const j of figures) if (j > i) total += overlapTotal(bodies[i], bodies[j]);
  }
  for (const spot of extra) total += SKIN_WEIGHT * Math.max(0, spotDepth(world, spot));   // round 2: the real skin at each clipped point
  for (const touch of touches) total += TOUCH_WEIGHT * Math.max(0, touchGap(bodies, touch));
  return {total, bodies};
}

/** The parts now overlapping something, per figure: index → Set of segments. */
function overlappingParts(bodies, figures, extra) {
  const parts = new Map(figures.map(index => [index, new Set()]));
  for (const i of figures) for (const j of figures) if (j >= i) for (const [mine, theirs] of overlappingPairs(bodies[i], bodies[j], i === j)) parts.get(i).add(mine), parts.get(j).add(theirs);
  for (const spot of extra) parts.get(spot.from)?.add(spot.part), parts.get(spot.into)?.add(spot.segment);
  return parts;
}

/** The coordinates the pass may change now: each joint of an overlapping part or of a declared touch's part on each axis, and each root on each axis
 * (a figure on the ground is kept there by its met on_ground). */
function coordinates(bodies, figures, extra, touches) {
  const out = [], moving = overlappingParts(bodies, figures, extra);
  for (const [index, segment] of touches.flatMap(touchParts)) moving.get(index)?.add(segment);   // a touch's parts may move to stay touching
  for (const [index, parts] of moving) {
    if (!parts.size) continue;
    for (const joint of new Set([...parts].flatMap(jointsOf))) for (const axis of [0, 1, 2]) out.push({index, joint, axis});
    for (const axis of [0, 1, 2]) out.push({index, root: axis});
  }
  return out;
}

/** An angle in degrees brought into -180..180, the range a scene file holds (978: a turn past it made a file unreadable). */
const wrapped = degrees => degrees - 360 * Math.round(degrees / 360);

/** A coordinate's value now (degrees; a root's offset in its turn-size units) and a setter. */
function access(world, {index, joint, axis, root}) {
  const figure = world.state.figures[index];
  if (root !== undefined) return {get: () => figure.position[root] / SHIFT_PER_DEGREE, set: value => { figure.position[root] = value * SHIFT_PER_DEGREE; }};
  return {get: () => figure.joints?.[joint]?.[axis] ?? 0,
    set: value => { const angles = (figure.joints ??= {})[joint]?.slice() ?? [0, 0, 0]; angles[axis] = wrapped(value); figure.joints[joint] = angles; }};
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

/** The figures' joints and positions now, to come back to. */
const poseOf = (world, figures) => figures.map(index => structuredClone({joints: world.state.figures[index].joints, position: world.state.figures[index].position}));

/** Put the figures back as `pose` (from poseOf) had them. */
function setPose(world, figures, pose) {
  figures.forEach((index, k) => { Object.assign(world.state.figures[index], structuredClone(pose[k])); world.refresh({kind: 'figure', index}); });
}

/** Hold each pair word in `kept` that is no longer met again, by its own hold (pairs.js HOLDS), then stand
 * each figure whose feet left the floor by more than the one limit on it again (978 round 2: no figure floats); the
 * stage keeps the followed skin points between the parts the word itself brings together out as it goes (`avoid(pick)`:
 * cm inside skin of the points `pick` keeps). */
function restore(world, kept, avoid) {
  for (const c of kept) if (PAIR_KINDS.includes(c.kind) && !measure(world, c).met) {
    const own = new Set(declaredTouches(world, [c]).flatMap(touchParts).map(([index, segment]) => `${index}|${segment}`));
    pairHold(world, c, () => avoid(spot => own.has(`${spot.from}|${spot.part}`) && own.has(`${spot.into}|${spot.segment}`)))();
  }
  for (const c of kept) if (c.kind === 'on_ground' && c.who.kind === 'figure' && measure(world, c).miss > LIMIT * 100) {
    const height = () => world.state.figures[c.who.index].position[1] * world.rigs[c.who.index].actor.scale.x, before = height();
    placeOnGround(world, c);
    for (const carry of kept) if (carry.kind === 'carry' && carry.a.index === c.who.index) {   // the body carried goes up or down with its carrier
      const carried = world.state.figures[carry.b.index];
      carried.position = [carried.position[0], carried.position[1] + (height() - before) / world.rigs[carry.b.index].actor.scale.x, carried.position[2]];
      world.refresh(carry.b);
    }
  }
}

/** Lower the penalty by steps down its slope over all the coordinates at once, each step the largest turn (coarse to
 * fine) that lowers it; a pair word and a foot may drift to `slack` times their limit on the way, and are put back
 * after the pass (restore). Returns the penalty left. */
function lower(world, kept, figures, extra, touches, floor, slack) {
  const held = () => kept.every(c => {   // a pair word or a figure's feet may drift to `slack` times their limit, held again after the pass
    const now = measure(world, c);
    if (PAIR_KINDS.includes(c.kind)) return now.miss <= (now.tolerance ?? 2) * slack;
    return now.met && (c.kind !== 'on_ground' || now.miss <= floor.get(c) * slack);
  });
  const score = () => penalty(world, figures, extra, touches);
  const penalize = () => score().total;
  let now = score();
  for (let round = 0; round < ROUNDS && now.total > 0; round++) {
    const coords = coordinates(now.bodies, figures, extra, touches), values = coords.map(coord => access(world, coord).get());
    const grad = slope(world, coords, values, penalize), steepest = Math.max(...grad.map(Math.abs));
    if (!(steepest > 0)) break;
    let moved = false;
    const before = poseOf(world, figures);
    for (const turn of TURNS) {
      setAll(world, coords, values.map((value, k) => value - (grad[k] / steepest) * turn));
      if (penalize() < now.total - BETTER && held()) { moved = true; break; }
    }
    if (!moved) { setPose(world, figures, before); break; }
    now = score();
  }
  return now.total;
}

/** Clear a solved scene's pair figures (`figures`, indexes), keeping `kept` met, and judge it on the real skin; the
 * judge's points past the limit are followed in up to FEEDBACK more passes, for each drift in SLACKS in turn while skin
 * is still in skin. Returns the skin judgement of the best pose with every word met and every figure's feet within the
 * one limit of the floor ({lines, past, faults}). */
export function clearScene(world, kept, figures) {
  const declared = declaredTouches(world, world.list), touches = [...declared, ...declared.map(touch => anchored(world, touch)).filter(Boolean)];
  const judge = () => skinLines(world.state, world.rigs, world.list, {crossing: false});   // round 3: the crossing test fed this pass more points and it ended deeper (b33-embrace-only 6.8 mm against 4.6); the final judge keeps it
  const floor = new Map(kept.filter(c => c.kind === 'on_ground').map(c => [c, LIMIT * 100]));   // round 2: a foot stays within the one limit of the floor
  const allMet = () => kept.every(c => measure(world, c).met) && [...floor].every(([c, most]) => measure(world, c).miss <= most);
  const start = poseOf(world, figures);
  let best = null, judged = null;
  for (const slack of SLACKS) {   // a narrow drift first; a wider one, from the same start, only when the narrow one leaves skin inside skin
    if (best?.judged.past === 0) break;
    setPose(world, figures, start);
    const extra = [];
    const avoid = mine => extra.filter(mine).reduce((sum, spot) => sum + Math.max(0, spotDepth(world, spot)), 0) * 100;   // cm: the followed points `mine` picks, kept out while a word is held again
    const settled = () => { lower(world, kept, figures, extra, touches, floor, slack); restore(world, kept, avoid); return judge(); };   // the words and feet put back, then judged
    judged = settled();
    if (allMet() && (!best || judged.past < best.judged.past)) best = {judged, pose: poseOf(world, figures)};
    for (let round = 0; round < FEEDBACK && judged.past > 0; round++) {
      const following = extra.filter(spot => spotDepth(world, spot) > -CLEARED);   // a point well clear is followed no longer
      extra.length = 0; extra.push(...following);
      extra.push(...judged.faults.filter(fault => fault.figures.every(index => figures.includes(index)) && fault.spots?.length)
        .flatMap(fault => fault.spots.map(spot => spotOf(fault, spot))));
      judged = settled();
      if (allMet() && (!best || judged.past < best.judged.past)) best = {judged, pose: poseOf(world, figures)};
    }
  }
  if (!best) return judged;
  setPose(world, figures, best.pose);
  return best.judged;
}
