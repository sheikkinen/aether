// A read glTF file (gltf.js) built as three.js objects: its node tree and its meshes, rigid or skinned. Animals
// (animals.js) and props (scene-props.js) share it; each gives its own materials.
import * as T from '../vendor/three.module.js';
import {readAccessor} from './gltf.js';

/** A primitive's geometry: points, normals, texture coordinates, bone indices and weights, and triangles. */
export function primitiveGeometry(file, primitive) {
  const shape = new T.BufferGeometry(), flat = index => readAccessor(file, index).flat();
  const {POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0} = primitive.attributes;
  shape.setAttribute('position', new T.Float32BufferAttribute(flat(POSITION), 3));
  if (NORMAL !== undefined) shape.setAttribute('normal', new T.Float32BufferAttribute(flat(NORMAL), 3));
  if (TEXCOORD_0 !== undefined) shape.setAttribute('uv', new T.Float32BufferAttribute(flat(TEXCOORD_0), 2));
  if (JOINTS_0 !== undefined) shape.setAttribute('skinIndex', new T.Uint16BufferAttribute(flat(JOINTS_0), 4));
  if (WEIGHTS_0 !== undefined) shape.setAttribute('skinWeight', new T.Float32BufferAttribute(flat(WEIGHTS_0), 4));
  if (primitive.indices !== undefined) shape.setIndex(flat(primitive.indices));
  if (NORMAL === undefined) shape.computeVertexNormals();
  return shape;
}

/** The file's node tree as three.js objects (bones where a skin uses them), each at its own place, turn and size. */
export function buildNodes(json) {
  const boneAt = new Set((json.skins || []).flatMap(skin => skin.joints));
  const nodes = json.nodes.map((node, k) => {
    const object = boneAt.has(k) ? new T.Bone() : new T.Object3D();
    object.name = node.name ?? '';
    if (node.matrix) new T.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    return object;
  });
  json.nodes.forEach((node, k) => (node.children || []).forEach(child => nodes[k].add(nodes[child])));
  return nodes;
}

/** Hang each mesh on its node, skinned to its skin's bones or rigid, painted by paintFor(the glTF material index). */
export function buildMeshes(file, nodes, paintFor) {
  const {json} = file;
  const meshes = [];
  json.nodes.forEach((node, k) => {
    if (node.mesh === undefined) return;
    const skin = node.skin !== undefined ? json.skins[node.skin] : null;
    const skeleton = skin && new T.Skeleton(skin.joints.map(joint => nodes[joint]),
      readAccessor(file, skin.inverseBindMatrices).map(values => new T.Matrix4().fromArray(values)));
    for (const primitive of json.meshes[node.mesh].primitives) {
      const shape = primitiveGeometry(file, primitive), paint = paintFor(primitive.material);
      const mesh = skeleton && primitive.attributes.JOINTS_0 !== undefined ? new T.SkinnedMesh(shape, paint) : new T.Mesh(shape, paint);
      nodes[k].add(mesh);
      // glTF skins ignore the mesh node's own transform (the joints and inverse bind matrices place every point): an
      // identity bind matrix with three's attached mode gives exactly that, wherever the mesh hangs
      if (mesh.isSkinnedMesh) mesh.bind(skeleton, new T.Matrix4());
      meshes.push(mesh);
    }
  });
  return meshes;
}

/** The scene's root nodes of a read file, added under a group. */
export function addSceneRoots(file, nodes, group) {
  for (const k of file.json.scenes?.[file.json.scene ?? 0]?.nodes ?? [0]) group.add(nodes[k]);
}
