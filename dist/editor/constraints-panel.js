// The Constraints card (B-18): the scene's constraints with met or missed beside each, measured again at every draw,
// so moving a slider after a solve marks what it breaks; Solve poses the scene to meet them; Add makes one from a kind
// and one or two clicks in the 3D view. Missed constraints show as red lines between their two points (never in
// exports or the depth and pose passes).
import * as T from '../vendor/three.module.js';
import {readConstraints, FIGURE_POINTS, KINDS} from '../constraints/refs.js';
import {guideEnds, measure, reportLine, constraintLabel} from '../constraints/measure.js';
import {reportScene, resolvedConstraints, solveScene, solveWorld} from '../constraints/solve.js';
import {painted, solvedWords, solvingWords} from '../solving-status.js';
import {jointIdsOfRig} from '../animal-rig.js';
import {ANIMALS} from '../animals.js';
import {propPoints} from '../scene-props.js';
import {PRESETS} from '../rig.js';
import {$, editor, status} from './context.js';
import {camera, canvas, scene} from './view.js';
import {pointIn} from '../constraints/points.js';
import {readabilityLines} from '../constraints/readable.js';
import {solveViewpoint} from './viewpoints-panel.js';

const ADDABLE = ['on_ground', 'distance', 'left_of', 'face', 'look_at', 'reach', 'contact', 'attach', 'sag', 'twist', 'arch', 'slump'];
const CLICKS = {on_ground: 1, sag: 1, twist: 1, arch: 1, slump: 1};   // B-21: a pose quality is one click on its figure
let picking = null;   // while adding: {kind, picks: [references]}

editor.guides = new T.Group();
editor.guides.name = 'Constraint guides';
scene.add(editor.guides);

/** The built entities of the editor, as a solve wants them. */
const built = () => ({rigs: editor.rigs, animals: editor.animals, props: editor.props});

/** The name a constraint uses for an entity: a figure's name when no other has it, else figureN; animalN; prop:<model> or propN. */
export function nameOf(state, {kind, index}) {
  if (kind === 'figure') {
    const name = state.figures[index].name, twins = state.figures.filter(figure => figure.name.toLowerCase() === name.toLowerCase()).length;
    return twins === 1 && !/[.\[\]]/.test(name) ? name.toLowerCase() : 'figure' + (index + 1);
  }
  if (kind === 'animal') return 'animal' + (index + 1);
  const model = state.props[index].model;
  return state.props.filter(prop => prop.model === model).length === 1 ? 'prop:' + model : 'prop' + (index + 1);
}

/** The entity a clicked object belongs to, or null. */
function entityAt(object) {
  for (let node = object; node; node = node.parent) {
    for (const [kind, list] of [['figure', editor.rigs], ['animal', editor.animals], ['prop', editor.props]]) {
      const index = list.findIndex(item => item.actor === node);
      if (index >= 0) return {kind, index};
    }
  }
  return null;
}

/** The point names offered for picking on an entity. */
function pickable({kind, index}) {
  if (kind === 'figure') return Object.keys(FIGURE_POINTS);
  if (kind === 'animal') return jointIdsOfRig(ANIMALS[editor.state.animals[index].model].rig);
  return [...Object.keys(propPoints(editor.state.props[index])), 'top', 'centre'];
}

/** The reference a click picks: the nearest named point of what was hit (only of a `wanted` kind of entity, when
 * given), else the floor point under the pointer. */
function pickAt(event, wanted = null) {
  const box = canvas.getBoundingClientRect(), ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1), camera);
  for (const rig of editor.rigs) rig.actor.traverse(node => {   // a skin's bounds are kept from its first pose: raised arms fell outside them
    if (node.isSkinnedMesh) { node.computeBoundingSphere(); node.boundingBox && node.computeBoundingBox(); }
  });
  const hit = ray.intersectObjects(scene.children, true).find(each => each.object.visible && entityAt(each.object) && (!wanted || entityAt(each.object).kind === wanted));
  if (!hit) {
    const floor = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
    return floor ? floor.toArray().map(n => Math.round(n * 100) / 100) : null;
  }
  const entity = entityAt(hit.object), world = solveWorld(editor.state, built()), name = nameOf(editor.state, entity);
  const nearest = pickable(entity).map(point => [point, pointIn(world, {...entity, point}).distanceTo(hit.point)]).sort((a, b) => a[1] - b[1])[0];
  return nearest ? `${name}.${nearest[0]}` : name;
}

/** The constraint a kind makes from its picks. */
function constraintFrom(kind, [first, second]) {
  const whole = ref => typeof ref === 'string' ? ref.split('.')[0] : ref;
  if (kind === 'on_ground') return {on_ground: whole(first)};
  if (kind === 'twist') return {twist: whole(first), side: 'left', strength: 0.5};   // B-21: strength and side are edited in the YAML
  if (['sag', 'arch', 'slump'].includes(kind)) return {[kind]: whole(first), strength: 0.5};
  if (kind === 'reach') return {reach: first, target: second};
  if (kind === 'contact') return {contact: [first, second]};
  if (kind === 'attach') return {attach: first, to: second};   // B-20: a wrist, ankle or sole, then the prop's point
  if (kind === 'distance') return {distance: [whole(first), whole(second)], metres: 1};
  if (kind === 'left_of') return {left_of: [whole(first), whole(second)], from: 'camera'};
  if (kind === 'face') return {face: whole(first), toward: second};
  return {look_at: whole(first), target: second};
}

