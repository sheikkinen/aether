// One solve (B-36): every joint angle and root of the scene's figures moved together toward one score: each constraint's
// miss over its tolerance (measure.js), no ball of one body inside another's (balls.js), a figure's forearms and hands
// out of its own trunk, feet on the floor by their lowest ball, and a pull toward the pose the phases left. Damped least
// squares (Levenberg-Marquardt) with gradients by finite differences; a fixed count of steps, never a time, so the same
// scene gives the same pose. The real skin judges the result afterwards (skin-report.js).
import {characterBounds} from '../characters.js';
import {JOINTS} from '../rig.js';
import {clampJoint, HUMAN_LIMITS} from '../joint-limits.js';
import {measure} from './measure.js';
import {ballsOf, placeBalls} from './balls.js';
import {TRUNK} from './overlap.js';
import {figurePoint} from './points.js';

const JOINT_IDS = JOINTS.map(([id]) => id);
const REACHING = new Set(['forearmL', 'forearmR', 'handL', 'handR']);
const STEPS = 30;          // the cap: optimiser steps
const NUDGE = 0.5;         // degrees or centimetres: the finite-difference step
const STRAY = 20;          // degrees (or cm) from the start that cost as much as a constraint missed by its tolerance
const MARGIN = 0.3;        // cm: balls are kept this far apart, for the skin between them
const BALL_WEIGHT = 2;     // a ball 0.5 cm inside another costs as much as a constraint missed by its tolerance
const FLOOR_TOLERANCE = 1; // cm: a lowest ball this far off the floor costs one tolerance
const MET_WEIGHT = 3;      // a constraint's miss and its parts' pulls weigh this much against the rest
const TOUCHING = 0.03;     // metres: a hand or the lips this near the partner's skin after the phases touch it there
const CONTACT_TOLERANCE = 2; // cm: a touching point this far from its place costs one tolerance
const TOUCH_POINTS = ['leftHand', 'rightHand', 'lips'];
const APART_STEP = 0.01, APART_MOST = 0.4;   // metres: how the second figure is moved back before the solve

/** The unknowns: per figure, every joint's three angles (degrees) and the root's position (cm). */
function unknownsOf(figures) {
  const list = [];
  figures.forEach((figure, k) => {
    figure.joints ??= {};
    for (const joint of JOINT_IDS) for (let axis = 0; axis < 3; axis++) list.push({k, joint, axis});
    for (let axis = 0; axis < 3; axis++) list.push({k, joint: null, axis});
  });
  return list;
}

const readUnknown = (figures, {k, joint, axis}) => joint ? (figures[k].joints[joint] ?? [0, 0, 0])[axis] : figures[k].position[axis] * 100;

/** Write one unknown into its figure (joint angles kept inside the human limits). */
function writeUnknown(figures, {k, joint, axis}, value) {
  if (!joint) { figures[k].position[axis] = value / 100; return; }
  const angles = (figures[k].joints[joint] ?? [0, 0, 0]).slice();
  angles[axis] = value;
  figures[k].joints[joint] = clampJoint(HUMAN_LIMITS, joint, angles).angles;
}

/** The deepest overlap (cm, past MARGIN; 0 when apart) of each ball of `mine` with any ball of `theirs`. */
function overlapsOf(mine, mineAt, theirs, theirsAt, out, from, only = null, against = null) {
  for (let a = 0; a < mine.length; a++) {
    if (only && !only.has(mine[a].segment)) { out[from + a] = 0; continue; }
    let sum = 0;
    for (let b = 0; b < theirs.length; b++) {
      if (against && !against.has(theirs[b].segment)) continue;
      const reach = mine[a].radius + theirs[b].radius + MARGIN / 100, d = mineAt[a].distanceTo(theirsAt[b]);
      if (d < reach) sum += ((reach - d) * 100) ** 2;
    }
    out[from + a] = Math.sqrt(sum);   // every overlap counts, so the term changes smoothly
  }
}

/** The places the phases made touch: each hand or the lips within TOUCHING of another figure's balls, pinned to the
 * nearest point on that body's balls, kept in its ball's bone frame: [{i, point, node, local}]. */
function contactsOf(rigs, balls, at) {
  const out = [];
  rigs.forEach((rig, i) => TOUCH_POINTS.forEach(point => {
    const p = figurePoint(rig, point);
    let best = null;
    balls.forEach((theirs, j) => {
      if (j === i) return;
      theirs.forEach((ball, b) => {
        const gap = p.distanceTo(at[j][b]) - ball.radius;
        if (gap <= TOUCHING && (!best || gap < best.gap)) best = {gap, j, b};
      });
    });
    if (!best) return;
    const ball = balls[best.j][best.b], centre = at[best.j][best.b];
    const surface = p.clone().sub(centre).setLength(ball.radius).add(centre);
    out.push({i, point, node: ball.node, local: surface.applyMatrix4(ball.node.matrixWorld.clone().invert())});
  }));
  return out;
}

