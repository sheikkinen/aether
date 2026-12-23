// Load the skinned-body models from dist/models/ for node scripts; a missing model leaves its character unbuildable.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadModels} from '../dist/characters.js';
import {loadAnimals} from '../dist/animals.js';
import {loadSceneProps} from '../dist/scene-props.js';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {readPng} from './png-read.mjs';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/** Load every character's model, every animal and every prop that is present in dist/models/; with `files` (a set of
 * paths under dist/), only those. */
export async function loadModelsFromDisk(files = null) {
  const read = files ? (file, kind) => files.has(file) ? readDist(file, kind) : null : readDist;
  await loadModels(read);
  await loadAnimals(read);
  await loadSceneProps(read);
}

/** Load only what a raw (unchecked) scene names: its bodies, the skins of its textured figures, its animals and props.
 * Decoding every skin took most of a render's start (several MB of PNG each). */
export const loadModelsForScene = raw => loadModelsFromDisk(neededFiles(namedModels(raw)));

/** A file under dist/ as text, bytes (an ArrayBuffer) or RGBA pixels, or null when it is missing. */
async function readDist(file, kind) {
  try {
    if (kind === 'image') return await readPng(path.join(DIST, file));
    const bytes = await readFile(path.join(DIST, file));
    return kind === 'binary' ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes.toString('utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
