// A small hand model for tests (B-26): Nefertiti's right hand bones from tests/hand-bones.json under a forearm bone, one
// small triangle on each bone, cut by tools/cut-hand.mjs and read back as the released model would be. CI has no models.
import {readFileSync} from 'node:fs';
import {cutHand, handFiles} from '../tools/cut-hand.mjs';
import {readModel} from '../dist/skinned.js';

const HAND_BONES = JSON.parse(readFileSync(new URL('./hand-bones.json', import.meta.url), 'utf8')).human;

/** A body of a forearm and Nefertiti's right hand: one small triangle on each bone, one on the forearm (cut away). */
export function smallBody() {
  const right = HAND_BONES.findIndex(bone => bone.name === 'Hand.R'), from = new Map();
  const bones = [{name: 'Forearm.R', parent: -1, head: [-0.33, 1.17, -0.01]}];
  HAND_BONES.forEach((bone, i) => {
    if (i < right) return;
    from.set(i, bones.length);
    bones.push({...bone, parent: i === right ? 0 : from.get(bone.parent)});
  });
  const position = [], skinIndex = [], skinWeight = [], index = [];
  bones.forEach((bone, b) => [[0, 0, 0], [0.004, 0, 0], [0, 0.004, 0]].forEach(([x, y, z], k) => {
    position.push(bone.head[0] + x, bone.head[1] + y, bone.head[2] + z);
    skinIndex.push(b, 0, 0, 0); skinWeight.push(1, 0, 0, 0); index.push(b * 3 + k);
  }));
  const n = position.length / 3, arrays = {position: new Float32Array(position), normal: new Float32Array(n * 3).fill(0.5),
    skinIndex: new Uint16Array(skinIndex), skinWeight: new Float32Array(skinWeight), index: new Uint32Array(index)};
  return {bones, arrays};
}


/** The small hand cut and read back: {hand (the cut), info (its JSON), model (for setHandModel)}. */
export function smallHand() {
  const hand = cutHand(smallBody()), files = handFiles(hand), info = JSON.parse(files.json);
  return {hand, info, model: {...readModel(info, files.bin.buffer.slice(files.bin.byteOffset, files.bin.byteOffset + files.bin.byteLength)), side: info.side, forearm: info.forearm}};
}
