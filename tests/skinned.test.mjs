import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createRig, defaultState, POSE_KEYS, posePoints} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {bakedMaterial, makeSkinnedBody, readModel} from '../dist/skinned.js';
await loadPosesFromDisk();

// A made-up skeleton in the exporter's shape (Y up, facing +Z, arms slanting down as a MakeHuman body rests), with
// one point on each bone's head held by that bone alone.
const B = (name, parent, head, tail) => ({name, parent, head, tail});
const bones = [B('Pelvis', -1, [0, .92, 0], [0, 1.05, 0]), B('Spine', 0, [0, 1.05, 0], [0, 1.2, 0]), B('Chest', 1, [0, 1.2, 0], [0, 1.42, 0]),
  B('Neck', 2, [0, 1.42, 0], [0, 1.52, 0]), B('Head', 3, [0, 1.52, 0], [0, 1.7, 0])];
for (const [side, s] of [['L', 1], ['R', -1]]) {
  const at = name => bones.findIndex(b => b.name === name);
  bones.push(B('Clavicle.' + side, 2, [.02 * s, 1.4, 0], [.17 * s, 1.38, 0]));
  bones.push(B('UpperArm.' + side, at('Clavicle.' + side), [.17 * s, 1.38, 0], [.35 * s, 1.2, 0]));
  bones.push(B('Forearm.' + side, at('UpperArm.' + side), [.35 * s, 1.2, 0], [.5 * s, 1.03, 0]));
  bones.push(B('Hand.' + side, at('Forearm.' + side), [.5 * s, 1.03, 0], [.56 * s, .96, 0]));
  bones.push(B('Thigh.' + side, 0, [.1 * s, .9, 0], [.11 * s, .5, 0]));
  bones.push(B('Shin.' + side, at('Thigh.' + side), [.11 * s, .5, 0], [.12 * s, .08, 0]));
  bones.push(B('Foot.' + side, at('Shin.' + side), [.12 * s, .08, 0], [.12 * s, .02, .15]));
}
const n = bones.length, triangles = 1;
const arrays = [new Float32Array(bones.flatMap(b => b.head)), new Float32Array(n * 3).fill(0), new Uint16Array(bones.flatMap((b, i) => [i, 0, 0, 0])),
  new Float32Array(bones.flatMap(() => [1, 0, 0, 0])), new Uint32Array([0, 1, 2])];
const bytes = new Uint8Array(arrays.reduce((sum, a) => sum + a.byteLength, 0));
arrays.reduce((at, a) => { bytes.set(new Uint8Array(a.buffer), at); return at + a.byteLength; }, 0);
const model = readModel(JSON.stringify({points: n, triangles, bones}), bytes.buffer);
assert.throws(() => readModel(JSON.stringify({points: n + 1, triangles, bones}), bytes.buffer), /do not match/);
console.log('A model reads from its arrays, and a wrong count is refused PASS');

// Posed by the rig: each limb lies along its Aether segment (the body keeps its own lengths), at rest and after turns.
const rig = createRig(), pose = makeSkinnedBody(T, rig, model, new T.MeshBasicMaterial());
const mesh = rig.actor.getObjectByName('Skin'), point = name => mesh.getVertexPosition(bones.findIndex(b => b.name === name), new T.Vector3()).applyMatrix4(mesh.matrixWorld);
const joint = id => rig.joints[id].getWorldPosition(new T.Vector3());
const LIMBS = [['UpperArm.L', 'Forearm.L', 'shoulderL', 'elbowL'], ['Forearm.L', 'Hand.L', 'elbowL', 'wristL'], ['Forearm.R', 'Hand.R', 'elbowR', 'wristR'],
  ['Thigh.R', 'Shin.R', 'hipR', 'kneeR'], ['Shin.R', 'Foot.R', 'kneeR', 'ankleR'], ['Thigh.L', 'Shin.L', 'hipL', 'kneeL']];
const along = when => { for (const [from, to, a, b] of LIMBS) {
  const cos = point(to).sub(point(from)).normalize().dot(joint(b).sub(joint(a)).normalize());
  assert.ok(cos > .995, `${from} along ${a}-${b} ${when}: cosine ${cos.toFixed(4)}`);
} };
const state = defaultState('standing');
rig.apply(state); pose(); along('at rest');
assert.ok(point('Foot.L').distanceTo(joint('ankleL')) < .03, 'the legs are sized to Aether\'s: the ankle on the ankle');
state.joints.shoulderL = [0, 0, 80]; state.joints.hipR = [-90, 0, 0]; state.joints.kneeR = [90, 0, 0];
rig.apply(state); pose(); along('posed');
console.log('The skinned body follows the rig\'s joints, arms and legs PASS');

// OpenPose keypoints come from the body's bones, so the skeleton lies on the skin.
const keys = posePoints(rig);
assert.ok(keys[POSE_KEYS.indexOf('wristL')].distanceTo(point('Hand.L')) < 1e-6, 'the wrist keypoint is the hand bone');
assert.ok(keys[POSE_KEYS.indexOf('kneeR')].distanceTo(point('Shin.R')) < 1e-6, 'the knee keypoint is the shin bone');
console.log('OpenPose keypoints on the skinned body PASS');

// A model with UVs reads them after the triangles; the baked skin's CPU lookup reads the picture with v = 0 at the bottom.
const uvs = new Float32Array(n * 2).map((_, i) => i % 2 ? .25 : .75);
const withUv = new Uint8Array(bytes.byteLength + uvs.byteLength); withUv.set(bytes); withUv.set(new Uint8Array(uvs.buffer), bytes.byteLength);
const uvModel = readModel(JSON.stringify({points: n, triangles, uv: true, bones}), withUv.buffer);
assert.equal(uvModel.arrays.uv[0], .75); assert.equal(uvModel.arrays.uv[1], .25);
const skin = {width: 2, height: 2, data: new Uint8ClampedArray([10, 0, 0, 255, 20, 0, 0, 255, 30, 0, 0, 255, 40, 0, 0, 255])};   // rows from the top
const geometry = new T.BufferGeometry(); geometry.setAttribute('uv', new T.BufferAttribute(new Float32Array([.75, .25, .75, .25, .75, .25]), 2));
const pixels = new Uint8ClampedArray(4); bakedMaterial(T, skin).userData.paint(geometry, [0, 1, 2], [1 / 3, 1 / 3, 1 / 3], pixels, 0);
assert.equal(pixels[0], 40, 'u .75, v .25 is the right pixel of the bottom row');
console.log('UVs read, and the baked skin painted by the CPU renderer PASS');
