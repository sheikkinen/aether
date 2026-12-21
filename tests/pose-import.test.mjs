// Pose importers and the OpenPose tool (brief 948): Aether's own poses, written as other tools' skeleton files (other
// bone names, rest poses, headings, units and up axes), come back to the same joint places.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {load} from '../dist/vendor/js-yaml.mjs';
import {createRig, defaultState, posePoints, PRESETS} from '../dist/rig.js';
import {parseBvh, bvhSkeleton} from '../dist/import/bvh.js';
import {readGltf, gltfSkeleton} from '../dist/import/gltf.js';
import {importPose} from '../dist/import/retarget.js';
import {resolvePoints} from '../dist/import/bone-maps.js';
import {poseFileText} from '../tools/pose-import.mjs';
import {fitCamera, fitPose, fitPoseFromPresets, projectRig, readKeypoints} from '../tools/openpose-fit.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {aetherPoints, foreignSkeleton, packGltf, writeBvh, writeGltf} from './skeleton-fixtures.mjs';
await loadPosesFromDisk();

const UP = new T.Vector3(0, 1, 0);
/** The farthest any point lies from where it should, both figures centred on the pelvis and the import turned about
 * the vertical to its best fit (a figure lying on its side has no front to face). */
function worstMiss(key, pose, turnFree = true) {
  const want = aetherPoints(defaultState(key)), got = aetherPoints({...defaultState(key), rootY: pose.rootY, joints: pose.joints});
  let best = Infinity;
  for (let degrees = 0; degrees < (turnFree ? 360 : 1); degrees += 0.5) {
    const turn = new T.Quaternion().setFromAxisAngle(UP, T.MathUtils.degToRad(degrees));
    let worst = 0;
    for (const point in want)
      worst = Math.max(worst, got[point].pos.clone().sub(got.pelvis.pos).applyQuaternion(turn).distanceTo(want[point].pos.clone().sub(want.pelvis.pos)));
    best = Math.min(best, worst);
  }
  return best;
}
const imported = (key, skeleton, options = {}) => importPose(skeleton, {character: PRESETS[key].character, ...options});

// BVH: every pose under three skeletons, three rest poses, turned, in inches or centimetres, Y or Z up.
const BVH_CASES = [
  {profile: 'mixamo-cmu'},
  {profile: 'mixamo-cmu', rest: 't', yaw: 70, units: 39.37},
  {profile: 'daz-genesis', rest: 'a', yaw: -150, units: 100, up: 'z'},
];
for (const key of Object.keys(PRESETS)) for (const options of BVH_CASES) {
  const pose = imported(key, bvhSkeleton(parseBvh(writeBvh(foreignSkeleton(key, options))), 0), {up: options.up});
  assert.equal(pose.profile, options.profile);
  const miss = worstMiss(key, pose);
  assert.ok(miss < 0.02, `${key} from BVH ${JSON.stringify(options)}: a point misses by ${(miss * 100).toFixed(1)} cm`);
  assert.ok(Math.abs(pose.rootY - PRESETS[key].rootY) < 0.02, `${key}: root height ${pose.rootY}, the pose file has ${PRESETS[key].rootY}`);
}
console.log('BVH poses come back to their joint places PASS');

// glTF and GLB: the pose as an animation over a rest pose, as posed nodes with a skin's bind pose, as posed nodes alone.
const GLTF_CASES = [
  [{profile: 'mixamo-cmu', prefix: 'mixamorig:'}, 'animated', false],
  [{profile: 'smpl', rest: 't', yaw: 40}, 'skinned', true],
  [{profile: 'unreal', rest: 'a', yaw: -100}, 'static', true],
  [{profile: 'rigify', rest: 't'}, 'animated', true],
];
for (const key of ['standing', 'jack-o', 'fetus', 'flight']) for (const [options, mode, binary] of GLTF_CASES) {
  const pose = imported(key, gltfSkeleton(await readGltf(packGltf(writeGltf(foreignSkeleton(key, options), mode), binary))));
  const miss = worstMiss(key, pose);
  assert.ok(miss < 0.02, `${key} from ${binary ? 'GLB' : 'glTF'} ${mode} ${options.profile}: a point misses by ${(miss * 100).toFixed(1)} cm`);
}
console.log('glTF and GLB poses come back to their joint places PASS');

