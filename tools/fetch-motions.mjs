// Fetch the library of human moves into dist/motions/ (brief 948, addendum 11): Quaternius's Universal Animation
// Library 1 and 2, Standard, CC0 (https://quaternius.com/packs/universalanimationlibrary.html), from OpenGameArt's
// zips. Only each zip's GLB is kept. They are not part of the repository. Usage: node tools/fetch-motions.mjs [--force]
import {mkdir, stat, writeFile} from 'node:fs/promises';
import {inflateRawSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MOTION_LIBRARY} from '../dist/motion-library.js';

const FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'motions');
const OPEN_GAME_ART = 'https://opengameart.org/sites/default/files/';

// each library file: the zip it comes in, and the GLB inside it
const SOURCES = {
  'quaternius-ual1.glb': ['universal_animation_librarystandard.zip', 'Godot/AnimationLibrary_Godot_Standard.glb'],
  'quaternius-ual2.glb': ['universal_animation_library_2standard.zip', 'Unreal-Godot/UAL2_Standard.glb'],
};

/** The bytes of the one file in a zip whose path ends with `ending` (stored or deflated). */
export function unzipOne(zip, ending) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw Error('not a zip file');
  let at = view.getUint32(end + 16, true);
  for (let k = view.getUint16(end + 10, true); k > 0; k--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), nameLength = view.getUint16(at + 28, true);
    const skip = nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    if (name.endsWith(ending)) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), packed = zip.subarray(start, start + size);
      if (method === 0) return packed;
      if (method === 8) return inflateRawSync(packed);
      throw Error(`${name}: packed by method ${method}, which this reader does not know`);
    }
    at += 46 + skip;
  }
  throw Error(`no file ending ${ending} in the zip`);
}

/** Download every library file not yet present (all of them with force). */
async function fetchMotions(force) {
  await mkdir(FOLDER, {recursive: true});
  for (const {file} of MOTION_LIBRARY) {
    const target = path.join(FOLDER, file), [zipName, inside] = SOURCES[file];
    if (!force && await stat(target).then(() => true, () => false)) { console.log(`${file}: present`); continue; }
    const answer = await fetch(OPEN_GAME_ART + zipName);
    if (!answer.ok) throw Error(`${zipName}: ${answer.status} from OpenGameArt`);
    const glb = unzipOne(new Uint8Array(await answer.arrayBuffer()), inside);
    if (new TextDecoder().decode(glb.subarray(0, 4)) !== 'glTF') throw Error(`${file}: the file in the zip is not a GLB`);
    await writeFile(target, glb);
    console.log(`${file}: ${(glb.length / 1e6).toFixed(1)} MB`);
  }
  await writeFile(path.join(FOLDER, 'LICENSE.txt'), 'quaternius-ual1.glb and quaternius-ual2.glb: Universal Animation Library 1 and 2 '
    + '(Standard) by Quaternius (quaternius.com), released under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). '
    + 'Fetched from OpenGameArt (opengameart.org).\n');
}

if (process.argv[1]?.endsWith('fetch-motions.mjs')) await fetchMotions(process.argv.includes('--force'));
