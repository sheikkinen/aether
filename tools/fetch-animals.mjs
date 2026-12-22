// Fetch the animal models into dist/models/animals/ (brief 948, addendum 9): Quaternius's Ultimate Animated Animal
// Pack, CC0 (https://quaternius.com/packs/ultimateanimatedanimals.html), as the GLB copies Poly Pizza serves. They
// are not part of the repository. Usage: node tools/fetch-animals.mjs [--force]
import {mkdir, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'models', 'animals');
const POLY_PIZZA = 'https://static.poly.pizza/';

/** Each animal id and its file on Poly Pizza (models by Quaternius, licence CC0 1.0). */
export const ANIMAL_FILES = {
  alpaca: '444228bb-745d-49b2-89ef-cc12805deaa8', bull: '5704ef69-2c27-4de8-a942-70a29458af21',
  cow: '382b3d4a-a7c9-4c03-9858-3df630d90047', deer: '4b6c2a41-43c7-404c-ae37-e8c4645ff93b',
  donkey: 'ca29f94e-0874-41b6-8334-66642af56a61', fox: 'e18e86df-1692-48d8-ac6e-1e25ab4ad574',
  horse: 'd37dbc87-ca61-4b2c-a2da-d2f0c4240bef', 'horse-white': '3edc2bd9-3378-4b43-a50d-d5e1f858562b',
  husky: '611d25c7-430f-4bb5-ab2c-d8f5f3cb9712', 'shiba-inu': 'ba6d0ee3-bcc0-4ef0-9d3c-a3e245b41c77',
  stag: 'a9c69fbc-bf7c-4585-9a49-a82e0be1ac6b', wolf: 'f1d12388-e39b-4157-b32a-646a1d089fc4',
};

/** Download every animal not yet present (all of them with force). */
async function fetchAnimals(force) {
  await mkdir(FOLDER, {recursive: true});
  for (const [id, key] of Object.entries(ANIMAL_FILES)) {
    const file = path.join(FOLDER, id + '.glb');
    if (!force && await stat(file).then(() => true, () => false)) { console.log(`${id}: present`); continue; }
    const answer = await fetch(POLY_PIZZA + key + '.glb');
    if (!answer.ok) throw Error(`${id}: ${answer.status} from Poly Pizza`);
    const bytes = new Uint8Array(await answer.arrayBuffer());
    if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'glTF') throw Error(`${id}: the download is not a GLB file`);
    await writeFile(file, bytes);
    console.log(`${id}: ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
  await writeFile(path.join(FOLDER, 'LICENSE.txt'), 'Animal models by Quaternius (quaternius.com), Ultimate Animated Animal Pack, '
    + 'released under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). Fetched from Poly Pizza (poly.pizza).\n');
}

if (process.argv[1]?.endsWith('fetch-animals.mjs')) await fetchAnimals(process.argv.includes('--force'));
