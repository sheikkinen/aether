// The side panels: the scene list (people and animals), joint list and inspector, character, pose preset and look.
import {isSecondArm, JOINTS, PRESETS} from '../rig.js';
import {CHARACTERS, characterReady} from '../characters.js';
import {ANIMAL_LIST, ANIMALS, animalReady, MAX_ANIMALS} from '../animals.js';
import {wearsArms, wearsWings} from '../props.js';
import {MAX_FIGURES, MAX_HEIGHT, poseFigure, REACH, sceneBounds} from '../scene.js';
import {$, editor, F, keepSelectionOnFigure, status} from './context.js';
import {draw, updateProjection, viewPreset} from './view.js';
import {applyAll, lookOf, whenTexturesLoad} from './figures.js';
import {range} from './range.js';
import {motionPanel} from './motion-panel.js';
import {addAnimal, animalControls, animalLabel, removeAnimal, sceneAnimals} from './animal-panel.js';
import {moveLabel} from '../motion-library.js';

whenTexturesLoad(error => error ? lookNote() : refresh());

/** Mark the active figure's pose as no longer a preset. */
export function markCustom() {
  F().preset = 'custom';
  $('preset').value = 'custom';
}

/** Show or hide what only the Angel has (its halo), the wings of any figure that has them, and the character's
 * description. */
function angelControls() {
  const angel = F().character === 'angel', wings = wearsWings(F()), extra = wings || wearsArms(F());
  $('haloRow').hidden = !angel;
  $('attachmentHeading').hidden = !extra;
  $('attachmentList').hidden = !extra;
  $('wingsMetric').hidden = !wings;
  $('characterNote').textContent = CHARACTERS[F().character].description;
}

/** The look menu (only the looks the character has) and the note under it. */
function lookNote() {
  const figure = F(), entry = CHARACTERS[figure.character], textures = editor.textures[figure.character];
  $('look').value = lookOf(figure);
  for (const option of $('look').options) {
    option.disabled = option.value !== 'mannequin' && (!entry.build || (option.value === 'textured' && !entry.texture && !entry.skin));
  }
  const failed = editor.textureErrors[figure.character];
  $('lookNote').textContent = figure.look === 'textured'
    ? editor.rigs[editor.state.active]?.bakedMaterial ? 'Wearing its baked skin'
    : (textures ? 'Wearing the drawn views (' + textures.views.map(view => view.name).join(', ') + ')'
      : failed ? failed + '. Shown bare.' : 'Loading the drawn views… (bare until they arrive)')
    : figure.look === 'bare' ? 'Clothing hidden, flat skin' : '';
}

/** Rebuild the figures and bring every panel and the viewport up to date with the scene. */
export function refresh() {
  const state = editor.state;
  applyAll();
  $('character').value = F().character;
  angelControls();
  $('floor').checked = state.floor;
  $('halo').checked = state.halo;
  $('skeleton').checked = state.skeleton;
  $('sceneName').textContent = F().name + (state.figures.length > 1 ? ' · ' + (state.active + 1) + ' of ' + state.figures.length : '');
  $('outSize').textContent = state.resolution.join(' × ');
  $('preset').value = F().preset;
  lookNote();
  $('resolution').value = state.resolution.join(',');
  $('projection').value = state.camera.projection;
  draw();
}

/** The joint list (wings under their own heading, Angel only); click one to edit it. */
export function jointButtons() {
  const joints = $('jointList'), attachments = $('attachmentList');
  joints.replaceChildren();
  attachments.replaceChildren();
  for (const [id, label, , indent] of JOINTS) {
    const wing = id.startsWith('wing'), second = isSecondArm(id);
    if ((wing && !wearsWings(F())) || (second && !wearsArms(F()))) continue;
    const button = document.createElement('button');
    button.className = 'joint' + (editor.selected === id ? ' active' : '');
    button.style.paddingLeft = (15 + (wing ? 0 : second ? (indent - 3) * 7 : indent * 7)) + 'px';
    button.innerHTML = '<span class="node"></span>';
    button.append(document.createTextNode(label));
    button.onclick = () => {
      editor.selected = id;
      jointButtons();
      inspector();
    };
    (wing || second ? attachments : joints).append(button);
  }
  $('jointCount').textContent = JOINTS.length;
}

/** The selected joint's X, Y, Z turns, the figure panel and the camera's lens. */
export function inspector() {
  const {selected, state} = editor, info = JOINTS.find(joint => joint[0] === selected);
  $('selectedTag').textContent = selected.toUpperCase();
  $('selectedName').textContent = info[1];
  const rotation = $('rotationControls');
  rotation.replaceChildren();
  ['X °', 'Y °', 'Z °'].forEach((label, i) => range(rotation, label, -180, 180, 1, F().joints[selected][i], value => {
    F().joints[selected][i] = value;
    markCustom();
    refresh();
  }));
  scenePanel();
  const lens = $('cameraControls');
  lens.replaceChildren();
  range(lens, 'FOV °', 15, 95, 1, state.camera.fov, value => {
    state.camera.fov = value;
    updateProjection();
    draw();
  });
  range(lens, 'Ortho', .6, 12, .1, state.camera.orthoScale, value => {
    state.camera.orthoScale = value;
    updateProjection();
    draw();
  });
}

/** The scene list: every figure, then every animal; the chosen one's place and move blocks, and what only a figure has
 * shown or hidden (brief 948, addendum 13). */
