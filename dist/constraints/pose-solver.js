// The constrained pose solve (978 round 3): an augmented Lagrangian outer loop round a damped Gauss-Newton
// (Levenberg-Marquardt) inner solve with box bounds, the textbook method for a smooth problem with equalities and
// inequalities (Nocedal and Wright, Numerical Optimization, ch. 17). Nothing here knows about bodies: a caller gives
// the unknowns, their bounds, a way to set them, and its terms, each read again at every trial point.
//
// A term is {key, kind, weight?, value: () => number}: kind 'eq' is held at 0, 'ineq' at 0 or below, 'soft' is only
// pulled toward 0 (a wish, such as staying near the start). The terms are asked for again at the start of each inner
// step, so a caller may change which pairs are near; a key keeps its multiplier while it is asked for.
// A term may name `who`, the owners whose unknowns can change it; with `ownerOf(j)` on the problem, the Jacobian
// reads a term again only for its owners' unknowns.

const PENALTY = 10;        // the first penalty weight on a broken equality or inequality
const GROWTH = 10;         // the penalty grows by this when a round did not shrink the worst break by a quarter
const PENALTY_MAX = 1e7;
const STEP = 1e-3;         // the damping's start, relative to the curvature
const DIFFERENCE_STEP = 0.05;           // the finite-difference step, in each unknown's own unit, unless the problem gives its own (`difference`)
const REUSE = 3;           // steps a Jacobian is carried by Broyden's update before it is read again in full

/** Solve a dense symmetric positive definite system by Cholesky; null when it is not positive definite. */
export function choleskySolve(matrix, rhs) {
  const size = rhs.length, lower = matrix.map(row => row.slice());
  for (let j = 0; j < size; j++) {
    let diagonal = lower[j][j];
    for (let k = 0; k < j; k++) diagonal -= lower[j][k] ** 2;
    if (!(diagonal > 0)) return null;
    lower[j][j] = Math.sqrt(diagonal);
    for (let i = j + 1; i < size; i++) {
      let sum = lower[i][j];
      for (let k = 0; k < j; k++) sum -= lower[i][k] * lower[j][k];
      lower[i][j] = sum / lower[j][j];
    }
  }
  const forward = new Array(size), out = new Array(size);
  for (let i = 0; i < size; i++) {
    let sum = rhs[i];
    for (let k = 0; k < i; k++) sum -= lower[i][k] * forward[k];
    forward[i] = sum / lower[i][i];
  }
  for (let i = size - 1; i >= 0; i--) {
    let sum = forward[i];
    for (let k = i + 1; k < size; k++) sum -= lower[k][i] * out[k];
    out[i] = sum / lower[i][i];
  }
  return out;
}

/** The residuals of the augmented Lagrangian for the terms as they read now, in the terms' order; with `keep` (an
 * earlier list) and `reads` (a test per term), a term that test refuses keeps its earlier residual unread. */
function residualsOf(terms, multipliers, penalty, keep = null, reads = null) {
  const root = Math.sqrt(penalty);
  return terms.map((term, i) => {
    if (keep && !reads(term)) return keep[i];
    const value = term.value(), weight = Math.sqrt(term.weight ?? 1), shift = (multipliers.get(term.key) ?? 0) / penalty;
    if (!Number.isFinite(value)) throw new Error(`pose solve: term ${term.key} reads ${value}`);
    if (term.kind === 'soft') return weight * value;
    if (term.kind === 'eq') return weight * root * (value + shift);
    return weight * root * Math.max(0, value + shift);
  });
}

const costOf = residuals => residuals.reduce((sum, each) => sum + each * each, 0) / 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** The Jacobian of the residuals by forward differences, one unknown at a time (`set(point, j)` sets unknown j only). */
function jacobianOf(problem, point, terms, multipliers, penalty, base) {
  const columns = [];
  for (let j = 0; j < point.length; j++) {
    const size = problem.difference ?? DIFFERENCE_STEP, step = point[j] + size <= problem.upper[j] ? size : -size, trial = point.slice();
    trial[j] += step;
    problem.set(trial, j);
    const owner = problem.ownerOf?.(j), moved = residualsOf(terms, multipliers, penalty, base, term => owner === undefined || !term.who || term.who.includes(owner));
    columns.push(moved.map((each, i) => (each - base[i]) / step));
    problem.set(point, j);
  }
  return columns;   // columns[j][i]: residual i against unknown j
}

/** The Jacobian for this step: read in full when the terms changed, after REUSE steps or a refused step, else the last
 * one carried by Broyden's rank-one update for the step just taken (Nocedal and Wright, ch. 11). */
function jacobianFor(problem, point, terms, multipliers, penalty, base, state) {
  const keys = terms.map(term => term.key).join('\n'), last = state.last;
  if (last && last.keys === keys && last.age < REUSE) {
    const move = point.map((each, j) => each - last.point[j]), length = move.reduce((sum, each) => sum + each * each, 0);
    if (length > 0) {
      const change = base.map((each, i) => each - last.base[i] - move.reduce((sum, step, j) => sum + last.columns[j][i] * step, 0));
      last.columns.forEach((column, j) => { for (let i = 0; i < column.length; i++) column[i] += change[i] * move[j] / length; });
    }
    state.last = {...last, point: point.slice(), base, age: last.age + 1};
    return last.columns;
  }
  const columns = jacobianOf(problem, point, terms, multipliers, penalty, base);
  state.last = {keys, columns, point: point.slice(), base, age: 0};
  return columns;
}

