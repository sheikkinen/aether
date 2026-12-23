// A made-up rigged, skinned GLB for the New character… tests (B-22): the skinned-body fixture's skeleton (model-fixture.mjs)
// under another skeleton's names (MPFB's "game_engine" by default), above it a Root bone as MPFB has, one point on each
// bone's head held by that bone alone, and optionally a base-colour PNG. Positions in the file's units (`units` per metre).
import {bones as AETHER_BONES} from './model-fixture.mjs';
import {packGltf} from './skeleton-fixtures.mjs';
import {pngBytes} from '../node/png-write.mjs';

/** MPFB's names for the fixture's bones; spine_02 is added between spine_01 and spine_03 (the chest). */
export const MPFB_NAMES = {Pelvis: 'pelvis', Spine: 'spine_01', Chest: 'spine_03', Neck: 'neck_01', Head: 'head'};
for (const [side, s] of [['L', 'l'], ['R', 'r']]) Object.assign(MPFB_NAMES, {[`Clavicle.${side}`]: `clavicle_${s}`, [`UpperArm.${side}`]: `upperarm_${s}`,
  [`Forearm.${side}`]: `lowerarm_${s}`, [`Hand.${side}`]: `hand_${s}`, [`Thigh.${side}`]: `thigh_${s}`, [`Shin.${side}`]: `calf_${s}`, [`Foot.${side}`]: `foot_${s}`});

/** The bones as the file has them: [{name, parent (index or -1), head}], Root first, spine_02 inserted. */
export function fileBones(names = MPFB_NAMES, {root = true, drop = []} = {}) {
  const list = root ? [{name: 'Root', parent: -1, head: [0, 0, 0]}] : [];
  const at = new Map();
  for (const bone of AETHER_BONES) {
    if (drop.includes(bone.name)) continue;
    let parent = bone.parent >= 0 ? at.get(AETHER_BONES[bone.parent].name) : (root ? 0 : -1);
    if (bone.name === 'Chest' && names === MPFB_NAMES) {   // MPFB's middle spine bone
      list.push({name: 'spine_02', parent, head: [0, 1.12, 0]});
      parent = list.length - 1;
    }
    at.set(bone.name, list.length);
    list.push({name: names[bone.name] ?? bone.name, parent, head: bone.head});
  }
  return list;
}

/** A GLB of the skeleton with one skinned mesh: options names, root, drop (Aether bone names left out), units, picture
 * ({width, height, data} RGBA) for its base colour, loose (the head's point weighted to a neutral_bone outside the skeleton), v (every point's glTF v, from the picture's top), triangles (how often its one triangle is repeated, for a body's size). */
export function skinnedGlb({names = MPFB_NAMES, root = true, drop = [], units = 1, picture = null, triangles = 1, v = 0.5, loose = false} = {}) {
  const bones = fileBones(names, {root, drop}), n = bones.length, chunks = [], views = [], accessors = [];
  const add = (array, type, componentType, extra = {}) => {
    const bytes = new Uint8Array(array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength));
    const offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length});
    accessors.push({bufferView: views.length - 1, componentType, count: array.length / {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16}[type], type, ...extra});
    return accessors.length - 1;
  };
  const head = b => b.head.map(v => v * units);
  const position = add(new Float32Array(bones.flatMap(head)), 'VEC3', 5126);
  const headAt = bones.findIndex(b => b.name === (names.Head ?? 'Head'));
  const held = i => loose && i === headAt ? n : root && i === 0 ? 1 : i;   // loose: the head's point on Blender's neutral_bone (joint n); Root holds none, as in MPFB
  const joints = add(new Uint16Array(bones.flatMap((_, i) => [held(i), 0, 0, 0])), 'VEC4', 5123);
  const weights = add(new Float32Array(bones.flatMap(() => [1, 0, 0, 0])), 'VEC4', 5126);
  const uv = add(new Float32Array(bones.flatMap((_, i) => [i / n, v])), 'VEC2', 5126);
  const indices = add(new Uint16Array(triangles * 3).map((_, k) => 1 + k % 3), 'SCALAR', 5123);   // the one triangle, `triangles` times
  const inverse = add(new Float32Array([...bones, ...(loose ? [{head: [0, 0, 0]}] : [])].flatMap(b => { const [x, y, z] = head(b); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]; })), 'MAT4', 5126);
  const nodes = bones.map((b, i) => {
    const parent = b.parent >= 0 ? head(bones[b.parent]) : [0, 0, 0], own = head(b);
    return {name: b.name, translation: own.map((v, k) => v - parent[k]), children: bones.flatMap((c, j) => c.parent === i ? [j] : [])};
  });
  nodes.forEach(node => { if (!node.children.length) delete node.children; });
  nodes.push({name: 'Body', mesh: 0, skin: 0});
  if (loose) nodes.push({name: 'neutral_bone'});   // Blender's exporter parks unweighted points on such a bone
  const material = {pbrMetallicRoughness: {baseColorFactor: [1, 1, 1, 1]}};
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: loose ? [0, n, n + 1] : [0, n]}], nodes, skins: [{joints: [...bones.map((_, i) => i), ...(loose ? [n + 1] : [])], inverseBindMatrices: inverse}],
    meshes: [{primitives: [{attributes: {POSITION: position, JOINTS_0: joints, WEIGHTS_0: weights, TEXCOORD_0: uv}, indices, material: 0}]}],
    materials: [material], accessors, bufferViews: views};
  if (picture) {
    const png = pngBytes(picture.data, picture.width, picture.height);
    const offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(new Uint8Array(png), new Uint8Array((4 - png.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: png.length});
    Object.assign(json, {images: [{bufferView: views.length - 1, mimeType: 'image/png'}], textures: [{source: 0}]});
    material.pbrMetallicRoughness.baseColorTexture = {index: 0};
  }
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) { bin.set(c, at); at += c.length; }
  return packGltf({json, bin}, true);
}
