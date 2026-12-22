// A figure's motion and moment (brief 948, addendum 10). The motion files are written here from Aether's own poses
// (skeleton-fixtures.mjs), so no download is needed.
import assert from 'node:assert/strict';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {bvhSkeleton, parseBvh} from '../dist/import/bvh.js';
import {importPose} from '../dist/import/retarget.js';
import {motionClip, motionKey, poseFigureAt, readMotion} from '../dist/import/motion.js';
import {newScene, readScene} from '../dist/scene.js';
import {foreignSkeleton, packGltf, writeBvh, writeGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();

// a BVH of two frames half a second apart: standing, then kneeling
const [stand, kneel] = ['standing', 'kneeling'].map(pose => writeBvh(foreignSkeleton(pose)).split('\n'));
const at = lines => lines.indexOf('MOTION');
const text = [...stand.slice(0, at(stand)), 'MOTION', 'Frames: 2', 'Frame Time: 0.5', stand[at(stand) + 3], kneel[at(kneel) + 3]].join('\n');
const bytes = new TextEncoder().encode(text);
const motion = await readMotion('C:/moves/Stand-Kneel.bvh', bytes);
assert.deepEqual(motion.clips, [{name: 'Stand-Kneel', duration: 0.5}]);
assert.equal(motionKey('C:\\moves\\Stand-Kneel.BVH'), 'stand-kneel.bvh');
assert.equal(motionClip(motion, 'no such move').name, 'Stand-Kneel');

// the moment picks the nearest frame, read exactly as the pose importer reads it; wings keep their own turn
const figure = newScene('standing', 'angel').figures[0];
figure.joints.wingL = [10, 20, 30];
const frame = index => importPose(bvhSkeleton(parseBvh(text), index), {character: 'angel'});
for (const [time, index] of [[0, 0], [0.24, 0], [0.26, 1], [0.5, 1], [9, 1]]) {
  figure.motion = {file: 'Stand-Kneel.bvh', time};
  poseFigureAt(figure, motion);
  const expected = frame(index);
  assert.deepEqual(figure.joints.kneeL, expected.joints.kneeL, `knee at ${time} s`);
  assert.equal(figure.position[1], expected.rootY, `height at ${time} s`);
  assert.deepEqual(figure.joints.wingL, [10, 20, 30]);
}
assert.ok(Math.abs(frame(1).joints.kneeL[0] - frame(0).joints.kneeL[0]) > 45, 'kneeling bends the knee');
console.log('A figure takes the pose of its motion at the moment, wings kept PASS');

// a glTF's animations are its moves; Blender's doubled "Armature|Move" copy is left out
const gltf = writeGltf(foreignSkeleton('kneeling'));
gltf.json.animations[0].name = 'Kneel';
gltf.json.animations.push({...structuredClone(gltf.json.animations[0]), name: 'Armature|Kneel'});
const moves = await readMotion('kneel.glb', packGltf(gltf, true));
assert.deepEqual(moves.clips.map(clip => clip.name), ['Kneel']);
figure.motion = {file: 'kneel.glb', clip: 'Kneel', time: 0};
poseFigureAt(figure, moves);
assert.ok(Math.abs(figure.joints.kneeL[0] - frame(1).joints.kneeL[0]) < 3, 'the glTF kneel matches the BVH kneel');
console.log('A glTF motion lists its moves and poses by them PASS');

// scene files carry a figure's motion; a file the importer cannot read is refused
const scene = newScene('standing', 'conan');
scene.figures[0].motion = {file: 'walk.bvh', time: 1.25};
assert.deepEqual(readScene(structuredClone(scene), () => true).figures[0].motion, {file: 'walk.bvh', time: 1.25});
scene.figures[0].motion = {file: 'walk.glb', clip: 'Walk', time: 0};
assert.deepEqual(readScene(structuredClone(scene), () => true).figures[0].motion, {file: 'walk.glb', clip: 'Walk', time: 0});
scene.figures[0].motion = {file: 'walk.mp4', time: 0};
assert.throws(() => readScene(structuredClone(scene), () => true), /motion.file/);
scene.figures[0].motion = {file: 'walk.bvh', time: -1};
assert.throws(() => readScene(structuredClone(scene), () => true), /motion.time/);
delete scene.figures[0].motion;
assert.equal(readScene(structuredClone(scene), () => true).figures[0].motion, undefined);
console.log('Scene files carry a figure motion, checked PASS');

// the library: moves named in words, a root-motion copy of an in-place move left out, and a zip's GLB found
const {moveLabel, MOTION_LIBRARY} = await import('../dist/motion-library.js');
const {unzipOne} = await import('../tools/fetch-motions.mjs');
const {deflateRawSync} = await import('node:zlib');
assert.equal(moveLabel('Sword_Regular_A'), 'Sword regular A');
assert.equal(moveLabel('Walk_Loop'), 'Walk');
assert.equal(moveLabel('Shield_Dash_RM'), 'Shield dash (moving)');
assert.deepEqual(MOTION_LIBRARY.map(entry => entry.path), ['motions/quaternius-ual1.glb', 'motions/quaternius-ual2.glb']);
const rolls = writeGltf(foreignSkeleton('kneeling'));
rolls.json.animations[0].name = 'Roll';
rolls.json.animations.push({...structuredClone(rolls.json.animations[0]), name: 'Roll_RM'}, {...structuredClone(rolls.json.animations[0]), name: 'Dash_RM'});
assert.deepEqual((await readMotion('rolls.glb', packGltf(rolls, true))).clips.map(clip => clip.name), ['Roll', 'Dash_RM']);

/** A zip of the given {name: bytes} entries, the first stored and the rest deflated. */
function zipOf(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  Object.entries(entries).forEach(([name, bytes], k) => {
    const method = k === 0 ? 0 : 8, packed = method ? deflateRawSync(bytes) : bytes, nameBytes = new TextEncoder().encode(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(bytes.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(method, 10);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(bytes.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed); centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  });
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}
const zip = zipOf({'Pack/License.txt': new TextEncoder().encode('CC0'), 'Pack/Godot/Moves.glb': new TextEncoder().encode('glTF and more')});
assert.equal(new TextDecoder().decode(unzipOne(zip, 'Godot/Moves.glb')), 'glTF and more');
assert.equal(new TextDecoder().decode(unzipOne(zip, 'License.txt')), 'CC0');
assert.throws(() => unzipOne(zip, 'missing.glb'), /no file ending/);
console.log('The move library: words, in-place moves, files from its zips PASS');
