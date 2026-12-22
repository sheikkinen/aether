// An animal in the scene list (brief 948, addendum 13): its place (X, Y, Z, turn, size) and its move with the moment
// in it, shown in the same place and move blocks a figure uses; adding and removing one.
import {ANIMALS, animalClips, MAX_ANIMALS, restClip} from '../animals.js';
import {newAnimal, REACH, MAX_HEIGHT} from '../scene.js';
import {$, editor, status} from './context.js';
import {bounds, draw} from './view.js';
import {applyAll} from './figures.js';
import {range} from './range.js';

/** The scene's animals (none: an empty list). */
export const sceneAnimals = () => editor.state.animals || [];

/** The animal's line in the scene list. */
export const animalLabel = entry => ANIMALS[entry.model].name + ' · ' + entry.clip.replaceAll('_', ' ');

/** Pose and place every animal again and show the change. */
function changed() {
  applyAll();
  draw();
}

/** The chosen animal's place sliders and move block; `relabel` redraws the scene list when its move changes. */
export function animalControls(entry, relabel) {
  const place = $('placeControls'), move = $('moveControls');
  place.replaceChildren();
  move.replaceChildren();
  const slider = (parent, label, min, max, step, value, set) => range(parent, label, min, max, step, value, given => {
    set(given);
    changed();
  });
  ['X m', 'Y m', 'Z m'].forEach((label, i) => slider(place, label, i === 1 ? 0 : -REACH, i === 1 ? MAX_HEIGHT : REACH, .01,
    entry.position[i], value => { entry.position[i] = value; }));
  slider(place, 'Turn °', -180, 180, 1, entry.turn, value => { entry.turn = value; });
  slider(place, 'Size', .25, 4, .01, entry.size, value => { entry.size = value; });
  const clips = animalClips(entry.model), clip = clips.find(each => each.name === entry.clip) ?? clips[0];
  const menu = document.createElement('select');
  menu.setAttribute('aria-label', 'Move');
  menu.append(...clips.map(each => new Option(each.name.replaceAll('_', ' '), each.name)));
  menu.value = clip.name;
  menu.onchange = () => {
    entry.clip = menu.value;
    entry.time = 0;
    changed();
    relabel();
  };
  move.append(menu);
  slider(move, 'Moment s', 0, Math.max(0.01, clip.duration), 0.01, entry.time, value => { entry.time = value; });
}

/** A new animal of this model, standing at rest beside the others; gives its place in the list, or -1 when full. */
export function addAnimal(model) {
  if (sceneAnimals().length >= MAX_ANIMALS) return -1;
  const x = Math.min(REACH, Math.round((bounds().max.x + 1.2) * 100) / 100);
  editor.state.animals = [...sceneAnimals(), newAnimal(model, restClip(model), [x, 0])];
  changed();
  status('Added ' + ANIMALS[model].name);
  return editor.state.animals.length - 1;
}

/** Remove the chosen animal. */
export function removeAnimal() {
  const list = sceneAnimals();
  if (!list.length) return;
  const [gone] = list.splice(editor.animal, 1);
  if (!list.length) delete editor.state.animals;
  editor.animal = Math.max(0, editor.animal - 1);
  changed();
  status('Removed ' + ANIMALS[gone.model].name);
}
