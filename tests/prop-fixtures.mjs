// Prop fixtures for tests: glTF files of boxes written here, so no model file is needed.
import {packGltf} from './skeleton-fixtures.mjs';

/** A glTF of boxes, each [x0, x1, y0, y1, z0, z1] metres: one mesh per box, as the cross's beams are. */
export function boxesGltf(boxes) {
  const chunks = [], views = [], accessors = [], meshes = [];
  const add = array => {
    const bytes = new Uint8Array(array.buffer.slice(0)), offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length});
    return views.length - 1;
  };
  for (const [x0, x1, y0, y1, z0, z1] of boxes) {
    const corners = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) corners.push(x, y, z);
    accessors.push({bufferView: add(new Float32Array(corners)), componentType: 5126, count: 8, type: 'VEC3', min: [x0, y0, z0], max: [x1, y1, z1]});
    accessors.push({bufferView: add(new Uint16Array([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7, 0, 4, 1, 1, 4, 5, 2, 3, 6, 6, 3, 7, 0, 2, 4, 4, 2, 6, 1, 5, 3, 3, 5, 7])), componentType: 5123, count: 36, type: 'SCALAR'});
    meshes.push({primitives: [{attributes: {POSITION: accessors.length - 2}, indices: accessors.length - 1, material: 0}]});
  }
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: meshes.map((_, i) => i)}], nodes: meshes.map((_, i) => ({name: 'Beam' + i, mesh: i})),
    meshes, materials: [{pbrMetallicRoughness: {baseColorFactor: [0.6, 0.45, 0.3, 1]}}], accessors, bufferViews: views};
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) { bin.set(c, at); at += c.length; }
  return packGltf({json, bin}, true);
}
