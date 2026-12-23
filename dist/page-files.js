// The files a scene needs, fetched from the site for the render page (B-24): the poses, then only the bodies, skins,
// animals and props the scene and its beats name, so a page for two mannequins loads no models at all.
import {load} from './vendor/js-yaml.mjs';
import {loadPoses} from './rig.js';
import {CHARACTERS, loadModels, skinsOf} from './characters.js';
import {ANIMALS, loadAnimals} from './animals.js';
import {SCENE_PROPS, loadSceneProps} from './scene-props.js';
import {characterTextures, VIEW_NAMES} from './texture.js';
import {fetchLocalFiles} from './local-fetch.js';

/** A fetched file as text, an ArrayBuffer or RGBA pixels (kind 'text', 'binary' or 'image'); null when missing. */
async function fetchFile(file, kind) {
  const answer = await fetch(file).catch(() => null);
  if (!answer?.ok) return null;
  if (kind === 'binary') return answer.arrayBuffer();
  if (kind === 'text') return answer.text();
  return picturePixels(await answer.blob());
}

/** A picture's RGBA pixels. */
async function picturePixels(blob) {
  const bitmap = await createImageBitmap(blob), canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

/** What a raw (unchecked) scene and its beats name: {characters, textured, animals, props} as sets of ids. */
export function namedModels(raw) {
  const figures = Array.isArray(raw?.figures) ? raw.figures : [];
  const beats = Array.isArray(raw?.beats) ? raw.beats : [];
  const animals = [raw?.animals, ...beats.map(beat => beat?.animals)].flatMap(list => Array.isArray(list) ? list : []);
  const characters = new Set(figures.map(figure => figure?.character ?? 'mannequin'));
  if (raw?.version === 1 || (!raw?.figures && raw?.joints)) characters.add(raw.character ?? 'angel');
  return {characters, textured: new Set(figures.filter(figure => figure?.look === 'textured').map(figure => figure.character)),
    animals: new Set(animals.map(entry => entry?.model)), props: new Set((Array.isArray(raw?.props) ? raw.props : []).map(entry => entry?.model))};
}

/** The file names a scene needs from the site, by what it names. */
function neededFiles({characters, textured, animals, props}) {
  const files = new Set();
  for (const id of characters) {
    const character = CHARACTERS[id];
    if (!character?.model) continue;
    files.add(character.model + '.json').add(character.model + '.bin');
    if (textured.has(id)) skinsOf(character).forEach(entry => files.add(entry.file));
  }
  for (const id of animals) if (ANIMALS[id]) files.add(ANIMALS[id].file);
  for (const id of props) if (SCENE_PROPS[id] && !SCENE_PROPS[id].local) files.add(SCENE_PROPS[id].file);
  return files;
}

/** Load the poses, then every file the scene's YAML names, before the scene is read and checked. */
export async function loadForScene(yaml) {
  await loadPoses(async name => (await fetch('poses/' + name)).text(), load);
  let raw = null;
  try { raw = load(yaml); } catch { return; }   // the reading reports the YAML error
  const files = neededFiles(namedModels(raw)), only = (file, kind) => files.has(file) ? fetchFile(file, kind) : null;
  await loadModels(only);
  await loadAnimals(only);
  await loadSceneProps(only);
}

/** The local: files a read scene names, from the site's own models folders (the studio's way, B-23). */
export const loadServedLocals = state => fetchLocalFiles(state);

const textures = new Map();
/** A character's drawn views for the textured look, fetched once; null when it has no front view. */
export async function texturesFor(id) {
  const entry = CHARACTERS[id].texture;
  if (!entry) return null;
  if (!textures.has(id)) {
    const pictures = {};
    for (const name of VIEW_NAMES.filter(view => entry.views[view])) {
      const found = await fetchFile(entry.views[name].picture, 'image');
      if (found) pictures[name] = found;
    }
    textures.set(id, pictures.front ? characterTextures(entry, pictures) : null);
  }
  return textures.get(id);
}