const ARM_PARTS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);

/** Whether any ball of one figure's body (arms left out: they wrap round the other) lies inside another's. */
function anyOverlap(balls, at) {
  const body = ball => !ARM_PARTS.has(ball.segment);
  return balls.some((mine, i) => balls.some((theirs, j) => j > i && mine.some((ball, a) => body(ball) && theirs.some((other, b) => body(other) && at[i][a].distanceTo(at[j][b]) < ball.radius + other.radius))));
}

/** Move the second figure back along the line between the roots until no ball of one body (arms aside) is inside the other's. */
function moveApart(world, figures, balls, at) {
  if (figures.length < 2) return;
  const [x0, , z0] = figures[0].position, [x1, , z1] = figures[1].position, length = Math.hypot(x1 - x0, z1 - z0) || 1;
  for (let moved = 0; moved < APART_MOST && anyOverlap(balls, at); moved += APART_STEP) {
    figures[1].position[0] += (x1 - x0) / length * APART_STEP;
    figures[1].position[2] += (z1 - z0) / length * APART_STEP;
    world.refresh({kind: 'figure', index: 1});
    placeBalls(balls[1], at[1]);
  }
}

/** The one solve's state for a solved world: its unknowns, balls, start values and how to read the residuals. */
function setUp(world, list) {
  const figures = world.state.figures, rigs = world.rigs.slice(0, figures.length), unknowns = unknownsOf(figures);
  const balls = rigs.map((rig, k) => ballsOf(rig, figures[k], () => world.refresh({kind: 'figure', index: k}))), at = balls.map(each => placeBalls(each)), start = unknowns.map(u => readUnknown(figures, u));
  const terms = list.filter(c => c.kind !== 'on_ground'), grounded = [...new Set(list.filter(c => c.kind === 'on_ground').map(c => c.who?.index))];
  const partCounts = terms.map(c => (measure(world, c).parts ?? []).length);
  const lowestBall = k => Math.min(...balls[k].map((ball, b) => at[k][b].y - ball.radius));
  const floorOffset = new Map(grounded.map(k => [k, lowestBall(k) - lowestReal(world.rigs[k])]));
  const contacts = contactsOf(rigs, balls, at);
  moveApart(world, figures, balls, at);
  const ballCount = balls.reduce((sum, each) => sum + each.length, 0);
  const size = contacts.length + terms.length + partCounts.reduce((sum, n) => sum + n, 0) + grounded.length + 2 * ballCount + unknowns.length;
  const labels = [...contacts.map(touch => `place ${touch.i} ${touch.point}`), ...terms.flatMap((c, t) => [c.kind, ...Array.from({length: partCounts[t]}, (_, q) => `${c.kind} part ${q}`)]),
    ...grounded.map(k => `floor ${k}`), ...balls.flatMap((mine, i) => [...mine.map(b => `${i} ${b.segment} in other`), ...mine.map(b => `${i} ${b.segment} in own trunk`)]),
    ...unknowns.map(u => `stray ${u.k} ${u.joint ?? 'root'} ${u.axis}`)];
  const repose = k => { world.refresh({kind: 'figure', index: k}); placeBalls(balls[k], at[k]); };
  const residuals = () => {
    const r = new Float64Array(size);
    let n = 0;
    for (const touch of contacts) {
      const place = touch.local.clone().applyMatrix4(touch.node.matrixWorld);
      r[n++] = figurePoint(rigs[touch.i], touch.point).distanceTo(place) * 100 / CONTACT_TOLERANCE * MET_WEIGHT;
    }
    terms.forEach((c, t) => {
      const m = measure(world, c), tol = c.within ?? m.tolerance ?? (m.unit === '°' ? 5 : 2), parts = m.parts ?? [];
      r[n++] = m.miss / tol * MET_WEIGHT;
      for (let q = 0; q < partCounts[t]; q++) r[n++] = (parts[q]?.pull ?? 0) * MET_WEIGHT;
    });
    for (const k of grounded) r[n++] = (lowestBall(k) - floorOffset.get(k)) * 100 / FLOOR_TOLERANCE;
    balls.forEach((mine, i) => {
      const worst = new Float64Array(mine.length);
      balls.forEach((theirs, j) => {
        if (i === j) return;
        const each = new Float64Array(mine.length);
        overlapsOf(mine, at[i], theirs, at[j], each, 0);
        for (let a = 0; a < mine.length; a++) worst[a] = Math.hypot(worst[a], each[a]);
      });
      for (let a = 0; a < mine.length; a++) r[n++] = worst[a] * BALL_WEIGHT;
      const own = new Float64Array(mine.length);
      overlapsOf(mine, at[i], mine, at[i], own, 0, REACHING, TRUNK);
      for (let a = 0; a < mine.length; a++) r[n++] = own[a] * BALL_WEIGHT;
    });
    unknowns.forEach((u, q) => { r[n++] = (readUnknown(figures, u) - start[q]) / STRAY; });
    return r;
  };
  return {figures, unknowns, start, residuals, repose, ballCount, labels, contacts};
}

