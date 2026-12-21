// Load a character's drawn views from dist/ in Node, for the textured look on the command line.
import {existsSync} from 'node:fs';
import {CHARACTERS} from '../dist/characters.js';
import {characterTextures, VIEW_NAMES} from '../dist/texture.js';
import {readPng} from './png-read.mjs';

const loaded = new Map();

/** The textures of a character, or null when it has none or no front picture (it then shows bare); missing other
 * views are left out. */
export async function texturesFor(id) {
  const entry = CHARACTERS[id].texture;
  if (!entry) return null;
  if (!loaded.has(id)) {
    const pictures = {};
    for (const name of VIEW_NAMES.filter(view => entry.views[view])) {
      const file = new URL('../dist/' + entry.views[name].picture, import.meta.url);
      if (existsSync(file)) pictures[name] = await readPng(file);
    }
    loaded.set(id, pictures.front ? characterTextures(entry, pictures) : null);   // the front at least, else bare
  }
  return loaded.get(id);
}
