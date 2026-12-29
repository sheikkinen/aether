// Stage a built scene (B-24, shared by render.mjs and the render page): solve its constraints, frame its shot on the
// figures as solved, and list the report: one line per constraint, then each readable: warning, hands: line and
// overlap: line (B-25).
import {sceneBounds} from './scene.js';
import {resolvedConstraints, solveScene} from './constraints/solve.js';
import {readabilityLines} from './constraints/readable.js';
import {applyShot, solveShot} from './camera/frame.js';
import {gripLines} from './grips.js';
import {mouthLines} from './mouth.js';
import {heldHands, overlapLines} from './constraints/overlap.js';
import {askedContacts, askedLine} from './constraints/asked.js';
import {armLines} from './constraints/arm-contact.js';
import {lightsLines} from './lights.js';

/** Aim each close-up written as a shot (B-25) at the figures as solved: its camera's position, target, fov and roll. */
function aimCloseups(state, built) {
  const world = {state, rigs: built.rigs, animals: built.animals ?? [], props: built.props ?? []};
  for (const closeup of (state.closeups ?? []).filter(each => each.shot)) {
    const {position, target, fov, roll} = solveShot(closeup.shot, world, state.resolution);
    closeup.camera = {position, target, fov, ...(roll ? {roll} : {})};
  }
}

/** Solve and frame a read scene's built world in place: {solved (null without constraints), bounds, lines}. */
export function stageScene(state, built) {
  const solved = state.constraints?.length ? solveScene(state, built) : null;   // B-18: constraints posed into joints
  const bounds = solved ? sceneBounds(built.rigs, built.animals, built.props) : built.bounds;
  if (state.camera.shot) applyShot(state, built);   // B-19: the named shot, framed on the figures as solved
  aimCloseups(state, built);
  if (solved) state.constraint_report.push(...readabilityLines(state, solved.moves));   // B-21: solved.report is the same list
  const list = state.constraints?.length ? resolvedConstraints(state) : [], held = heldHands(list), asked = askedContacts(list);   // B-32: asked contacts
  const overlap = overlapLines(state.figures, built.rigs, held, asked, askedLine), arms = armLines(state.figures, built.rigs, asked);   // B-33: arms on their own line
  const bodies = solved ? [] : [...overlap.lines, ...arms.lines];   // B-35: a solved scene says it on the real skin (its skin: lines)
  const after = [...gripLines(state.figures, built.rigs), ...mouthLines(state.figures, built.rigs), ...bodies, ...lightsLines(state.lights)];   // B-34: lights last   // B-25
  if (after.length) (state.constraint_report ??= []).push(...after);
  return {solved, bounds, lines: solved ? solved.report.slice() : after, overlap: Math.max(overlap.deepest, arms.deepest), past: solved?.skinPast ?? null};
}
