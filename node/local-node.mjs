// The `local:` files a scene names (B-22), found on disk for the node scripts: beside the scene file first, then in
// dist/models/. A file still missing is an error that names it and where it was looked for.
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {addCharacterFile, missingCharacters} from '../dist/local-characters.js';
import {addPropFile, missingProps} from '../dist/local-props.js';
import {localFile} from '../dist/import/local-names.js';
import {decodePng} from './png-read.mjs';

const MODELS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'models');

/** A PNG picture's pixels in node; other kinds are not decoded (the body then shows its bare colour). */
const decodePicture = async (bytes, mimeType) => mimeType === 'image/png' ? decodePng(bytes) : null;

/** Open every character and prop file the scene names and is missing, from `folders` (the scene's own first). */
export async function loadLocalFiles(state, folders) {
  const places = [...folders, MODELS];
  const wanted = [...missingCharacters(state).map(id => [id, addCharacterFile]), ...missingProps(state).map(id => [id, addPropFile])];
  for (const [id, open] of wanted) {
    const name = localFile(id), found = places.map(folder => path.join(folder, name)).find(existsSync);
    if (!found) throw Error(`${id}: ${name} is in none of ${places.join(', ')}`);
    const bytes = await readFile(found);
    await open(name, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), decodePicture);
  }
}