/** One damped Gauss-Newton step from point, tried with growing damping until the cost falls; the new point or null. */
function dampedStep(problem, point, terms, multipliers, penalty, state) {
  const base = residualsOf(terms, multipliers, penalty), cost = costOf(base), columns = jacobianFor(problem, point, terms, multipliers, penalty, base, state);
  const size = point.length, normal = Array.from({length: size}, () => new Array(size).fill(0)), gradient = new Array(size).fill(0);
  for (let j = 0; j < size; j++) {
    for (let k = j; k < size; k++) {
      let sum = 0;
      for (let i = 0; i < base.length; i++) sum += columns[j][i] * columns[k][i];
      normal[j][k] = normal[k][j] = sum;
    }
    for (let i = 0; i < base.length; i++) gradient[j] -= columns[j][i] * base[i];
  }
  for (let tries = 0; tries < 8; tries++) {
    const damped = normal.map((row, j) => row.map((each, k) => (j === k ? each * (1 + state.damping) + 1e-9 : each)));
    const move = choleskySolve(damped, gradient);
    if (move) {
      const trial = point.map((each, j) => clamp(each + move[j], problem.lower[j], problem.upper[j]));
      problem.set(trial);
      const tried = costOf(residualsOf(terms, multipliers, penalty));
      if (tried < cost - 1e-12) {
        state.damping = Math.max(1e-7, state.damping / 3);
        return {point: trial, cost: tried, gain: cost - tried};
      }
    }
    state.damping *= 4;
  }
  problem.set(point);
  if (state.last?.age) { state.last = null; return dampedStep(problem, point, terms, multipliers, penalty, state); }   // a carried Jacobian that found no step: read it in full once
  return downhill(problem, point, terms, multipliers, penalty, gradient, cost);
}

const DOWNHILL = [2, 1, 0.5, 0.25, 0.1];   // the largest move of one unknown tried straight downhill, largest first

/** When no damped step lowers the cost (a term that jumps near the point spoils the model's step), short steps straight
 * down the slope, the largest that lowers it (978 round 4): the new point or null. */
function downhill(problem, point, terms, multipliers, penalty, gradient, cost) {
  const largest = Math.max(...gradient.map(Math.abs));
  if (!(largest > 0)) return null;
  for (const most of DOWNHILL) {
    const trial = point.map((each, j) => clamp(each + gradient[j] * most / largest, problem.lower[j], problem.upper[j]));
    problem.set(trial);
    const tried = costOf(residualsOf(terms, multipliers, penalty));
    if (tried < cost - 1e-12) return {point: trial, cost: tried, gain: cost - tried};
  }
  problem.set(point);
  return null;
}

/** The worst break of the hard terms now: an equality's size, an inequality's amount above 0 (each in its own unit). */
export function worstBreak(terms) {
  return terms.reduce((worst, term) => {
    if (term.kind === 'soft') return worst;
    const value = term.value();
    return Math.max(worst, term.kind === 'eq' ? Math.abs(value) : Math.max(0, value));
  }, 0);
}

/** The sum of the hard terms' breaks now (each in its own unit): one break given up for another of the same size
 * leaves it level, so a point is not taken as better for trading the lips for the hands. */
export function totalBreak(terms) {
  return terms.reduce((sum, term) => {
    if (term.kind === 'soft') return sum;
    const value = term.value();
    return sum + (term.kind === 'eq' ? Math.abs(value) : Math.max(0, value));
  }, 0);
}

/** How good a point is: the sum of its hard breaks first, then its soft cost (smaller is better on both); with its
 * worst single break for the report. */
function scoreOf(terms) {
  const soft = terms.reduce((sum, term) => (term.kind === 'soft' ? sum + (term.weight ?? 1) * term.value() ** 2 : sum), 0);
  return {total: totalBreak(terms), worst: worstBreak(terms), soft};
}

/** Whether a point's score beats another's: a smaller total break by more than `slack`, else a smaller soft cost. */
const beats = (a, b, slack) => (Math.abs(a.total - b.total) > slack ? a.total < b.total : a.soft < b.soft);

/** Solve: `problem` is {start, lower, upper, set(values, only?), terms(), done?(terms), rounds?, steps?,
 * slack?}. Returns {point, worst, rounds, steps} with the unknowns set to the best point found: the smallest total break,
 * and among totals within `slack` of each other the smallest soft cost. */
export function solveConstrained(problem) {
  let point = problem.start.slice(), penalty = PENALTY, steps = 0, rounds = 0;
  const multipliers = new Map(), state = {damping: STEP};
  problem.set(point);
  const slack = problem.slack ?? 1e-6;
  let best = {point: point.slice(), ...scoreOf(problem.terms())}, previous = best.worst;
  for (; rounds < (problem.rounds ?? 12); rounds++) {
    for (let inner = 0; inner < (problem.steps ?? 12); inner++, steps++) {
      const terms = problem.terms(), stepped = dampedStep(problem, point, terms, multipliers, penalty, state);
      if (!stepped) break;
      point = stepped.point;
      if (stepped.gain < 1e-9 * (1 + stepped.cost)) break;
    }
    const terms = problem.terms(), score = scoreOf(terms), worst = score.worst;
    if (beats(score, best, slack)) best = {point: point.slice(), ...score};
    if (problem.done?.(terms)) break;
    for (const term of terms) {
      if (term.kind === 'soft') continue;
      const value = term.value(), now = multipliers.get(term.key) ?? 0;
      multipliers.set(term.key, term.kind === 'eq' ? now + penalty * value : Math.max(0, now + penalty * value));
    }
    if (worst > previous * 0.75) penalty = Math.min(PENALTY_MAX, penalty * GROWTH);
    state.last = null;   // the multipliers and penalty moved: the residuals are new, and the damping starts again
    state.damping = STEP;
    previous = worst;
  }
  problem.set(best.point);
  return {point: best.point, worst: best.worst, rounds, steps, last: point};
}
