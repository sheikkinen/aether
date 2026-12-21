// A posed skeleton from the bytes of a BVH, glTF or GLB file, in the browser or in Node (brief 948).
import {parseBvh, bvhSkeleton} from './bvh.js';
import {readGltf, gltfSkeleton} from './gltf.js';

/** True for a file name the importer reads. */
export const isSkeletonFile = name => /\.(bvh|gltf|glb)$/i.test(name);

/** The posed skeleton in a file: options.frame (BVH), options.animation and options.time (glTF); readExternal(uri)
 * gives the bytes of a glTF's separate .bin file. */
export async function skeletonFromBytes(name, bytes, {frame = 0, animation = 0, time = 0} = {}, readExternal = null) {
  const kind = name.toLowerCase().match(/\.(bvh|gltf|glb)$/)?.[1];
  if (kind === 'bvh') return bvhSkeleton(parseBvh(new TextDecoder().decode(bytes)), frame);
  if (kind === 'gltf' || kind === 'glb') return gltfSkeleton(await readGltf(bytes, readExternal), {animation, time});
  throw Error(`Cannot read ${name}: give a .bvh, .gltf or .glb file`);
}
