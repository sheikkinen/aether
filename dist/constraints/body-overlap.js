// One overlap measure (B-37 phase 3), on the figures' ball bodies (balls.js): for two balls, how far they go into each
// other is r1 + r2 - d. That one distance answers both questions the pair words ask: a body must not pass into another,
// or into itself, deeper than the one limit (overlap above LIMIT), and a declared touch (a hand on a back, lips on lips)
// wants its two parts' balls to meet (the gap between them, -overlap, brought to about 0). Inside one figure, balls of the
// same part and of parts that always touch (sampled-fit.js) are left out: that overlap is how a body is built. Contact and
// passing-through as two ends of one distance, after Müller et al. 2021
// (docs/research/aether-b37/best-practices-outside-view.md). The real skin stays the judge of the result (skin-report.js).
import {bodyOf, placeBalls} from './balls.js';

const CLUSTER = 0.06;   // metres: the cell a part's balls are grouped in
export const LIMIT = 0.005;   // metres: the one limit, the same everywhere (the operator's half centimetre)

/** A figure's ball body placed as it is posed now: {balls, touching, at}. */
export function placedBody(world, index) {
  const figure = world.state.figures[index];
  const body = bodyOf(world.rigs[index], figure, () => world.refresh({kind: 'figure', index}));
  return {...body, at: placeBalls(body.balls)};
}

/** A sphere round some of a placed body's balls: {segment, members, centre, reach}. */
function sphereOf(body, segment, members) {
  const centre = members.reduce((sum, k) => sum.add(body.at[k]), body.at[members[0]].clone().multiplyScalar(0)).divideScalar(members.length);
  return {segment, members, centre, reach: Math.max(...members.map(k => centre.distanceTo(body.at[k]) + body.balls[k].radius))};
}

/** A placed body's balls grouped by part, each part with a sphere round all its balls and its balls again in
 * CLUSTER-sized cells of space with their own spheres, so far parts, then far cells, are passed over at once (978
 * round 2): [{segment, members, centre, reach, cells: [sphere]}] (kept on the placed body). */
