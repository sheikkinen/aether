// The side panels: joint list and inspector, figure list, character, pose preset and look.
import {isSecondArm, JOINTS, PRESETS} from '../rig.js';
import {CHARACTERS} from '../characters.js';
import {wearsArms, wearsWings} from '../props.js';
import {MAX_FIGURES, MAX_HEIGHT, poseFigure, REACH} from '../scene.js';
import {$, editor, F, keepSelectionOnFigure, status} from './context.js';
import {bounds, draw, updateProjection, viewPreset} from './view.js';
import {applyAll, lookOf, whenTexturesLoad} from './figures.js';

whenTexturesLoad(error => error ? lookNote() : refresh());

/** A labelled slider with a number box, kept between min and max; change(value) runs on every change. */
export function range(parent, label, min, max, step, value, change) {
  const row = document.createElement('label');
  row.className = 'range-row';
  const title = document.createElement('span');
  title.textContent = label;
  const slider = document.createElement('input');
  slider.type = 'range';
  const number = document.createElement('input');
  number.type = 'number';
  for (const input of [slider, number]) {
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    input.setAttribute('aria-label', label);
  }
  const set = given => {
    if (!Number.isFinite(given)) return;
    const kept = Math.min(max, Math.max(min, given));
    slider.value = kept;
    number.value = kept;
    change(kept);
  };
  slider.addEventListener('input', () => set(Number(slider.value)));
  number.addEventListener('change', () => set(Number(number.value)));
  row.append(title, slider, number);
  parent.append(row);
}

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
  $('lookNote').textContent = figure.look === 'textured'
    ? (textures ? 'Wearing the drawn views (' + textures.views.map(view => view.name).join(', ') + ')' : 'Loading the drawn views… (bare until they arrive)')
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
  figurePanel();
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

/** The figure list (click one to edit it) and the active figure's X, Y, Z. */
function figurePanel() {
  const state = editor.state;
  $('figureList').replaceChildren(...state.figures.map((figure, i) => {
    const button = document.createElement('button');
    button.className = 'joint' + (i === state.active ? ' active' : '');
    button.textContent = (i + 1) + ' · ' + CHARACTERS[figure.character].name + ' · ' + figure.name;
    button.onclick = () => selectFigure(i);
    return button;
  }));
  $('figureAdd').disabled = state.figures.length >= MAX_FIGURES;
  $('figureRemove').disabled = state.figures.length < 2;
  const position = $('figurePosition');
  position.replaceChildren();
  ['X m', 'Y m', 'Z m'].forEach((label, i) => range(position, label, i === 1 ? 0 : -REACH, i === 1 ? MAX_HEIGHT : REACH, .01,
    F().position[i], value => {
      F().position[i] = value;
      if (i === 1) markCustom();
      refresh();
    }));
}

/** Make figure i the one being edited. */
function selectFigure(i) {
  editor.state.active = i;
  keepSelectionOnFigure();
  jointButtons();
  refresh();
  inspector();
  status('Editing figure ' + (i + 1) + ' · ' + CHARACTERS[F().character].name);
}

/** A new standing figure beside the others, of a character not yet in the scene (else the active one's). */
export function addFigure() {
  const state = editor.state;
  if (state.figures.length >= MAX_FIGURES) return;
  const x = Math.min(REACH, Math.round((bounds().max.x + .45) * 100) / 100);
  const other = Object.keys(CHARACTERS).find(id => id !== 'angel' && !state.figures.some(figure => figure.character === id)) || F().character;
  state.figures.push(poseFigure('standing', other, [x, 0]));
  selectFigure(state.figures.length - 1);
}

/** Remove the figure being edited (the last one stays). */
export function removeFigure() {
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
