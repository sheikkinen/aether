// A motion file a figure can carry (brief 948, addendum 10): its moves (a BVH has one, a glTF or GLB one per animation)
// and Aether's pose at any moment of one, read by the pose importer. The figure's joints stay the truth a scene renders
// from; the motion is where they came from and lets the moment be moved.
import {parseBvh, bvhSkeleton} from './bvh.js';
import {readGltf, gltfSkeleton, readAccessor} from './gltf.js';
import {importPose} from './retarget.js';
import {isSecondArm} from '../rig.js';

/** A motion's key: its file name without folders, in lower case, so a path written in a scene matches a picked file. */
export const motionKey = file => String(file ?? '').split(/[\\/]/).pop().toLowerCase();

/** A read motion file: its name, its moves ({name, duration} in seconds) and skeletonAt(move, time). */
export async function readMotion(name, bytes, readExternal = null) {
  const kind = name.toLowerCase().match(/\.(bvh|gltf|glb)$/)?.[1];
  if (kind === 'bvh') return bvhMotion(name, parseBvh(new TextDecoder().decode(bytes)));
  if (kind === 'gltf' || kind === 'glb') return gltfMotion(name, await readGltf(bytes, readExternal));
  throw Error(`Cannot read ${name}: give a .bvh, .gltf or .glb file`);
}

/** A BVH's one move, named after its file, sampled at the frame nearest the time. */
function bvhMotion(name, bvh) {
  const last = bvh.frames.length - 1, move = name.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  return {name, clips: [{name: move, duration: last * bvh.frameTime}],
    skeletonAt: (clip, time) => bvhSkeleton(bvh, Math.min(last, Math.max(0, Math.round(time / bvh.frameTime))))};
}

/** A glTF's animations as moves (Blender's doubled "Armature|Move" copies left out when plain ones exist, and the
 * "Move_RM" root-motion copy of a move that also comes in place). */
function gltfMotion(name, file) {
  const all = (file.json.animations || []).map((animation, index) => ({name: animation.name || `Move ${index + 1}`, index,
    duration: Math.max(0, ...animation.samplers.map(sampler => readAccessor(file, sampler.input).flat().reduce((a, b) => Math.max(a, b), 0)))}));
  const plain = all.filter(clip => !clip.name.includes('|'));
  // a root-motion copy ("Roll_RM") of a move that also comes in place says nothing more: the figure stays in place
  const kept = (plain.length ? plain : all).filter((clip, _, list) => !/_RM$/.test(clip.name) || !list.some(other => other.name === clip.name.slice(0, -3)));
  const clips = kept.length ? kept : [{name: 'Pose', index: -1, duration: 0}];
  return {name, clips: clips.map(({name: move, duration}) => ({name: move, duration})),
    skeletonAt: (clip, time) => gltfSkeleton(file, {animation: (clips.find(each => each.name === clip) ?? clips[0]).index, time})};
}

/** The move a figure's motion names, or the file's first when it names none or one the file lacks. */
export function motionClip(motion, clip) {
  return motion.clips.find(each => each.name === clip) ?? motion.clips[0];
}

/** Pose a figure at its motion's moment: joints read from the file (wings and second arms keep theirs), stood on the
 * floor. Gives the importer's result (its skeleton profile and scale) for a status line. */
export function poseFigureAt(figure, motion) {
  const clip = motionClip(motion, figure.motion.clip), time = Math.min(Math.max(0, figure.motion.time), clip.duration);
  const pose = importPose(motion.skeletonAt(clip.name, time), {character: figure.character});
  const kept = Object.fromEntries(Object.keys(figure.joints).filter(id => id.startsWith('wing') || isSecondArm(id)).map(id => [id, figure.joints[id]]));
  figure.joints = {...figure.joints, ...pose.joints, ...kept};
  figure.position[1] = pose.rootY;
  return pose;
}