/** Take one click while adding; the last click adds the constraint when the scene accepts it. */
function takePick(event) {
  if (!picking) return;
  const ref = pickAt(event, picking.kind === 'attach' ? (picking.picks.length ? 'prop' : 'figure') : null);   // B-20: a body part, then the prop's point
  if (ref === null) return;
  picking.picks.push(ref);
  if (picking.picks.length < (CLICKS[picking.kind] ?? 2)) return status(`${picking.kind}: picked ${ref}; click the second point`);
  const made = constraintFrom(picking.kind, picking.picks), list = [...(editor.state.constraints ?? []), made];
  picking = null;
  if (list.slice(0, -1).some(other => constraintLabel(other) === constraintLabel(made))) return status('Already there: ' + constraintLabel(made), true);
  try {
    readConstraints(list, editor.state, Object.keys(PRESETS));
    editor.state.constraints = list;
    status('Added ' + constraintLabel(made));
  } catch (error) {
    status(error.message, true);
  }
  constraintControls();
}

/** Remove one constraint. */
function removeConstraint(index) {
  editor.state.constraints.splice(index, 1);
  if (!editor.state.constraints.length) delete editor.state.constraints;
  constraintControls();
}

/** One red line per missed constraint, between its two points. */
function drawGuides(world, list, results) {
  for (const line of editor.guides.children.splice(0)) line.geometry.dispose();
  list.forEach((c, i) => {
    if (results[i].met) return;
    const geometry = new T.BufferGeometry().setFromPoints(guideEnds(world, c));
    editor.guides.add(new T.Line(geometry, new T.LineBasicMaterial({color: 0xff5544, depthTest: false})));
  });
}

/** Measure every constraint as the scene stands and show the list; called before each draw. */
export function constraintControls() {
  const box = $('constraintList'), raw = editor.state.constraints ?? [];
  let list = [], results = [];
  try {
    list = resolvedConstraints(editor.state);
    const world = solveWorld(editor.state, built(), editor.state.halo);
    results = list.map(c => measure(world, c));
    drawGuides(world, list, results);
  } catch (error) {
    $('constraintNote').textContent = error.message;
  }
  box.replaceChildren(...raw.map((c, i) => {
    const row = document.createElement('div'), text = document.createElement('span'), remove = document.createElement('button');
    row.className = 'constraint ' + (results[i]?.met ? 'met' : 'missed');
    text.textContent = results[i] ? reportLine(i + 1, c, results[i]) : constraintLabel(c);
    Object.assign(remove, {textContent: '×', title: 'Remove this constraint', className: 'subdued', onclick: () => removeConstraint(i)});
    row.append(text, remove);
    return row;
  }));
  const missed = results.filter(r => !r.met).length;
  $('constraintNote').textContent = raw.length ? `${missed} of ${raw.length} missed` : 'None yet: Add one, or write them in the scene YAML.';
  if (raw.length && lastMissed !== null && missed !== lastMissed) status(missed ? `${missed} constraint(s) missed: see the red lines` : 'Every constraint met', missed > 0);
  lastMissed = raw.length ? missed : null;
}

let lastMissed = null;   // the count shown last, so the status line follows a slider that breaks or mends one

/** Pose the scene to meet its constraints, then redraw everything (`refresh` from panels.js). The status bar says it
 * is solving and since when (B-35), then how long it took. */
async function solve(refresh) {
  if (!editor.state.constraints?.length) return status('No constraints to solve', true);
  const button = $('constraintSolve'), started = new Date();
  button.disabled = true;
  status(solvingWords(started));
  await painted();
  try {
    const {missed, moves} = solveScene(editor.state, built(), {halo: editor.state.halo});
    refresh();
    const unseen = solveViewpoint() ? readabilityLines(editor.state, moves) : [];   // B-21: framed by the shot, too small to see?
    status([missed ? `${missed} constraint(s) missed: see the red lines` : 'Every constraint met', ...unseen, solvedWords(started)].join(' · '), unseen.length > 0);
  } catch (error) {
    status(error.message, true);
  } finally {
    button.disabled = false;
  }
}

/** Wire the card: the kind menu, Add, Solve, picking clicks in the viewport, and re-measuring before every draw. */
export function setupConstraints(refresh) {
  $('constraintKind').replaceChildren(...ADDABLE.filter(kind => KINDS[kind]).map(kind => Object.assign(document.createElement('option'), {value: kind, textContent: kind.replace('_', ' ')})));
  $('constraintAdd').onclick = () => {
    picking = {kind: $('constraintKind').value, picks: []};
    status(`${picking.kind}: click ${CLICKS[picking.kind] === 1 ? 'the figure' : 'the first point'} in the view (Esc stops)`);
  };
  $('constraintSolve').onclick = () => solve(refresh);
  let down = null;
  canvas.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
  canvas.addEventListener('pointerup', event => {
    if (picking && down && Math.hypot(event.clientX - down[0], event.clientY - down[1]) < 4) takePick(event);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && picking) { picking = null; status('Adding stopped'); } });
  editor.onDraw = constraintControls;
}

export {reportScene};
