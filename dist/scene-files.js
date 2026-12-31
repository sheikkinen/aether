// The files a scene needs (B-24, shared with the command line): only the bodies, skins, animals and props the scene and
// its beats name, so the render page fetches and render.mjs decodes nothing the scene does not show.
import {CHARACTERS, skinsOf} from './characters.js';
import {ANIMALS} from './animals.js';
import {SCENE_PROPS} from './scene-props.js';
import {HAND_FILES, HAND_SKIN} from './hand-prop.js';
import {DEVIL_FILES} from './devil-models.js';
import {GENITAL_FILES} from './genital-prop.js';

/** What a raw (unchecked) scene and its beats name: {characters, textured, animals, props} as sets of ids, and
 * `hands` and `genitals`, whether a figure wears the hand or the genital prop; `devil`, the horns and tail props worn (B-30). */
export function namedModels(raw) {
  const figures = Array.isArray(raw?.figures) ? raw.figures : [];
  const beats = Array.isArray(raw?.beats) ? raw.beats : [];
  const animals = [raw?.animals, ...beats.map(beat => beat?.animals)].flatMap(list => Array.isArray(list) ? list : []);
  const characters = new Set(figures.map(figure => figure?.character ?? 'mannequin'));
  if (raw?.version === 1 || (!raw?.figures && raw?.joints)) characters.add(raw.character ?? 'angel');
  return {characters, textured: new Set(figures.filter(figure => figure?.look === 'textured').map(figure => figure.character)),
    hands: figures.some(figure => Array.isArray(figure?.props) && figure.props.some(entry => entry?.prop === 'hand')),
    devil: new Set(figures.flatMap(figure => Array.isArray(figure?.props) ? figure.props.map(entry => entry?.prop) : []).filter(prop => DEVIL_FILES[prop])),
    genitals: figures.some(figure => Array.isArray(figure?.props) && figure.props.some(entry => entry?.prop === 'genitals')),
    animals: new Set([...animals.map(entry => entry?.model), ...figures.flatMap(figure => CHARACTERS[figure?.character]?.animalOf?.(figure) ?? [])]),   // with a centaur's horse (B-39)
    props: new Set((Array.isArray(raw?.props) ? raw.props : []).map(entry => entry?.model))};
}

/** The file names under dist/ a scene needs, by what it names. */
export function neededFiles({characters, textured, animals, props, hands, genitals, devil = new Set()}) {
  const files = new Set(hands ? [...HAND_FILES, ...(textured.size ? [HAND_SKIN] : [])] : []);
  for (const prop of devil) DEVIL_FILES[prop].forEach(file => files.add(file));   // horns and tail (B-30)
  if (genitals) GENITAL_FILES.forEach(file => files.add(file));
  for (const id of characters) {
    const character = CHARACTERS[id];
    if (!character?.model) continue;
    files.add(character.model + '.json').add(character.model + '.bin').add(character.model + '.mouth.json');   // the mouth shapes, when there (mouth.js)
    if (textured.has(id)) skinsOf(character).forEach(entry => files.add(entry.file));
  }
  for (const id of animals) if (ANIMALS[id]) files.add(ANIMALS[id].file);
  for (const id of props) if (SCENE_PROPS[id] && !SCENE_PROPS[id].local) files.add(SCENE_PROPS[id].file);
  return files;
}