// Facing: an upright figure is turned to face front; --keep-heading leaves its turn.
const turned = bvhSkeleton(parseBvh(writeBvh(foreignSkeleton('kneeling', {yaw: 120}))), 0);
assert.ok(worstMiss('kneeling', imported('kneeling', turned), false) < 0.02, 'a turned figure faces front');
assert.ok(worstMiss('kneeling', imported('kneeling', turned, {keepHeading: true}), false) > 0.2, 'keepHeading keeps the turn');
console.log('An imported figure faces front unless told to keep its turn PASS');

// Bone maps: a skeleton with names of its own reads with a map; a skeleton without arms says which bones it lacks.
const renamed = foreignSkeleton('carrying', {});
const own = new Map(renamed.map(bone => [bone.name, 'bone_' + bone.name]));
for (const bone of renamed) { bone.name = own.get(bone.name); bone.parent = bone.parent && own.get(bone.parent); }
const map = {pelvis: ['bone_hips'], spine: ['bone_spine'], chest: ['bone_spine2'], neck: ['bone_neck'], head: ['bone_head'],
  headEnd: ['bone_headtop_end'], hip: ['bone_{side}upleg'], knee: ['bone_{side}leg'], ankle: ['bone_{side}foot'],
  toe: ['bone_{side}toebase'], shoulder: ['bone_{side}arm'], elbow: ['bone_{side}forearm'], wrist: ['bone_{side}hand'],
  handEnd: ['bone_{side}handmiddle1'], eye: ['bone_{side}eye']};
assert.ok(worstMiss('carrying', imported('carrying', bvhSkeleton(parseBvh(writeBvh(renamed)), 0), {map})) < 0.02, 'a bone map reads own names');
const armless = foreignSkeleton('standing', {}).filter(bone => !/arm|hand/.test(bone.name));
assert.throws(() => importPose(bvhSkeleton(parseBvh(writeBvh(armless)), 0)), /no bone for shoulderL, elbowL, wristL/);
assert.equal(resolvePoints(['mixamorig:Hips', 'mixamorig:LeftUpLeg', 'mixamorig:LeftLeg']).profile, 'mixamo-cmu');
console.log('Bone maps read own names and name the bones missing PASS');

// The pose file the command writes reads back as an Aether pose.
const file = load(poseFileText(imported('on-fours', bvhSkeleton(parseBvh(writeBvh(foreignSkeleton('on-fours'))), 0)), {name: 'Crawl', character: 'conan', source: 'crawl.bvh'}));
assert.equal(file.name, 'Crawl');
assert.ok(Number.isFinite(file.rootY) && file.joints.kneeL[0] > 80, 'the written file carries the pose');
console.log('The written pose file is an Aether pose PASS');

// OpenPose: COCO-18, BODY_25, COCO-17 and ComfyUI's list read as the same 18 points; a person is chosen by number.
const kneeling = createRig();
kneeling.apply(defaultState('kneeling'));
const coco18 = projectRig(kneeling, fitCamera(0)).map(([x, y]) => [x, y, 1]);
const body25 = Array.from({length: 25}, () => [0, 0, 0]);
[0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].forEach((k, i) => { body25[k] = coco18[i]; });
assert.deepEqual(readKeypoints({people: [{pose_keypoints_2d: []}, {pose_keypoints_2d: body25.flat()}]}, {person: 1}), coco18);
const coco17 = [0, 15, 14, 17, 16, 5, 2, 6, 3, 7, 4, 11, 8, 12, 9, 13, 10].map(k => coco18[k]);
const fromCoco17 = readKeypoints([{people: [{pose_keypoints_2d: coco17.flat()}]}]);
assert.deepEqual(fromCoco17.filter((_, k) => k !== 1), coco18.filter((_, k) => k !== 1));
assert.throws(() => readKeypoints({people: [{pose_keypoints_2d: coco18.flat()}]}, {person: 2}), /person 2 does not exist/);
console.log('OpenPose keypoint formats read alike PASS');

