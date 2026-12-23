// The Viewpoints card (B-19), under Camera and folded at start: a subject (any figure, animal or prop), a shot size,
// an angle (Dutch with its roll), a side and a lens. Choosing any of them moves the camera to that shot at once; the
// figures do not move. The shot is kept in the scene as `camera.shot:` until the camera is moved by hand, and is
// solved again when the picture size changes, a constraint solve moves the figures, or a scene file names one.
import {ANGLES, DUTCH_ROLLS, LENSES, readShot, SHOT_SIZES, SIDES} from '../camera/shots.js';
import {applyShot} from '../camera/frame.js';
import {ANIMALS} from '../animals.js';
import {SCENE_PROPS} from '../scene-props.js';
import {$, editor, status} from './context.js';
import {cameraFromState, draw} from './view.js';
import {nameOf} from './constraints-panel.js';

const MENUS = [['shotSize', SHOT_SIZES], ['shotAngle', ANGLES], ['shotSide', SIDES], ['shotLens', LENSES]];
const built = () => ({rigs: editor.rigs, animals: editor.animals, props: editor.props});

/** Every figure, animal and prop of the scene as [the name a shot uses, the label shown]. */
function subjectChoices(state) {
  if (!state) return [];   // the card is wired before the first scene is made
  return [...state.figures.map((figure, index) => [nameOf(state, {kind: 'figure', index}), figure.name]),
    ...(state.animals || []).map((animal, index) => [nameOf(state, {kind: 'animal', index}), ANIMALS[animal.model].name ?? animal.model]),
    ...(state.props || []).map((prop, index) => [nameOf(state, {kind: 'prop', index}), SCENE_PROPS[prop.model].name ?? prop.model])];
}

/** Fill a subject menu with the scene's subjects, keeping its choice when still there, else the `preferred`-th. */
function fillSubjects(menu, preferred) {
  const kept = menu.value, choices = subjectChoices(editor.state);
  menu.replaceChildren(...choices.map(([name, label]) => new Option(label, name)));
  menu.value = choices.some(([name]) => name === kept) ? kept : choices[Math.min(preferred, choices.length - 1)]?.[0] ?? '';
}

/** Fill both subject menus (the second prefers the scene's second subject). */
const fillBoth = () => ['shotSubject', 'shotSecond'].forEach((id, preferred) => fillSubjects($(id), preferred));

/** Show the second subject for a two-shot or over the shoulder, and the roll for a Dutch angle. */
function showRows() {
  const two = SHOT_SIZES[$('shotSize').value].subjects === 2;
  $('shotSecondRow').hidden = !two;
  $('shotSecondLabel').textContent = $('shotSize').value === 'over-the-shoulder' ? 'Looking at' : 'And';
  $('shotDutchRow').hidden = $('shotAngle').value !== 'dutch';
}

/** The shot the menus say. */
function menuShot() {
  const size = $('shotSize').value, two = SHOT_SIZES[size].subjects === 2;
  return {size, subject: two ? [$('shotSubject').value, $('shotSecond').value] : $('shotSubject').value, angle: $('shotAngle').value,
    side: $('shotSide').value, lens: $('shotLens').value, ...($('shotAngle').value === 'dutch' ? {dutch: Number($('shotDutch').value)} : {})};
}

/** The shot as the one line a scene file may hold. */
export function shotWords(shot) {
  const subject = [].concat(shot.subject ?? []);
  return [shot.size, shot.angle === 'dutch' ? `dutch ${Math.abs(shot.dutch)} ${shot.dutch > 0 ? 'left' : 'right'}` : shot.angle, shot.side,
    `${shot.lens} lens`, ...(subject.length ? ['on ' + subject.join(' and ')] : [])].join(', ');
}

/** Set the menus to a shot (one read from a scene file). */
function showShot(shot) {
  fillBoth();
  [$('shotSize').value, $('shotAngle').value, $('shotSide').value, $('shotLens').value] = [shot.size, shot.angle, shot.side, shot.lens];
  const subject = [].concat(shot.subject ?? []);
  if (subject[0]) $('shotSubject').value = subject[0].toLowerCase();
  if (subject[1]) $('shotSecond').value = subject[1].toLowerCase();
  if (shot.dutch) $('shotDutch').value = String(shot.dutch);
  showRows();
}

/** Solve the scene's shot on the figures as they stand and look through it; false when the scene names none. */
export function solveViewpoint(after = () => {}) {
  if (!editor.state.camera.shot) return false;
  applyShot(editor.state, built());
  editor.applying = true;
  cameraFromState();
  editor.applying = false;
  $('view').value = 'custom';
  $('projection').value = 'perspective';
  $('shotNote').textContent = 'In the scene file: shot: ' + shotWords(editor.state.camera.shot);
  after();
  draw();
  return true;
}

/** After a scene is loaded: solve the shot it names (a failure is reported, the camera's numbers kept) and show it. */
export function viewpointAfterLoad(after) {
  const shot = editor.state.camera.shot;
  if (!shot) return;
  try {
    showShot(shot);
    solveViewpoint(after);
  } catch (error) {
    delete editor.state.camera.shot;
    status(error.message, true);
  }
}

/** Take the menus' shot into the scene and move the camera to it. */
function applyViewpoint(after) {
  try {
    fillBoth();
    showRows();
    editor.state.camera.shot = readShot(menuShot(), editor.state);
    solveViewpoint(after);
    status('Viewpoint: ' + shotWords(editor.state.camera.shot));
  } catch (error) {
    status(error.message, true);
  }
}

/** Wire the card: its menus, Apply, and the subject lists kept up with the scene. `after` refreshes the side panels. */
export function setupViewpoints(after) {
  for (const [id, table] of MENUS) $(id).replaceChildren(...Object.entries(table).map(([key, {label}]) => new Option(label, key)));
  $('shotSize').value = 'medium';
  $('shotDutch').replaceChildren(...DUTCH_ROLLS.map(roll => new Option(`${Math.abs(roll)}° ${roll > 0 ? 'left' : 'right'}`, String(roll))));
  $('shotDutch').value = '15';
  fillBoth();
  ['shotSubject', 'shotSecond'].forEach((id, preferred) => {
    for (const event of ['pointerdown', 'focus']) $(id).addEventListener(event, () => fillSubjects($(id), preferred));   // the scene may have changed
  });
  for (const id of ['shotSubject', 'shotSecond', 'shotSize', 'shotAngle', 'shotDutch', 'shotSide', 'shotLens']) $(id).onchange = () => applyViewpoint(after);
  $('shotApply').onclick = () => applyViewpoint(after);
  showRows();
}
