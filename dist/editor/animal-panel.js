// The animal panel: the scene's animals (click one to edit it), adding and removing, and the edited one's model, move,
// moment in the move, place, turn and size.
import {ANIMAL_LIST, ANIMALS, animalClips, animalReady, MAX_ANIMALS, restClip} from '../animals.js';
import {newAnimal, REACH, MAX_HEIGHT} from '../scene.js';
import {$, editor, status} from './context.js';
import {bounds, draw} from './view.js';
import {applyAll} from './figures.js';
import {range} from './range.js';

const entries = () => editor.state.animals || [];

/** Fill the model menu: every animal, a missing model shown and not choosable. */
export function fillAnimalMenu() {
  for (const {id, name} of ANIMAL_LIST) {
    const option = new Option(name + (animalReady(id) ? '' : ' (model missing)'), id);
    option.disabled = !animalReady(id);
    $('animalModel').add(option);
  }
  $('animalModel').value = ANIMAL_LIST.find(({id}) => animalReady(id))?.id ?? '';
}

/** Pose and place every animal again and show the change. */
function changed() {
  applyAll();
  draw();
}

/** The list of the scene's animals and the edited one's controls. */
export function animalPanel() {
  const list = entries();
  editor.animal = Math.min(editor.animal, Math.max(0, list.length - 1));
  $('animalList').replaceChildren(...list.map((entry, i) => {
    const button = document.createElement('button');
    button.className = 'joint' + (i === editor.animal ? ' active' : '');
    button.textContent = (i + 1) + ' · ' + ANIMALS[entry.model].name + ' · ' + entry.clip;
    button.onclick = () => {
      editor.animal = i;
      animalPanel();
    };
    return button;
  }));
  $('animalAdd').disabled = list.length >= MAX_ANIMALS || !$('animalModel').value;
  $('animalRemove').disabled = !list.length;
  controls(list[editor.animal]);
}

/** The edited animal's move menu and sliders (nothing when the scene has no animal). */
function controls(entry) {
  const panel = $('animalControls');
  panel.replaceChildren();
  if (!entry) return;
  const clips = animalClips(entry.model), clip = clips.find(each => each.name === entry.clip) ?? clips[0];
  const menu = document.createElement('select');
  menu.setAttribute('aria-label', 'Move');
  menu.append(...clips.map(each => new Option(each.name.replaceAll('_', ' '), each.name)));
  menu.value = clip.name;
  menu.onchange = () => {
    entry.clip = menu.value;
    entry.time = 0;
    changed();
    animalPanel();
  };
  const section = document.createElement('section');
  section.append(menu);
  panel.append(section);
  const slider = (label, min, max, step, value, set) => range(panel, label, min, max, step, value, given => {
    set(given);
    changed();
  });
  slider('Moment s', 0, Math.max(0.01, clip.duration), 0.01, entry.time, value => { entry.time = value; });
  ['X m', 'Y m', 'Z m'].forEach((label, i) => slider(label, i === 1 ? 0 : -REACH, i === 1 ? MAX_HEIGHT : REACH, .01, entry.position[i],
    value => { entry.position[i] = value; }));
  slider('Turn °', -180, 180, 1, entry.turn, value => { entry.turn = value; });
  slider('Size', .25, 4, .01, entry.size, value => { entry.size = value; });
}

/** A new animal of the chosen model, standing at rest beside the figures. */
export function addAnimal() {
  const model = $('animalModel').value;
  if (!model || entries().length >= MAX_ANIMALS) return;
  const x = Math.min(REACH, Math.round((bounds().max.x + 1.2) * 100) / 100);
  editor.state.animals = [...entries(), newAnimal(model, restClip(model), [x, 0])];
  editor.animal = editor.state.animals.length - 1;
  changed();
  animalPanel();
  status('Added ' + ANIMALS[model].name);
}

/** Remove the edited animal. */
export function removeAnimal() {
  const list = entries();
  if (!list.length) return;
  const [gone] = list.splice(editor.animal, 1);
  if (!list.length) delete editor.state.animals;
  changed();
  animalPanel();
  status('Removed ' + ANIMALS[gone.model].name);
}
