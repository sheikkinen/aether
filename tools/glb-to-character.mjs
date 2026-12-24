// Turn a rigged body .glb (game-engine tools/aether/make_body.py, B-22) into a built-in character's model (B-29): the
// same bone maps and merge as New character… (dist/import/character-file.js), written as <stem>.json and <stem>.bin in
// the layout dist/skinned.js readModel reads, and its own baked picture as <stem>-skin-realistic.png. A character file
// in dist/characters/ then names the model, as Conan's and Nefertiti's do. The outputs stay in dist/models/ (not in git).
// Usage: node tools/glb-to-character.mjs <body.glb> <out stem, e.g. dist/models/hyborian-man>
import {readFile, writeFile} from 'node:fs/promises';
import {readGltf} from '../dist/import/gltf.js';
import {characterFromGltf} from '../dist/import/character-file.js';
import {baseColourImage} from '../dist/scene-props.js';
import {sizeAgainstAngel} from '../dist/local-characters.js';

/** The model's arrays as one .bin in readModel's order: points, normals, bone slots, weights, triangles, UVs. */
export function modelBytes(arrays) {
  const parts = [arrays.position, arrays.normal, arrays.skinIndex, arrays.skinWeight, arrays.index, arrays.uv].filter(Boolean);
  return Buffer.concat(parts.map(array => Buffer.from(array.buffer, array.byteOffset, array.byteLength)));
}

/** The model's .json: point and triangle counts, whether it has UVs, and its bones. */
export function modelInfo(model) {
  const {arrays, bones} = model;
  return {points: arrays.position.length / 3, triangles: arrays.index.length / 3, uv: Boolean(arrays.uv), bones};
}

async function main() {
  const [source, stem] = process.argv.slice(2);
  if (!source || !stem) { console.log('Usage: node tools/glb-to-character.mjs <body.glb> <out stem>'); process.exit(2); }
  const file = await readGltf(new Uint8Array(await readFile(source)));
  const made = characterFromGltf(file, source);
  await writeFile(`${stem}.json`, JSON.stringify(modelInfo(made.model)));
  await writeFile(`${stem}.bin`, modelBytes(made.model.arrays));
  const image = baseColourImage(file, file.json.materials?.[made.material]);
  if (image?.mimeType === 'image/png') await writeFile(`${stem}-skin-realistic.png`, image.bytes);
  console.log(`${stem}: ${made.profile} skeleton, ${made.model.bones.length} bones, ${modelInfo(made.model).points} points;`,
    `scale against the Angel ${sizeAgainstAngel(made.legLength)}${image ? '' : '; no picture inside'}`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('glb-to-character.mjs')) await main();
