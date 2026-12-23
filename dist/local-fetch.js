// The studio's own copies of `local:` files (B-23): before Find file… asks, a scene's missing character or prop file
// is fetched from the served models/props/ and then models/, so a private copy placed in dist/models/props/ opens with
// no prompt. A file found in neither still waits for Find file….
import {addPropFile, missingProps} from './local-props.js';
import {addCharacterFile, missingCharacters} from './local-characters.js';
import {CHARACTERS} from './characters.js';
import {localFile} from './import/local-names.js';

export const SERVED_FOLDERS = ['models/props/', 'models/'];

/** The bytes of a served file from the first folder that has it, or null; `get` is fetch. */
async function servedBytes(name, get) {
  for (const folder of SERVED_FOLDERS) {
    const response = await get(folder + encodeURIComponent(name)).catch(() => null);
    if (response?.ok) return response.arrayBuffer();
  }
  return null;
}

/** Open each missing `local:` file of the scene that the studio serves, except the ids in `skip`; gives the file names opened. */
export async function fetchLocalFiles(state, get = fetch, skip = new Set()) {
  const opened = [];
  for (const id of [...missingCharacters(state), ...missingProps(state)].filter(id => !skip.has(id))) {
    const name = localFile(id), bytes = await servedBytes(name, get);
    if (!bytes) continue;
    if (CHARACTERS[id]?.missing) await addCharacterFile(name, bytes); else await addPropFile(name, bytes);
    opened.push(name);
  }
  return opened;
}
