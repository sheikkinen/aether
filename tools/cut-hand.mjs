// Cut the hand model for the `hand` figure prop (B-26): Nefertiti's right hand, with its bones, from the released CC0
// `human` body. Rerunnable: it reads dist/models/human.json/.bin (node tools/fetch-characters.mjs) and writes
// dist/models/hand.json/.bin in the same format (skinned.js readModel). The model is released with the bodies, never
// committed. Usage: node tools/cut-hand.mjs [models folder]
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
import {handRoots, readModel} from '../dist/skinned.js';
import {fingerChains} from '../dist/fingers.js';

const HAND_SHARE = 0.5;   // a point is the hand's when at least this much of its weight is on the hand's bones

/** The bones from `root` down (indices, in the model's order). */
function subtree(bones, root) {
  const inside = new Set([root]);
  bones.forEach((bone, i) => { if (inside.has(bone.parent)) inside.add(i); });
  return [...inside].sort((a, b) => a - b);
}

/** Each point's share of weight on the given bones. */
function sharesOn(arrays, bones) {
  const set = new Set(bones), n = arrays.position.length / 3, out = new Float32Array(n);
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (set.has(arrays.skinIndex[v * 4 + k])) out[v] += arrays.skinWeight[v * 4 + k];
  return out;
}

/** The hand as a model of its own: its points (moved so the wrist is the origin), triangles wholly on the hand, and its
 * bones re-numbered from the hand bone (the root, parent -1); weight off the hand's bones goes to the root. */
export function cutHand(model, side = 'R') {
  const {bones, arrays} = model, root = handRoots(bones).find(hand => hand.side === side).bone;
  const kept = subtree(bones, root), boneIndex = new Map(kept.map((old, i) => [old, i])), share = sharesOn(arrays, kept);
  const wrist = bones[root].head, triangles = [], pointIndex = new Map(), points = [];
  const take = v => { if (!pointIndex.has(v)) { pointIndex.set(v, points.length); points.push(v); } return pointIndex.get(v); };
  for (let t = 0; t < arrays.index.length; t += 3) {
    const corners = [arrays.index[t], arrays.index[t + 1], arrays.index[t + 2]];
    if (corners.every(v => share[v] >= HAND_SHARE)) triangles.push(...corners.map(take));
  }
  const n = points.length, out = {position: new Float32Array(n * 3), normal: new Float32Array(n * 3), skinIndex: new Uint16Array(n * 4),
    skinWeight: new Float32Array(n * 4), index: Uint32Array.from(triangles)};
  if (arrays.uv) out.uv = new Float32Array(n * 2);
  points.forEach((v, j) => {
    for (let k = 0; k < 3; k++) { out.position[j * 3 + k] = arrays.position[v * 3 + k] - wrist[k]; out.normal[j * 3 + k] = arrays.normal[v * 3 + k]; }
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const bone = boneIndex.get(arrays.skinIndex[v * 4 + k]), weight = arrays.skinWeight[v * 4 + k];
      out.skinIndex[j * 4 + k] = bone ?? 0;
      out.skinWeight[j * 4 + k] = weight;   // weight on an arm bone rides the root
      total += weight;
    }
    for (let k = 0; k < 4; k++) out.skinWeight[j * 4 + k] /= total || 1;
    if (arrays.uv) { out.uv[j * 2] = arrays.uv[v * 2]; out.uv[j * 2 + 1] = arrays.uv[v * 2 + 1]; }
  });
  const moved = p => p && p.map((value, k) => +(value - wrist[k]).toFixed(5));
  const handBones = kept.map(old => ({name: bones[old].name, parent: old === root ? -1 : boneIndex.get(bones[old].parent), head: moved(bones[old].head), tail: moved(bones[old].tail)}));
  const forearm = bones.find((bone, i) => i === bones[root].parent);
  return {bones: handBones, arrays: out, side, forearm: +new T.Vector3(...forearm.head).distanceTo(new T.Vector3(...wrist)).toFixed(5)};
}

/** The model's .json text and .bin bytes. */
export function handFiles(hand) {
  const {arrays} = hand, parts = [arrays.position, arrays.normal, arrays.skinIndex, arrays.skinWeight, arrays.index, ...(arrays.uv ? [arrays.uv] : [])];
  const json = {points: arrays.position.length / 3, triangles: arrays.index.length / 3, uv: Boolean(arrays.uv), side: hand.side,
    forearm: hand.forearm, source: 'the right hand of the CC0 human body (Nefertiti), tools/cut-hand.mjs', bones: hand.bones};
  return {json: JSON.stringify(json, null, 1), bin: Buffer.concat(parts.map(part => Buffer.from(part.buffer, part.byteOffset, part.byteLength)))};
}

if (process.argv[1]?.endsWith('cut-hand.mjs')) {
  const folder = process.argv[2] ?? fileURLToPath(new URL('../dist/models/', import.meta.url));
  const bytes = readFileSync(join(folder, 'human.bin'));
  const model = readModel(readFileSync(join(folder, 'human.json'), 'utf8'), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const hand = cutHand(model), chains = fingerChains(T, hand.bones, [{bone: 0, side: hand.side}]);
  if (chains.length !== 1) throw Error('the cut hand does not hold five finger chains');
  const {json, bin} = handFiles(hand);
  writeFileSync(join(folder, 'hand.json'), json);
  writeFileSync(join(folder, 'hand.bin'), bin);
  console.log(`hand: ${hand.bones.length} bones, ${hand.arrays.position.length / 3} points, ${hand.arrays.index.length / 3} triangles, five chains found; wrote ${join(folder, 'hand.json')} and hand.bin (${bin.length} bytes)`);
}