/** The lowest point of a figure's real body (metres): where its skin meets the floor when it stands. */
const lowestReal = rig => characterBounds(rig).min.y;

const costOf = r => r.reduce((sum, value) => sum + value * value, 0);

/** Solve (A + lambda * diag(A)) x = b for a small dense symmetric A, by Gaussian elimination. */
function solveDamped(A, b, lambda) {
  const n = b.length, M = A.map((row, i) => row.slice()), x = b.slice();
  for (let i = 0; i < n; i++) M[i][i] += lambda * (A[i][i] + 1e-6);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]]; [x[i], x[p]] = [x[p], x[i]];
    for (let k = i + 1; k < n; k++) {
      const f = M[k][i] / M[i][i];
      if (!f) continue;
      for (let j = i; j < n; j++) M[k][j] -= f * M[i][j];
      x[k] -= f * x[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

/** The residuals' finite-difference Jacobian at the current values, column by unknown: [columns]. */
function jacobianOf(run, r0) {
  return run.unknowns.map(u => {
    const was = readUnknown(run.figures, u);
    writeUnknown(run.figures, u, was + NUDGE);
    run.repose(u.k);
    const moved = readUnknown(run.figures, u) - was, r = run.residuals();
    writeUnknown(run.figures, u, was);
    run.repose(u.k);
    return moved ? r.map((value, i) => (value - r0[i]) / moved) : new Float64Array(r0.length);
  });
}

/** Move every unknown by `step` (or back). */
function applyStep(run, values) {
  run.unknowns.forEach((u, q) => writeUnknown(run.figures, u, values[q]));
  run.figures.forEach((_, k) => run.repose(k));
}

/** The one solve on a world the phases have solved: {steps, before, after, largest: {figure, joint, degrees}}. */
export function oneSolve(world, list) {
  const run = setUp(world, list);
  let r = run.residuals(), cost = costOf(r), lambda = 1e-2, steps = 0;
  const before = cost;
  while (steps < STEPS) {
    steps++;
    const columns = jacobianOf(run, r), n = columns.length;
    const A = columns.map(a => columns.map(b => a.reduce((sum, value, i) => sum + value * b[i], 0)));
    const g = columns.map(a => -a.reduce((sum, value, i) => sum + value * r[i], 0));
    const now = run.unknowns.map(u => readUnknown(run.figures, u));
    let better = false;
    for (let tries = 0; tries < 10 && !better; tries++) {
      const step = solveDamped(A, g, lambda);
      applyStep(run, now.map((value, q) => value + step[q]));
      const tried = run.residuals(), triedCost = costOf(tried);
      if (triedCost < cost) { r = tried; cost = triedCost; lambda = Math.max(1e-4, lambda / 3); better = true; }
      else { applyStep(run, now); lambda *= 4; }
    }
    if (process.env.ONE_SOLVE_DEBUG) console.error('step', steps, cost.toFixed(1), lambda.toExponential(1));
    if (!better || n === 0) break;
  }
  if (process.env.ONE_SOLVE_DEBUG) {
    const top = [...r].map((value, i) => [value * value, run.labels[i]]).sort((x, y) => y[0] - x[0]).slice(0, 12);
    console.error('one solve left:', top.map(([v, l]) => `${l} ${v.toFixed(1)}`).join('; '));
  }
  return {steps, before, after: cost, balls: run.ballCount, largest: largestTurn(run)};
}

/** The largest change the solve made to one joint: {figure, joint, degrees}. */
function largestTurn(run) {
  let largest = {figure: null, joint: null, degrees: 0};
  run.unknowns.forEach((u, q) => {
    if (!u.joint) return;
    const degrees = Math.abs(readUnknown(run.figures, u) - run.start[q]);
    if (degrees > largest.degrees) largest = {figure: run.figures[u.k].name ?? `figure${u.k + 1}`, joint: u.joint, degrees};
  });
  return largest;
}

/** The report's line for a one solve. */
export function oneSolveLine(result) {
  const {largest} = result;
  return `one solve: ${result.steps} steps over ${result.balls} balls, score ${result.before.toFixed(1)} → ${result.after.toFixed(1)}, largest turn ${largest.figure}'s ${largest.joint} ${largest.degrees.toFixed(0)}°`;
}