function groupsOf(body) {
  if (body.groups) return body.groups;
  const bySegment = new Map();
  body.balls.forEach((ball, k) => { if (!bySegment.has(ball.segment)) bySegment.set(ball.segment, []); bySegment.get(ball.segment).push(k); });
  body.groups = [...bySegment].map(([segment, members]) => {
    const cells = new Map();
    for (const k of members) {
      const at = body.at[k], key = `${Math.floor(at.x / CLUSTER)},${Math.floor(at.y / CLUSTER)},${Math.floor(at.z / CLUSTER)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(k);
    }
    return {...sphereOf(body, segment, members), cells: [...cells.values()].map(each => sphereOf(body, segment, each))};
  });
  return body.groups;
}

/** Whether two spheres come within `near` of each other. */
const within = (one, other, near) => one.centre.distanceTo(other.centre) - one.reach - other.reach < near;

/** Each pair of cells of two placed bodies, of parts that `mine` and `theirs` allow, whose spheres (and their parts'
 * spheres) come within `near` of each other, as `visit(cell of a, cell of b)`; `near` may be a function, read again
 * for each pair. */
function nearGroups(a, b, mine, theirs, near, visit) {
  const reach = () => (typeof near === 'function' ? near() : near);
  for (const ga of groupsOf(a)) {
    if (!mine(a.balls[ga.members[0]])) continue;
    for (const gb of groupsOf(b)) {
      if (!theirs(b.balls[gb.members[0]]) || !within(ga, gb, reach())) continue;
      for (const ca of ga.cells) if (within(ca, gb, reach())) for (const cb of gb.cells) if (within(ca, cb, reach())) visit(ca, cb);
    }
  }
}

/** The deepest overlap (metres; 0 when clear) of the balls `mine` allows of one placed body into the balls `theirs` allows
 * of another (or of itself, when `own`: same-part and always-touching pairs left out), and where: {depth, from, into}.
 * The filters are read per part. */
export function overlapBetween(a, b, {mine = () => true, theirs = () => true, own = false} = {}) {
  let found = {depth: 0, from: null, into: null};
  nearGroups(a, b, mine, theirs, 0, (ga, gb) => {
    if (own && !apartInOne(a, a.balls[ga.members[0]], b.balls[gb.members[0]])) return;
    for (const i of ga.members) for (const k of gb.members) {
      const depth = a.balls[i].radius + b.balls[k].radius - a.at[i].distanceTo(b.at[k]);
      if (depth > found.depth) found = {depth, from: ga.segment, into: gb.segment};
    }
  });
  return found;
}

/** The summed overlap (metres) of every ball pair of two placed bodies (of one body with itself when `own`: same-part
 * and always-touching pairs left out, each pair once): the clearing pass's one penalty, max(0, r1 + r2 - d) per pair. */
export function overlapTotal(a, b, own = false) {
  let total = 0;
  nearGroups(a, b, () => true, () => true, 0, (ga, gb) => {
    if (own && (ga.segment >= gb.segment || !apartInOne(a, a.balls[ga.members[0]], b.balls[gb.members[0]]))) return;
    for (const i of ga.members) for (const k of gb.members) total += Math.max(0, a.balls[i].radius + b.balls[k].radius - a.at[i].distanceTo(b.at[k]));
  });
  return total;
}

/** The pairs of parts whose balls overlap, of two placed bodies (of one with itself when `own`, same-part and
 * always-touching pairs left out): [[part of a, part of b]], each pair once. */
export function overlappingPairs(a, b, own = false) {
  const found = new Map();
  nearGroups(a, b, () => true, () => true, 0, (ga, gb) => {
    const key = `${ga.segment}|${gb.segment}`;
    if (found.has(key) || (own && !apartInOne(a, a.balls[ga.members[0]], b.balls[gb.members[0]]))) return;
    for (const i of ga.members) for (const k of gb.members) if (a.balls[i].radius + b.balls[k].radius > a.at[i].distanceTo(b.at[k])) { found.set(key, [ga.segment, gb.segment]); return; }
  });
  return [...found.values()];
}

/** Whether two balls of one figure may not overlap: different parts that do not always touch. */
export const apartInOne = (body, ball, other) => ball.segment !== other.segment && !body.touching.has(ball.segment < other.segment ? `${ball.segment}|${other.segment}` : `${other.segment}|${ball.segment}`);

/** The gap (metres; negative: overlap) between the balls `mine` allows of one placed body and those `theirs` allows of
 * another: a declared touch is met when it is about 0. The filters are read per part. */
export function gapBetween(a, b, mine = () => true, theirs = () => true) {
  let gap = Infinity;
  nearGroups(a, b, mine, theirs, () => gap, (ga, gb) => {
    for (const i of ga.members) for (const k of gb.members) gap = Math.min(gap, a.at[i].distanceTo(b.at[k]) - a.balls[i].radius - b.balls[k].radius);
  });
  return gap;
}

/** How deep the parts `parts` (segment names) of figure `index` go, at most, into every other figure and into the rest of
 * their own body (metres; 0 when clear): {depth, from, into, figure (the index gone into)}. */
export function partsOverlap(world, index, parts) {
  const mineBody = placedBody(world, index), mine = ball => parts.includes(ball.segment);
  let worst = {...overlapBetween(mineBody, mineBody, {mine, own: true}), figure: index};
  world.state.figures.forEach((_, other) => {
    if (other === index) return;
    const found = overlapBetween(mineBody, placedBody(world, other), {mine});
    if (found.depth > worst.depth) worst = {...found, figure: other};
  });
  return worst;
}

/** The deepest ball overlap (metres; negative: the gap) of each pair of parts of two placed bodies that come within
 * `near` (of one body with itself when `own`: same-part and always-touching pairs left out, each pair once), for the
 * constrained solve (978 round 3): Map 'part of a|part of b' → depth. */
export function partOverlaps(a, b, own = false, near = 0.02) {
  const found = new Map();
  nearGroups(a, b, () => true, () => true, near, (ga, gb) => {
    if (own && (ga.segment >= gb.segment || !apartInOne(a, a.balls[ga.members[0]], b.balls[gb.members[0]]))) return;
    const key = `${ga.segment}|${gb.segment}`;
    let depth = found.get(key) ?? -Infinity;
    for (const i of ga.members) for (const k of gb.members) depth = Math.max(depth, a.balls[i].radius + b.balls[k].radius - a.at[i].distanceTo(b.at[k]));
    found.set(key, depth);
  });
  return found;
}
