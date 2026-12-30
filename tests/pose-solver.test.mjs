// The constrained pose solve's core (978 round 3) on small problems with known answers: no bodies, no scene.
import assert from 'node:assert/strict';
import {choleskySolve, solveConstrained} from '../dist/constraints/pose-solver.js';

/** A problem over plain numbers: `set` copies the unknowns into `at`. */
function numbers(start, lower, upper, terms, extra = {}) {
  const at = start.slice();
  return {start, lower, upper, set: (values, only) => { if (only === undefined) values.forEach((each, i) => { at[i] = each; }); else at[only] = values[only]; }, terms: () => terms(at), ...extra};
}

// Cholesky on a known system.
const solved = choleskySolve([[4, 2], [2, 3]], [2, 1]);
assert.ok(Math.abs(solved[0] - 0.5) < 1e-12 && Math.abs(solved[1]) < 1e-12, 'cholesky solves 4x+2y=2, 2x+3y=1');
assert.equal(choleskySolve([[1, 2], [2, 1]], [1, 1]), null, 'an indefinite matrix is refused');

// An equality held exactly while a soft wish pulls away: nearest point to (2, 2) on the line x + y = 1 is (0.5, 0.5).
{
  const problem = numbers([0, 0], [-10, -10], [10, 10], at => [
    {key: 'line', kind: 'eq', value: () => at[0] + at[1] - 1},
    {key: 'x', kind: 'soft', value: () => at[0] - 2}, {key: 'y', kind: 'soft', value: () => at[1] - 2}]);
  const out = solveConstrained(problem);
  assert.ok(Math.abs(out.point[0] - 0.5) < 1e-3 && Math.abs(out.point[1] - 0.5) < 1e-3, `equality met with the wish: ${out.point}`);
  assert.ok(out.worst < 1e-4, 'the equality is held, not traded against the wish');
}

// An inequality: stay outside a unit circle round the origin while wishing to be at (0.2, 0): ends on the circle.
{
  const problem = numbers([0.5, 0.5], [-10, -10], [10, 10], at => [
    {key: 'outside', kind: 'ineq', value: () => 1 - Math.hypot(at[0], at[1])},
    {key: 'x', kind: 'soft', value: () => at[0] - 0.2}, {key: 'y', kind: 'soft', value: () => at[1]}]);
  const out = solveConstrained(problem);
  assert.ok(Math.abs(Math.hypot(out.point[0], out.point[1]) - 1) < 1e-3, `on the circle: ${out.point}`);
}

// Bounds: the wish lies outside the box, the answer stays on its edge.
{
  const problem = numbers([0], [-1], [1], at => [{key: 'x', kind: 'soft', value: () => at[0] - 5}]);
  assert.equal(solveConstrained(problem).point[0], 1, 'a bound is never crossed');
}

// A two-link arm (unit links, angles in degrees) puts its tip on (1, 1) and keeps its elbow below y = 0.9.
{
  const rad = Math.PI / 180, tip = at => [Math.cos(at[0] * rad) + Math.cos((at[0] + at[1]) * rad), Math.sin(at[0] * rad) + Math.sin((at[0] + at[1]) * rad)];
  const problem = numbers([10, 10], [-180, 0], [180, 150], at => [
    {key: 'tipX', kind: 'eq', value: () => tip(at)[0] - 1}, {key: 'tipY', kind: 'eq', value: () => tip(at)[1] - 1},
    {key: 'elbow', kind: 'ineq', value: () => Math.sin(at[0] * rad) - 0.9},
    {key: 'still', kind: 'soft', weight: 1e-4, value: () => at[0] - 10}]);
  const out = solveConstrained(problem), [x, y] = tip(out.point);
  assert.ok(Math.hypot(x - 1, y - 1) < 1e-3, `tip on target: ${x}, ${y}`);
  assert.ok(Math.sin(out.point[0] * rad) <= 0.9 + 1e-3, 'elbow kept low');
}

console.log('pose-solver: ok');
