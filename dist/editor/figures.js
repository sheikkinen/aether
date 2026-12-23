// The figures' rigs in the 3D scene: one per figure, built for its character, placed, posed and dressed in its look;
// and the scene's animals and props, built from their files and placed.
import {setFigureHeight} from '../figure-height.js';
import {CHARACTERS, createCharacterRig, disposeCharacterRig, skinFor} from '../characters.js';
import {characterTextures} from '../texture.js';
import {dressFigure} from '../build-scene.js';
import {createAnimal, disposeAnimal, placeAnimal} from '../animals.js';
import {createSceneProp, disposeSceneProp, placeSceneProp} from '../scene-props.js';
import {editor, status} from './context.js';
import {readLocalFirst} from './local-files.js';
import {scene} from './view.js';

let texturesLoaded = () => {};

/** Run this when a character's drawn views have loaded (the panels redraw then). */
export function whenTexturesLoad(callback) {
  texturesLoaded = callback;
}

/** One rig per figure, of the figure's character in its skin; rigs of removed figures are thrown away. */
function syncRigs() {
  const {rigs} = editor;
  editor.state.figures.forEach((figure, i) => {
    if (rigs[i]?.character === figure.character && rigs[i].skin === skinFor(figure.character, figure.skin) && rigs[i].height === figure.height) return;
    if (rigs[i]) disposeCharacterRig(rigs[i]);
    rigs[i] = createCharacterRig(figure.character, figure.skin);
    setFigureHeight(rigs[i], figure.height);   // B-24: a figure's own height
    scene.add(rigs[i].actor, rigs[i].markers);
  });
  for (const extra of rigs.splice(editor.state.figures.length)) disposeCharacterRig(extra);
}

/** The look a figure wears: a character that can be undressed (build) may wear its own; others the mannequin. */
export function lookOf(figure) {
  return CHARACTERS[figure.character].build ? figure.look || 'mannequin' : 'mannequin';
}

/** One built animal per scene animal, of its model, posed and placed; animals of removed entries are thrown away. */
function syncAnimals() {
  const entries = editor.state.animals || [], built = editor.animals;
  entries.forEach((entry, i) => {
    if (built[i]?.id !== entry.model) {
      if (built[i]) disposeAnimal(built[i]);
      built[i] = createAnimal(entry.model);
      scene.add(built[i].actor);
    }
    placeAnimal(built[i], entry);
  });
  for (const extra of built.splice(entries.length)) disposeAnimal(extra);
}

/** One built prop per scene prop, of its model, placed; props of removed entries are thrown away. */
function syncSceneProps() {
  const entries = editor.state.props || [], built = editor.props;
  entries.forEach((entry, i) => {
    if (built[i]?.id !== entry.model) {
      if (built[i]) disposeSceneProp(built[i]);
      built[i] = createSceneProp(entry.model);
      scene.add(built[i].actor);
    }
    placeSceneProp(built[i], entry);
  });
  for (const extra of built.splice(entries.length)) disposeSceneProp(extra);
}

/** Place, dress and pose every figure's rig, and every animal and prop. */
export function applyAll() {
  syncRigs();
  syncAnimals();
  syncSceneProps();
  editor.state.figures.forEach((figure, i) => {
    const look = lookOf(figure);
    dressFigure(editor.rigs[i], figure, {look, textures: look === 'textured' && !editor.rigs[i].bakedMaterial ? texturesOf(figure.character) : null,   // a baked skin needs no drawn views
      halo: editor.state.halo});
  });
}

/** Read a picture file next to index.html as RGBA pixels. */
async function readPicture(id, file) {
  const answer = await readLocalFirst(file);
  if (!answer.ok) throw Error(`${CHARACTERS[id].name}'s ${file} is missing: put it beside index.html`);
  const bitmap = await createImageBitmap(await answer.blob());
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** A character's textured look once its drawn views are loaded; starts loading them the first time, then redraws. */
function texturesOf(id) {
  const {textures} = editor;
  if (id in textures) return textures[id];
  const entry = CHARACTERS[id].texture;
  textures[id] = null;
  if (!entry) return null;
  const names = Object.keys(entry.views);
  // the front view is needed; another missing view is left out
  Promise.all(names.map(name => readPicture(id, entry.views[name].picture).catch(error => name === 'front' ? Promise.reject(error) : null)))
    .then(found => {
      const pictures = {};
      names.forEach((name, i) => {
        if (found[i]) pictures[name] = found[i];
      });
      textures[id] = characterTextures(entry, pictures);
      texturesLoaded();
      status(CHARACTERS[id].name + ': textured');
    }, error => {
      editor.textureErrors[id] = error.message;
      texturesLoaded(error);
      status(error.message, true);
    });
  return null;
}

/** Forget drawn views that failed to load or are still loading, so the next draw tries again (after files are picked). */
export function forgetMissingViews() {
  for (const [id, textures] of Object.entries(editor.textures)) if (!textures) delete editor.textures[id];
  editor.textureErrors = {};
}

/** Throw every figure's rig away, so the next draw builds each again (a body file arrived for its character). */
export function rebuildFigures() {
  for (const rig of editor.rigs.splice(0)) disposeCharacterRig(rig);
}
