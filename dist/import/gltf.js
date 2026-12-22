// Read the skeleton of a glTF or GLB file (Mixamo, Sketchfab, Daz and Blender exports) into a posed skeleton (brief 948).
// The pose is the first animation sampled at a time when the file has one, otherwise the nodes as they stand; the rest
// pose is the nodes as they stand (when animated) or the skin's bind pose.
import * as T from '../vendor/three.module.js';

const COMPONENTS = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
// componentType: DataView getter, byte size, and the divisor of a normalised integer
const NUMBER_TYPES = {5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767],
  5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 0], 5126: ['getFloat32', 4, 0]};

/** The JSON and binary buffers of a .gltf (text or bytes) or .glb file; readExternal(uri) fetches a separate .bin. */
export async function readGltf(source, readExternal = null) {
  const bytes = typeof source === 'string' ? null : new Uint8Array(source.buffer ?? source, source.byteOffset ?? 0, source.byteLength);
  let json, binary = null;
  if (bytes && bytes.length >= 12 && new TextDecoder().decode(bytes.subarray(0, 4)) === 'glTF') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 12; at + 8 <= bytes.length;) {
      const length = view.getUint32(at, true), kind = view.getUint32(at + 4, true), body = bytes.subarray(at + 8, at + 8 + length);
      if (kind === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(body));
      else if (kind === 0x004E4942) binary = body;
      at += 8 + length;
    }
  } else json = JSON.parse(typeof source === 'string' ? source : new TextDecoder().decode(bytes));
  if (!json?.nodes) throw Error('glTF file has no nodes');
  const buffers = await Promise.all((json.buffers || []).map(async (buffer, k) => {
    if (!buffer.uri) { if (k === 0 && binary) return binary; throw Error('glTF buffer without data'); }
    const data = buffer.uri.match(/^data:[^,]*;base64,(.*)$/);
    if (data) return Uint8Array.from(atob(data[1]), c => c.charCodeAt(0));
    if (!readExternal) throw Error(`glTF buffer ${buffer.uri} is a separate file: use a .glb or an embedded .gltf`);
    return new Uint8Array(await readExternal(buffer.uri));
  }));
  return {json, buffers};
}

/** An accessor's values as a list of numbers per element. */
export function readAccessor({json, buffers}, index) {
  const accessor = json.accessors[index], view = json.bufferViews[accessor.bufferView];
  const [getter, size, scale] = NUMBER_TYPES[accessor.componentType];
  const width = COMPONENTS[accessor.type];
  const bytes = buffers[view.buffer], start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || width * size;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({length: accessor.count}, (_, k) => Array.from({length: width}, (_, c) => {
    const n = data[getter](start + k * stride + c * size, true);
    return accessor.normalized && scale ? Math.max(n / scale, -1) : n;
  }));
}

/** Each node's place, turn and size as it stands in the file. */
function nodeMotions(json) {
  return json.nodes.map(node => {
    const position = new T.Vector3(), turn = new T.Quaternion(), size = new T.Vector3(1, 1, 1);
    if (node.matrix) new T.Matrix4().fromArray(node.matrix).decompose(position, turn, size);
    if (node.translation) position.fromArray(node.translation);
    if (node.rotation) turn.fromArray(node.rotation);
    if (node.scale) size.fromArray(node.scale);
    return {position, turn, size};
  });
}

/** Sample one animation at a time (seconds) over the nodes' own motions. */
function sampleAnimation(file, motions, animation, time) {
  const posed = motions.map(m => ({position: m.position.clone(), turn: m.turn.clone(), size: m.size.clone()}));
  for (const channel of animation.channels) {
    const sampler = animation.samplers[channel.sampler], node = channel.target.node, path = channel.target.path;
    if (node === undefined || !['translation', 'rotation', 'scale'].includes(path)) continue;
    const times = readAccessor(file, sampler.input).map(([t]) => t), values = readAccessor(file, sampler.output);
    const cubic = sampler.interpolation === 'CUBICSPLINE', at = k => values[cubic ? k * 3 + 1 : k];
    let k = times.findIndex(t => t > time);
    if (k < 0) k = times.length;
    const a = Math.max(k - 1, 0), b = Math.min(k, times.length - 1);
    const share = sampler.interpolation === 'STEP' || a === b ? 0 : (time - times[a]) / (times[b] - times[a]);
    const target = posed[node];
    if (path === 'rotation') target.turn.fromArray(at(a)).slerp(new T.Quaternion().fromArray(at(b)), share);
    else (path === 'translation' ? target.position : target.size).fromArray(at(a)).lerp(new T.Vector3().fromArray(at(b)), share);
  }
  return posed;
}

/** World matrices of every node for a set of node motions. */
function worldMatrices(json, motions) {
  const parents = new Array(json.nodes.length).fill(-1);
  json.nodes.forEach((node, k) => (node.children || []).forEach(child => { parents[child] = k; }));
  const worlds = [];
  const world = k => worlds[k] ??= (() => {
    const local = new T.Matrix4().compose(motions[k].position, motions[k].turn, motions[k].size);
    return parents[k] < 0 ? local : world(parents[k]).clone().multiply(local);
  })();
  json.nodes.forEach((_, k) => world(k));
  return {worlds, parents};
}

/** The posed skeleton of a read glTF file: options.animation (index) and options.time (seconds). */
export function gltfSkeleton(file, {animation = 0, time = 0} = {}) {
  const {json} = file;
  const own = nodeMotions(json);
  const clip = json.animations?.[animation];
  const posed = worldMatrices(json, clip ? sampleAnimation(file, own, clip, time) : own);
  let rest = clip ? worldMatrices(json, own).worlds : null;
  const skin = json.skins?.[0];
  if (!clip && skin?.inverseBindMatrices !== undefined) {
    // the bind pose is in the skinned mesh's space: carry it into the world with that mesh's node
    const meshAt = json.nodes.findIndex(node => node.skin === 0);
    const meshWorld = meshAt >= 0 ? posed.worlds[meshAt] : new T.Matrix4();
    rest = [];
    readAccessor(file, skin.inverseBindMatrices).forEach((m, k) => { rest[skin.joints[k]] = meshWorld.clone().multiply(new T.Matrix4().fromArray(m).invert()); });
  }
  const bones = new Map();
  const parts = matrix => { const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(); matrix.decompose(p, q, s); return [p, q]; };
  json.nodes.forEach((node, k) => {
    if (!node.name || node.mesh !== undefined) return;
    const [pos, turn] = parts(posed.worlds[k]);
    const [restPos, restTurn] = rest?.[k] ? parts(rest[k]) : [null, null];
    bones.set(node.name, {name: node.name, parent: json.nodes[posed.parents[k]]?.name ?? null, pos, turn, restPos, restTurn});
  });
  return {bones, animations: json.animations?.length || 0};
}
