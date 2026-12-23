// Stage a built scene (B-24, shared by render.mjs and the render page): solve its constraints, frame its shot on the
// figures as solved, and list the report: one line per constraint, then each readable: warning, hands: line and
// overlap: line (B-25).
import {sceneBounds} from './scene.js';
import {resolvedConstraints, solveScene} from './constraints/solve.js';
import {readabilityLines} from './constraints/readable.js';
import {applyShot} from './camera/frame.js';
import {gripLines} from './grips.js';
import {heldHands, overlapLines} from './constraints/overlap.js';

/** Solve and frame a read scene's built world in place: {solved (null without constraints), bounds, lines}. */
export function stageScene(state, built) {
  const solved = state.constraints?.length ? solveScene(state, built) : null;   // B-18: constraints posed into joints
  const bounds = solved ? sceneBounds(built.rigs, built.animals, built.props) : built.bounds;
  if (state.camera.shot) applyShot(state, built);   // B-19: the named shot, framed on the figures as solved
  if (solved) state.constraint_report.push(...readabilityLines(state, solved.moves));   // B-21: solved.report is the same list
  const held = state.constraints?.length ? heldHands(resolvedConstraints(state)) : new Map();
  const overlap = overlapLines(state.figures, built.rigs, held), after = [...gripLines(state.figures, built.rigs), ...overlap.lines];   // B-25
  if (after.length) (state.constraint_report ??= []).push(...after);
  return {solved, bounds, lines: solved ? solved.report.slice() : after, overlap: overlap.deepest};
}