// Two views of the same moment settle depth: the carrying pose (held out of the starts) fits far closer in 3D.
const carrying = createRig();
carrying.apply(defaultState('carrying'));
const seen = yaw => projectRig(carrying, fitCamera(yaw)).map(([x, y]) => [x, y, 1]);
const apart = fitted => { const a = posePoints(fitted), b = posePoints(carrying); return a.reduce((s, p, k) => s + p.clone().sub(a[1]).distanceTo(b[k].clone().sub(b[1])), 0) / a.length; };
const oneView = fitPoseFromPresets(seen(40), {yaw: 40, exclude: 'carrying', rounds: [16, 8, 4, 2]});
const twoViews = fitPoseFromPresets([{keypoints: seen(0), yaw: 0}, {keypoints: seen(90), yaw: 90}], {exclude: 'carrying', rounds: [16, 8, 4, 2]});
assert.ok(apart(twoViews.rig) < 0.05 && apart(twoViews.rig) < apart(oneView.rig) / 3, `3D miss: one view ${apart(oneView.rig)}, two ${apart(twoViews.rig)}`);
// joint limits: even from a lying start, the fit never bends a neck or a knee past what a body can
const limited = fitPose(seen(40), {yaw: 40, start: 'reclining', rounds: [16, 8, 4]}).state.joints;
assert.ok(limited.neck[0] <= 70 && limited.neck[0] >= -50 && limited.kneeL[0] <= 160, `limits kept: neck ${limited.neck}, knee ${limited.kneeL}`);
console.log('Two views settle depth; the fit keeps to joint limits PASS', apart(oneView.rig).toFixed(3), apart(twoViews.rig).toFixed(3));

// Real files (brief 948, 2026-12-21: CMU, three.js's pirouette, Mixamo's Xbot and Soldier) taught three cases.
/** The largest angle in degrees between a file's bone and the imported figure's. */
function worstBoneAngle(pose) {
  const got = aetherPoints({...defaultState('standing'), rootY: pose.rootY, joints: pose.joints});
  const bones = [['pelvis', 'neck'], ['neck', 'head'], ['head', 'headEnd'], ...['L', 'R'].flatMap(s => [['shoulder' + s, 'elbow' + s],
    ['elbow' + s, 'wrist' + s], ['wrist' + s, 'handEnd' + s], ['hip' + s, 'knee' + s], ['knee' + s, 'ankle' + s], ['ankle' + s, 'toe' + s]])];
  return Math.max(...bones.filter(([a, b]) => pose.places[a] && pose.places[b]).map(([a, b]) => T.MathUtils.radToDeg(
    pose.places[b].clone().sub(pose.places[a]).angleTo(got[b].pos.clone().sub(got[a].pos)))));
}
// 1. CMU puts its top spine bone on the neck and its finger base on the wrist, with the fingertip on a bone that turns
//    by itself: the importer takes the next bone along and aims the hand at the tip.
const cmu = foreignSkeleton('on-fours', {rest: 't'});
const named = name => cmu.find(bone => bone.name === name);
Object.assign(named('spine2'), {pos: named('neck').pos.clone(), restPos: named('neck').restPos.clone()});
for (const side of ['left', 'right']) {
  const hand = named(side + 'hand'), tip = named(side + 'handmiddle1');
  const base = {...hand, name: side + 'fingerbase', parent: hand.name, turn: hand.turn.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.7))};
  cmu.splice(cmu.indexOf(tip), 0, base);
  Object.assign(tip, {name: side + 'handindex1', parent: base.name});
}
const cmuPose = importPose(bvhSkeleton(parseBvh(writeBvh(cmu)), 0));
assert.ok(worstBoneAngle(cmuPose) < 2, `CMU-like file: a bone is ${worstBoneAngle(cmuPose).toFixed(1)}° off`);
// 2. Some files repeat a bone name (pirouette.bvh has two rThumb): the first is mapped and the file still reads.
const twice = bvhSkeleton(parseBvh(`HIERARCHY
ROOT a
{ OFFSET 0 0 0 CHANNELS 3 Xposition Yposition Zposition
  JOINT b { OFFSET 0 1 0 CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT b { OFFSET 0 1 0 CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT c { OFFSET 0 1 0 CHANNELS 3 Zrotation Xrotation Yrotation End Site { OFFSET 0 1 0 } } } } }
MOTION
Frames: 1
Frame Time: 0.1
0 0 0 0 0 0 90 0 0 0 0 0`), 0);
assert.deepEqual(twice.bones.get('b').pos.toArray(), [0, 1, 0], 'the first bone of a repeated name is kept');
assert.ok(twice.bones.get('c').pos.distanceTo(new T.Vector3(-1, 2, 0)) < 1e-9, 'a bone under the second hangs from the second');
// 3. Poser and Genesis 1 names (hip, abdomen, chest, neck, lShldr, lThigh, leftEye) read as Daz.
assert.equal(resolvePoints(['hip', 'abdomen', 'chest', 'neck', 'head', 'lShldr', 'lForeArm', 'lHand', 'lThigh', 'lShin', 'lFoot', 'leftEye']).points.chest, 'chest');
console.log('Bones on their neighbours, repeated names and Poser names PASS');