function scenePanel() {
  const state = editor.state, animals = sceneAnimals();
  if (!animals.length) editor.picked = 'figure';
  const animal = editor.picked === 'animal' ? animals[editor.animal] : null;
  const row = (text, chosen, pick, kind) => {
    const button = document.createElement('button');
    button.className = 'joint ' + kind + (chosen ? ' active' : '');
    button.textContent = text;
    button.onclick = pick;
    return button;
  };
  $('sceneList').replaceChildren(
    ...state.figures.map((figure, i) => row(figureLabel(figure, i),
      !animal && i === state.active, () => selectFigure(i), 'figure')),
    ...animals.map((entry, i) => row(animalLabel(entry), animal === entry, () => selectAnimal(i), 'animal')));
  addButtons();
  $('figureOnly').hidden = $('jointInspector').hidden = Boolean(animal);
  $('selectedTag').textContent = animal ? ANIMALS[animal.model].name.toUpperCase() : editor.selected.toUpperCase();
  if (animal) {
    $('sceneName').textContent = animalLabel(animal);
    animalControls(animal, () => {
      scenePanel();
      status('Editing ' + animalLabel(animal));
    });
  } else figureControls();
}

/** A figure's line in the scene list: its number, character, and its move if it has one, else its pose's name. */
function figureLabel(figure, i) {
  return (i + 1) + ' · ' + CHARACTERS[figure.character].name + ' · ' + (figure.motion?.clip ? moveLabel(figure.motion.clip) : figure.name);
}

/** Add is open while the chosen kind has room; Remove while the chosen row can go (the last figure stays). */
function addButtons() {
  const kind = $('addWhat').value.split(':')[0];
  const full = kind === 'animal' ? sceneAnimals().length >= MAX_ANIMALS : editor.state.figures.length >= MAX_FIGURES;
  $('sceneAdd').disabled = !kind || full;
  $('sceneRemove').disabled = editor.picked === 'figure' && editor.state.figures.length < 2;
}

/** The active figure's X, Y, Z and its move block. */
function figureControls() {
  const position = $('placeControls');
  position.replaceChildren();
  ['X m', 'Y m', 'Z m'].forEach((label, i) => range(position, label, i === 1 ? 0 : -REACH, i === 1 ? MAX_HEIGHT : REACH, .01,
    F().position[i], value => {
      F().position[i] = value;
      if (i === 1) markCustom();
      refresh();
    }));
  motionPanel({moved: refresh, settled: () => {
    jointButtons();
    refresh();
    inspector();
  }});
}

/** Fill the add menu: people (each character) and animals, a missing model shown and not choosable. */
export function fillAddMenu() {
  const menu = $('addWhat');
  menu.append(new Option('Add…', ''));
  const group = (label, entries, kind, ready) => {
    const options = document.createElement('optgroup');
    options.label = label;
    for (const [id, name] of entries) {
      const option = new Option(name + (ready(id) ? '' : ' (model missing)'), kind + ':' + id);
      option.disabled = !ready(id);
      options.append(option);
    }
    menu.append(options);
  };
  group('People', Object.entries(CHARACTERS).map(([id, entry]) => [id, entry.name]), 'figure', characterReady);
  group('Animals', ANIMAL_LIST.map(({id, name}) => [id, name]), 'animal', animalReady);
  menu.value = '';
  menu.onchange = addButtons;
}

/** Make figure i the one being edited. */
function selectFigure(i) {
  editor.state.active = i;
  editor.picked = 'figure';
  keepSelectionOnFigure();
  jointButtons();
  refresh();
  inspector();
  status('Editing figure ' + (i + 1) + ' · ' + CHARACTERS[F().character].name);
}

/** Make animal i the one being edited. */
function selectAnimal(i) {
  editor.animal = i;
  editor.picked = 'animal';
  scenePanel();
  status('Editing ' + animalLabel(sceneAnimals()[i]));
}

/** Add what the add menu names: a person standing beside the others, or an animal at rest beside them. */
export function addToScene() {
  const [kind, id] = $('addWhat').value.split(':');
  $('addWhat').value = '';   // the menu names what to add next, never the chosen row
  if (kind === 'animal') {
    const at = addAnimal(id);
    if (at >= 0) selectAnimal(at);
    return;
  }
  const state = editor.state;
  if (kind !== 'figure' || state.figures.length >= MAX_FIGURES) return;
  const x = Math.min(REACH, Math.round((sceneBounds(editor.rigs).max.x + .45) * 100) / 100);   // beside the people, in view
  state.figures.push(poseFigure('standing', id, [x, 0]));
  selectFigure(state.figures.length - 1);
}

/** Remove the chosen row: an animal, or a figure (the last one stays). */
export function removeFromScene() {
  if (editor.picked === 'animal') {
    removeAnimal();
    if (!sceneAnimals().length) selectFigure(editor.state.active);
    else scenePanel();
    return;
  }
  const state = editor.state;
  if (state.figures.length < 2) return;
  state.figures.splice(state.active, 1);
  selectFigure(Math.max(0, state.active - 1));
}

/** Put the active figure in a pose, keeping where it stands on the floor; a lone figure is framed again. */
export function setPreset(key) {
  if (!PRESETS[key]) return;
  const state = editor.state, figure = F();
  const next = poseFigure(key, PRESETS[key].character || figure.character, [figure.position[0], figure.position[2]]);
  state.figures[state.active] = next;
  keepSelectionOnFigure();
  applyAll();
  jointButtons();
  if (state.figures.length === 1) viewPreset(key === 'reclining' ? 'head' : 'studio');
  refresh();
  inspector();
  status('Loaded ' + next.name);
}

/** Give the active figure another character, keeping its pose. */
export function setCharacter(character) {
  F().character = character;
  applyAll();
  keepSelectionOnFigure();
  jointButtons();
  refresh();
  inspector();
  status('Character: ' + $('character').selectedOptions[0].textContent);
}
