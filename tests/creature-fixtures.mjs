// Made-up bodies for the B-39 characters' tests: a skinned woman with hips and legs of real width (the skeleton of
// model-fixture.mjs, a ring of points round the hips on the pelvis and rings down each leg on its bones), and a tiny
// horse whose bones carry the Quaternius names the centaur reads (Torso3, Neck1, Head), with an Idle and a Gallop clip.
import * as T from '../dist/vendor/three.module.js';
import {readModel} from '../dist/skinned.js';
import {bones} from './model-fixture.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

const RING = 8;

/** A woman for the mermaid and the centaur: a hip ring (pelvis), a ring round each thigh, shin and foot, a chest ring. */
export function smallWoman() {
  const points = [], slots = [], at = name => bones.findIndex(b => b.name === name);
  const ring = (cx, y, cz, rx, rz, bone) => {
    const first = points.length / 3;
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * Math.PI * 2;
      points.push(cx + rx * Math.cos(a), y, cz + rz * Math.sin(a));
      slots.push(at(bone));
    }
    return first;
  };
  const rings = [ring(0, 1.3, 0, 0.15, 0.1, 'Chest'), ring(0, 0.95, 0, 0.17, 0.11, 'Pelvis'), ring(0, 0.84, 0, 0.18, 0.12, 'Pelvis')];
  const legs = [];
  for (const [side, s] of [['L', 1], ['R', -1]]) legs.push(ring(0.1 * s, 0.75, 0, 0.07, 0.07, 'Thigh.' + side), ring(0.11 * s, 0.4, 0, 0.05, 0.05, 'Shin.' + side),
    ring(0.12 * s, 0.05, 0.05, 0.04, 0.06, 'Foot.' + side));
  const index = [];
  const band = (a, b) => { for (let k = 0; k < RING; k++) { const c = (k + 1) % RING; index.push(a + k, b + k, a + c, a + c, b + k, b + c); } };
  band(rings[0], rings[1]); band(rings[1], rings[2]);
  band(legs[0], legs[1]); band(legs[1], legs[2]); band(legs[3], legs[4]); band(legs[4], legs[5]);
  const n = points.length / 3;
  const arrays = [new Float32Array(points), new Float32Array(n * 3).fill(0), new Uint16Array(slots.flatMap(b => [b, 0, 0, 0])),
    new Float32Array(slots.flatMap(() => [1, 0, 0, 0])), new Uint32Array(index)];
  const bytes = new Uint8Array(arrays.reduce((sum, a) => sum + a.byteLength, 0));
  arrays.reduce((offset, a) => { bytes.set(new Uint8Array(a.buffer), offset); return offset + a.byteLength; }, 0);
  return readModel(JSON.stringify({points: n, triangles: index.length / 3, bones}), bytes.buffer);
}

/** A tiny horse: Armature > Body > Torso3 > Neck1 > Head, a quad on Torso3 and one on Head, 1.6 m to the head's top;
 * clips Idle (still) and Gallop (Torso3 pitches 20 degrees nose down over 1 s). */
export function tinyHorse() {
  const chunks = [], views = [], accessors = [];
  const add = (array, type, componentType, extra = {}) => {
    const bytes = new Uint8Array(array.buffer.slice(0)), offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length});
    accessors.push({bufferView: views.length - 1, componentType, count: array.length / {SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16}[type], type, ...extra});
    return accessors.length - 1;
  };
  // the skin's points in the world: a body box from z -0.8 to 0.4 at y 0..1.1, the head up at y 1.6
  const position = add(new Float32Array([-0.2, 0, -0.8, 0.2, 0, -0.8, -0.2, 1.1, 0.4, 0.2, 1.1, 0.4, -0.1, 1.6, 0.6, 0.1, 1.6, 0.6]), 'VEC3', 5126);
  const joints = add(new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0]), 'VEC4', 5123);
  const weights = add(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4', 5126);
  const indices = add(new Uint16Array([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]), 'SCALAR', 5123);
  const torso = [0, 1.0, 0], neck = [0, 0.1, 0.4], head = [0, 0.4, 0.1];   // each node's offset from its parent
  const world = [torso, [torso[0] + neck[0], torso[1] + neck[1], torso[2] + neck[2]]];
  world.push([world[1][0] + head[0], world[1][1] + head[1], world[1][2] + head[2]]);
  const binds = add(new Float32Array(world.flatMap(p => new T.Matrix4().makeTranslation(...p).invert().elements)), 'MAT4', 5126);
  const times = add(new Float32Array([0, 1]), 'SCALAR', 5126, {min: [0], max: [1]});
  const still = add(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]), 'VEC4', 5126);
  const s = Math.sin(T.MathUtils.degToRad(10)), c = Math.cos(T.MathUtils.degToRad(10));
  const pitch = add(new Float32Array([0, 0, 0, 1, s, 0, 0, c]), 'VEC4', 5126);
  const clip = (name, output) => ({name, samplers: [{input: times, output, interpolation: 'LINEAR'}], channels: [{sampler: 0, target: {node: 2, path: 'rotation'}}]});
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}],
    nodes: [{name: 'RootNode', children: [1, 5]}, {name: 'AnimalArmature', children: [2]},
      {name: 'Torso3', translation: torso, children: [3]}, {name: 'Neck1', translation: neck, children: [4]}, {name: 'Head', translation: head},
      {name: 'Horse', mesh: 0, skin: 0}],
    meshes: [{primitives: [{attributes: {POSITION: position, JOINTS_0: joints, WEIGHTS_0: weights}, indices, material: 0}]}],
    materials: [{pbrMetallicRoughness: {baseColorFactor: [0.4, 0.25, 0.1, 1]}}],
    skins: [{joints: [2, 3, 4], inverseBindMatrices: binds}],
    animations: [clip('Idle', still), clip('Gallop', pitch)],
    accessors, bufferViews: views};
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) { bin.set(chunk, offset); offset += chunk.length; }
  return packGltf({json, bin}, true);
}
