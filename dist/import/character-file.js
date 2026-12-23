// A new character from a rigged, skinned glTF or GLB file (B-22): its skeleton is found by the bone maps
// (bone-maps.js), the bones Aether drives are given the skinned body's names (skinned.js), and its skinned meshes are
// merged into one body in Aether's own model shape ({bones, arrays}, as tools/export-human.py writes it), so the body
// poses with the same joints, moves, constraints and settle as the built-in figures. Pure: no page, no files.
import * as T from '../vendor/three.module.js';
import {resolvePoints, expandMap, BONE_MAPS} from './bone-maps.js';
import {readAccessor} from './gltf.js';

/** The skinned body's bone name for each point Aether drives (skinned.js BONE_JOINT); every one is required. */
const POINT_BONE = {pelvis: 'Pelvis', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head'};
for (const side of ['L', 'R']) {
  Object.assign(POINT_BONE, {['shoulder' + side]: 'UpperArm.' + side, ['elbow' + side]: 'Forearm.' + side, ['wrist' + side]: 'Hand.' + side,
    ['hip' + side]: 'Thigh.' + side, ['knee' + side]: 'Shin.' + side, ['ankle' + side]: 'Foot.' + side});
}
export const REQUIRED_POINTS = Object.freeze(Object.keys(POINT_BONE));
const TAKEN = new Set([...Object.values(POINT_BONE), 'Clavicle.L', 'Clavicle.R']);

/** The file's skeleton as the maps see it: the best map's points, or an error naming the bones that were missing. */
export function findSkeleton(boneNames, fileName = 'The file') {
  const found = resolvePoints(boneNames);
  const missing = REQUIRED_POINTS.filter(point => !found.points[point]);
  if (missing.length) {
    const wanted = expandMap(BONE_MAPS[found.profile] ?? {});
    const lines = missing.map(point => `${point} (${(wanted[point] ?? []).join(' or ') || 'no name known'})`);
    throw Error(`${fileName}: its skeleton matches no bone map (closest: ${found.profile}). Missing bones: ${lines.join(', ')}`);
  }
  const twice = REQUIRED_POINTS.find((point, i) => REQUIRED_POINTS.findIndex(other => found.points[other] === found.points[point]) !== i);
  if (twice) throw Error(`${fileName}: bone ${found.points[twice]} stands for two points; Aether needs one bone each`);
  return found;
}

/** Each joint's place in the bind pose (the inverse of its inverse bind matrix), in the skinned meshes' frame. */
function bindPlaces(file, skin) {
  return readAccessor(file, skin.inverseBindMatrices).map(values => new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(values).invert()));
}

/** The joints of the skin from the pelvis down, parents first, as indices into skin.joints. */
function pelvisDown(json, skin, pelvisNode) {
  const slot = new Map(skin.joints.map((node, k) => [node, k])), order = [];
  const walk = node => {
    if (slot.has(node)) order.push(slot.get(node));
    for (const child of json.nodes[node].children ?? []) walk(child);
  };
  walk(pelvisNode);
  return order;
}

/** The bones of the new body: [{name, parent, head}], from the kept joints, the driven ones renamed. */
function renamedBones(json, skin, kept, places, points) {
  const nodeName = k => json.nodes[skin.joints[k]].name ?? `bone${k}`;
  const renamed = new Map(Object.entries(points).filter(([point]) => POINT_BONE[point]).map(([point, bone]) => [bone, POINT_BONE[point]]));
  const parentOf = new Map();
  json.nodes.forEach((node, k) => (node.children ?? []).forEach(child => parentOf.set(child, k)));
  for (const side of ['L', 'R']) {   // a bone between the chest and the upper arm rides the chest as a collarbone
    const shoulderNode = skin.joints[kept.find(k => nodeName(k) === points['shoulder' + side])];
    const above = parentOf.get(shoulderNode), aboveName = json.nodes[above]?.name;
    if (aboveName && aboveName !== points.chest && !renamed.has(aboveName)) renamed.set(aboveName, 'Clavicle.' + side);
  }
  const at = new Map(kept.map((k, i) => [skin.joints[k], i]));
  return kept.map((k, i) => {
    const own = nodeName(k), name = renamed.get(own) ?? (TAKEN.has(own) ? own + '_' : own);
    const parentNode = parentOf.get(skin.joints[k]);
    return {name, parent: i === 0 ? -1 : at.get(parentNode) ?? 0, head: places[k].toArray().map(n => Math.round(n * 1e5) / 1e5)};
  });
}

