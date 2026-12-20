// Load the skinned-body models from dist/models/ for node scripts; a missing model leaves its character unbuildable.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadModels} from './dist/characters.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');

/** Load every character's model that is present in dist/models/. */
export async function loadModelsFromDisk() {
  await loadModels(async (file, binary) => {
    try {
      const bytes = await readFile(path.join(DIST, file));
      return binary ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes.toString('utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  });
}
