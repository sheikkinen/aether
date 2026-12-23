// Fetch the released characters (B-23): Conan, Nefertiti (`human`) and Nefertiti full figure (`human-full`) from the
// characters-cc0 release of this repository, CC0 (see its LICENSE.txt). Bodies and skins go into dist/models/, Conan's
// references into dist/references/. They are not part of the repository. Usage: node tools/fetch-characters.mjs [--force]
import {mkdir, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const RELEASE = 'https://github.com/sheikkinen/aether/releases/download/characters-cc0/';
const VIEWS = ['front', 'frontLeft', 'left', 'backLeft', 'back', 'backRight', 'right', 'frontRight'];

/** Every released file and the folder under dist/ it belongs in. */
export const CHARACTER_FILES = [
  ...['conan.json', 'conan.bin', 'conan-skin.png', 'conan-skin-realistic.png', 'conan-base.png',
    'human.json', 'human.bin', 'human-skin.png', 'human-base.png',
    'human-full.json', 'human-full.bin', 'human-full-skin.png', 'human-full-base.png', 'LICENSE.txt'].map(file => ({file, folder: 'models'})),
  ...['conan.png', ...VIEWS.map(view => `conan-${view}.png`)].map(file => ({file, folder: 'references'})),
];

const present = file => stat(file).then(found => found.size > 0, () => false);

/** Download every released file not yet present (all of them with force). */
async function fetchCharacters(force) {
  for (const {file, folder} of CHARACTER_FILES) {
    const target = path.join(DIST, folder, file);
    if (!force && await present(target)) { console.log(`${folder}/${file}: present`); continue; }
    const answer = await fetch(RELEASE + file);
    if (!answer.ok) throw Error(`${file}: ${answer.status} from the characters-cc0 release`);
    await mkdir(path.dirname(target), {recursive: true});
    const bytes = new Uint8Array(await answer.arrayBuffer());
    await writeFile(target, bytes);
    console.log(`${folder}/${file}: ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
}

if (process.argv[1]?.endsWith('fetch-characters.mjs')) {
  try {
    await fetchCharacters(process.argv.includes('--force'));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}
