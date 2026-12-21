// Write Aether poses as other tools' skeleton files, for the importer's round-trip tests (brief 948): the same pose under
// another skeleton's bone names, another rest pose (arms down, T or A), another heading, units and up axis.
import * as T from '../dist/vendor/three.module.js';
import {createRig, defaultState} from '../dist/rig.js';
import {BONE_MAPS, expandMap} from '../dist/import/bone-maps.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
// point: [Aether joint it sits on, offset in that joint's frame, parent point]
const POINTS = {
  pelvis: ['root', [0, 0, 0], null], spine: ['spine', [0, 0, 0], 'pelvis'], chest: ['chest', [0, 0, 0], 'spine'],
  neck: ['neck', [0, 0, 0], 'chest'], head: ['head', [0, 0, 0], 'neck'], headEnd: ['head', [0, 0.2, 0], 'head'],
};
for (const [s, x] of [['L', 1], ['R', -1]]) Object.assign(POINTS, {
  ['eye' + s]: ['head', [0.042 * x, 0.103, 0.114], 'head'],
  ['shoulder' + s]: ['shoulder' + s, [0, 0, 0], 'chest'], ['elbow' + s]: ['elbow' + s, [0, 0, 0], 'shoulder' + s],
  ['wrist' + s]: ['wrist' + s, [0, 0, 0], 'elbow' + s], ['handEnd' + s]: ['wrist' + s, [0, -0.1, 0], 'wrist' + s],
  ['hip' + s]: ['hip' + s, [0, 0, 0], 'pelvis'], ['knee' + s]: ['knee' + s, [0, 0, 0], 'hip' + s],
  ['ankle' + s]: ['ankle' + s, [0, 0, 0], 'knee' + s], ['toe' + s]: ['ankle' + s, [0, -0.055, 0.19], 'ankle' + s],
});
const ARM = /^(shoulder|elbow|wrist|handEnd)/;

/** Each point's world place in an Aether pose (and the joint's world turn), for checking an import against. */
export function aetherPoints(state) {
  const rig = createRig();
  rig.apply(state);
  return Object.fromEntries(Object.entries(POINTS).map(([point, [joint, offset]]) =>
    [point, {pos: rig.joints[joint].localToWorld(V(...offset)), turn: rig.joints[joint].getWorldQuaternion(new T.Quaternion())}]));
}

/** The skeleton of an Aether pose as another tool would hold it: names, parents, rest and posed places and turns.
 * options: profile (BONE_MAPS key), rest ('aether', 't' or 'a'), yaw (degrees), units (per metre), up ('y' or 'z'). */
export function foreignSkeleton(poseKey, {profile = 'mixamo-cmu', rest = 'aether', yaw = 0, units = 1, up = 'y', prefix = ''} = {}) {
  const names = Object.fromEntries(Object.entries(expandMap(BONE_MAPS[profile])).map(([point, list]) => [point, prefix + list[0]]));
  const posed = aetherPoints(defaultState(poseKey)), still = aetherPoints({...defaultState('standing'), joints: {}});
  const armAngle = {aether: 0, t: 90, a: 45}[rest];
  const restTurn = point => new T.Quaternion().setFromAxisAngle(V(0, 0, 1),
    ARM.test(point) ? T.MathUtils.degToRad(armAngle) * (point.endsWith('L') ? 1 : -1) : 0);
  const world = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), up === 'z' ? Math.PI / 2 : 0)
    .multiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), T.MathUtils.degToRad(yaw)));
  const restPos = {};
  for (const [point, [, , parent]] of Object.entries(POINTS))
    restPos[point] = parent ? still[point].pos.clone().sub(still[parent].pos).applyQuaternion(restTurn(parent)).add(restPos[parent]) : still[point].pos.clone();
  const bones = Object.entries(POINTS).filter(([point]) => names[point]).map(([point, [, , parent]]) => ({
    point, name: names[point], parent: parent && names[parent],
    pos: posed[point].pos.clone().add(V(0.3, 0, -0.2)).applyQuaternion(world).multiplyScalar(units),
    turn: world.clone().multiply(posed[point].turn),
    restPos: restPos[point].clone().applyQuaternion(world).multiplyScalar(units),
    restTurn: world.clone().multiply(restTurn(point)),
  }));
  return bones;
}

/** A bone's turn relative to its parent's, for a world turn picked by worldTurn(bone). */
const local = (bones, bone, worldTurn) => {
  const parent = bones.find(b => b.name === bone.parent);
  return parent ? worldTurn(parent).invert().multiply(worldTurn(bone)) : worldTurn(bone);
};
// BVH's rest pose has no turns, so a BVH bone's world turn is its motion since rest
const sinceRest = bone => bone.turn.clone().multiply(bone.restTurn.clone().invert());