/** The primitives skinned to the skin at `skinAt`, each read: points, normals, joints, weights, UVs and triangles. */
function skinnedParts(file, skinAt) {
  const {json} = file, parts = [];
  json.nodes.forEach(node => {
    if (node.mesh === undefined || node.skin !== skinAt) return;
    for (const primitive of json.meshes[node.mesh].primitives) {
      const {POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0} = primitive.attributes;
      if (JOINTS_0 === undefined || WEIGHTS_0 === undefined) continue;
      const read = at => at !== undefined ? readAccessor(file, at) : null, points = read(POSITION);
      parts.push({points, normals: read(NORMAL), uvs: read(TEXCOORD_0), joints: read(JOINTS_0), weights: read(WEIGHTS_0),
        triangles: primitive.indices !== undefined ? read(primitive.indices) : points.map((_, v) => [v]), material: primitive.material});
    }
  });
  return parts;
}

/** Every primitive skinned to the first skin, merged into typed arrays (filled in place: a body has a million
 * numbers, too many to pass as arguments): points, normals, four weights each (on the kept bones), UVs; `loose` counts
 * the points held mostly by bones outside the body (slotOf gives undefined), which then ride the pelvis. */
function mergedArrays(file, skinAt, slotOf) {
  const parts = skinnedParts(file, skinAt), n = parts.reduce((sum, part) => sum + part.points.length, 0);
  if (!n) throw Error('it has no mesh skinned to its skeleton');
  const arrays = {position: new Float32Array(n * 3), normal: new Float32Array(n * 3), skinIndex: new Uint16Array(n * 4),
    skinWeight: new Float32Array(n * 4), index: new Uint32Array(parts.reduce((sum, part) => sum + part.triangles.length, 0))};
  const uv = parts.every(part => part.uvs) ? new Float32Array(n * 2) : null;
  let point = 0, corner = 0, largest = parts[0], loose = 0;
  for (const part of parts) {
    part.points.forEach((p, v) => {
      const at = point + v, total = part.weights[v].reduce((sum, w) => sum + w, 0) || 1;
      if (part.joints[v].reduce((sum, joint, c) => sum + (slotOf(joint) === undefined ? 0 : part.weights[v][c]), 0) < total / 2) loose += 1;
      arrays.position.set(p, at * 3);
      arrays.normal.set(part.normals?.[v] ?? [0, 1, 0], at * 3);
      arrays.skinIndex.set(part.joints[v].map(joint => slotOf(joint) ?? 0), at * 4);   // a bone outside the body: the pelvis
      arrays.skinWeight.set(part.weights[v].map(w => w / total), at * 4);
      if (uv) uv.set([part.uvs[v][0], 1 - part.uvs[v][1]], at * 2);   // glTF counts v from the picture's top, Aether's skin from its bottom
    });
    for (const [v] of part.triangles) arrays.index[corner++] = v + point;
    point += part.points.length;
    if (part.points.length > largest.points.length) largest = part;
  }
  if (uv) arrays.uv = uv;
  if (parts.some(part => !part.normals)) arrays.normal = computedNormals(arrays);
  return {arrays, material: largest.material, loose};
}

/** Normals worked out from the triangles, for a file that has none. */
function computedNormals(arrays) {
  const shape = new T.BufferGeometry();
  shape.setAttribute('position', new T.BufferAttribute(arrays.position, 3));
  shape.setIndex(new T.BufferAttribute(arrays.index, 1));
  shape.computeVertexNormals();
  return shape.attributes.normal.array;
}

/** A read glTF file (gltf.js readGltf) as a skinned-body model: {model: {bones, arrays}, profile, legLength (the file's
 * units, hip to ankle), material (the glTF index of the largest part's material), loosePoints (held by no bone of the
 * body, e.g. Blender's neutral_bone: they stay with the pelvis)}. Throws a plain message when the file has
 * no skin or its skeleton matches no bone map. */
export function characterFromGltf(file, fileName = 'The file') {
  const {json} = file, skinAt = 0, skin = json.skins?.[skinAt];
  if (!skin || skin.inverseBindMatrices === undefined) throw Error(`${fileName}: it has no skinned skeleton (rig it and export with skinning)`);
  const names = skin.joints.map(node => json.nodes[node].name ?? '');
  const {profile, points} = findSkeleton(names, fileName);
  const pelvisSlot = names.indexOf(points.pelvis), kept = pelvisDown(json, skin, skin.joints[pelvisSlot]);
  const slotOf = new Map(kept.map((k, i) => [k, i]));
  const places = bindPlaces(file, skin);
  const bones = renamedBones(json, skin, kept, places, points);
  let merged;
  try { merged = mergedArrays(file, skinAt, joint => slotOf.get(joint)); }
  catch (error) { throw Error(`${fileName}: ${error.message}`); }
  const head = name => new T.Vector3(...bones.find(b => b.name === name).head);
  return {model: {bones, arrays: merged.arrays}, profile, legLength: head('Thigh.L').distanceTo(head('Foot.L')), material: merged.material,
    loosePoints: merged.loose};
}