/** A BVH file of a foreign skeleton (leaves get an End Site of their own). */
export function writeBvh(bones) {
  const lines = ['HIERARCHY'];
  const values = [];
  const write = (bone, depth) => {
    const pad = '  '.repeat(depth), parent = bones.find(b => b.name === bone.parent);
    const offset = parent ? bone.restPos.clone().sub(parent.restPos) : bone.restPos;
    const euler = new T.Euler().setFromQuaternion(local(bones, bone, sinceRest), 'ZXY');
    lines.push(`${pad}${parent ? 'JOINT' : 'ROOT'} ${bone.name}`, `${pad}{`, `${pad}  OFFSET ${offset.toArray().join(' ')}`);
    lines.push(`${pad}  CHANNELS ${parent ? 3 : 6} ${parent ? '' : 'Xposition Yposition Zposition '}Zrotation Xrotation Yrotation`);
    if (!parent) values.push(...bone.pos.toArray());
    values.push(...[euler.z, euler.x, euler.y].map(T.MathUtils.radToDeg));
    const children = bones.filter(b => b.parent === bone.name);
    children.forEach(child => write(child, depth + 1));
    if (!children.length) lines.push(`${pad}  End Site`, `${pad}  {`, `${pad}    OFFSET 0 0.01 0`, `${pad}  }`);
    lines.push(`${pad}}`);
  };
  write(bones.find(b => !b.parent), 0);
  return [...lines, 'MOTION', 'Frames: 2', 'Frame Time: 0.033333', values.join(' '), values.map(() => 0).join(' ')].join('\n');
}

/** A glTF document of a foreign skeleton under an armature node that scales centimetres to metres.
 * mode: 'animated' (nodes at rest, the pose as a one-key animation), 'static' (nodes posed, no rest pose) or
 * 'skinned' (nodes posed, the rest pose as the skin's bind matrices). Gives {json, bin}. */
export function writeGltf(bones, mode = 'animated') {
  const floats = [];
  const put = (values, type, count) => {
    const offset = floats.length * 4;
    floats.push(...values);
    return {offset, length: values.length * 4, type, count};
  };
  const armature = new T.Matrix4().makeScale(0.01, 0.01, 0.01);
  const restWorld = b => new T.Matrix4().compose(b.restPos.clone().multiplyScalar(100), b.restTurn, V(1, 1, 1));
  const restLocal = (b, key) => { const p = bones.find(x => x.name === b.parent); return p ? p[key].clone().invert().multiply(b[key]) : b[key].clone(); };
  const nodes = bones.map(b => {
    const parent = bones.find(x => x.name === b.parent);
    const offset = parent ? b.restPos.clone().sub(parent.restPos).applyQuaternion(parent.restTurn.clone().invert()) : b.restPos.clone();
    const node = {name: b.name, translation: offset.multiplyScalar(100).toArray(), rotation: restLocal(b, 'restTurn').toArray()};
    if (mode !== 'animated') { node.rotation = restLocal(b, 'turn').toArray(); if (!parent) node.translation = b.pos.clone().multiplyScalar(100).toArray(); }
    const children = bones.filter(x => x.parent === b.name).map(x => bones.indexOf(x) + 1);
    if (children.length) node.children = children;
    return node;
  });
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}],
    nodes: [{name: 'Armature', scale: [0.01, 0.01, 0.01], children: [1]}, ...nodes], accessors: [], bufferViews: [], buffers: []};
  const accessor = (values, type, count, componentType = 5126) => {
    const view = put(values, type, count);
    json.bufferViews.push({buffer: 0, byteOffset: view.offset, byteLength: view.length});
    json.accessors.push({bufferView: json.bufferViews.length - 1, componentType, count, type});
    return json.accessors.length - 1;
  };
  if (mode === 'animated') {
    const time = accessor([0], 'SCALAR', 1);
    json.animations = [{channels: [], samplers: []}];
    bones.forEach((b, k) => {
      const clip = json.animations[0];
      clip.samplers.push({input: time, output: accessor(restLocal(b, 'turn').toArray(), 'VEC4', 1)});
      clip.channels.push({sampler: clip.samplers.length - 1, target: {node: k + 1, path: 'rotation'}});
      if (!b.parent) {
        clip.samplers.push({input: time, output: accessor(b.pos.clone().multiplyScalar(100).toArray(), 'VEC3', 1)});
        clip.channels.push({sampler: clip.samplers.length - 1, target: {node: k + 1, path: 'translation'}});
      }
    });
  }
  if (mode === 'skinned') {
    const binds = bones.flatMap(b => armature.clone().multiply(restWorld(b)).invert().toArray());
    json.skins = [{joints: bones.map((_, k) => k + 1), inverseBindMatrices: accessor(binds, 'MAT4', bones.length)}];
    json.nodes.push({name: 'Body', skin: 0});
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  const bin = new Uint8Array(new Float32Array(floats).buffer);
  return {json, bin};
}

/** The same document as a .gltf text with its buffer inline, or as .glb bytes. */
export function packGltf({json, bin}, binary = false) {
  const doc = structuredClone(json);
  if (!binary) {
    doc.buffers = [{byteLength: bin.length, uri: 'data:application/octet-stream;base64,' + Buffer.from(bin).toString('base64')}];
    return JSON.stringify(doc);
  }
  doc.buffers = [{byteLength: bin.length}];
  const pad = (bytes, fill) => { const out = new Uint8Array(Math.ceil(bytes.length / 4) * 4).fill(fill); out.set(bytes); return out; };
  const text = pad(new TextEncoder().encode(JSON.stringify(doc)), 0x20), body = pad(bin, 0);
  const out = new Uint8Array(12 + 8 + text.length + 8 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546C67, true); view.setUint32(4, 2, true); view.setUint32(8, out.length, true);
  view.setUint32(12, text.length, true); view.setUint32(16, 0x4E4F534A, true); out.set(text, 20);
  view.setUint32(20 + text.length, body.length, true); view.setUint32(24 + text.length, 0x004E4942, true); out.set(body, 28 + text.length);
  return out;
}
