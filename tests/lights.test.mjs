// The scene's lights (B-34 phase 1): read and refused with a reason, kept when the scene is saved, reported on one
// line, and used by the CPU renderer. Left out, or written with every value at its default, the picture is the same
// pixels as before. The figure is the Angel's mannequin (no model file).
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readScene} from '../dist/scene.js';
import {sceneForFile} from '../dist/scene-defaults.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {colourPass, softwareView} from '../dist/passes.js';
import {lightsLines, readLights, shading} from '../dist/lights.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const SIZE = 64;

/** One mannequin, framed from the front, read as a scene with these lights (none: no lights key). */
const sceneWith = lights => readScene({figures: [{character: 'mannequin', name: 'A'}], camera: {shot: 'medium, front, on a'},
  ...(lights === undefined ? {} : {lights})}, () => true);

/** The colour picture of a scene at SIZE by SIZE. */
async function picture(scene) {
  const built = await buildScene(scene);
  stageScene(scene, built);
  return colourPass(softwareView(SIZE, SIZE), built.scene, sceneCamera(scene.camera, SIZE, SIZE));
}

/** The mean of one channel over the pixels that are not the background. */
function meanOf(pixels, channel) {
  let sum = 0, count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] === 0x16 && pixels[i + 1] === 0x1e && pixels[i + 2] === 0x29) continue;
    sum += pixels[i + channel];
    count++;
  }
  return sum / count;
}

await test('Lights are refused with a reason: an unknown light, word, colour, key or strength', () => {
  assert.throws(() => readLights({rim: {}}), /unknown light rim; the lights are key, fill, ambient/);
  assert.throws(() => readLights({key: {from: 'upward'}}), /unknown word upward/);
  assert.throws(() => readLights({key: {from: 'left-right'}}), /cancel out/);
  assert.throws(() => readLights({key: {from: [0, 0, 0]}}), /not all 0/);
  assert.throws(() => readLights({key: {colour: 'teal'}}), /'#rrggbb' or one of/);
  assert.throws(() => readLights({key: {strength: 9}}), /strength: 0 to 4/);
  assert.throws(() => readLights({ambient: {from: 'left'}}), /unknown key from; it takes strength, colour/);
  assert.deepEqual(readLights({key: {from: 'right-above', colour: 'warm'}, ambient: {strength: 0.5}}),
    {key: {from: 'right-above', colour: 'warm'}, ambient: {strength: 0.5}});
});

await test('No lights shade with exactly the numbers used before B-34', () => {
  const shade = shading(null);
  assert.deepEqual(shade.key.toArray(), new T.Vector3(.5, .8, .65).normalize().toArray());   // as software.js had it
  assert.deepEqual(shade.fill.toArray(), new T.Vector3(-.6, .25, -.6).normalize().toArray());
  assert.deepEqual([shade.ambient, shade.keyWeight, shade.fillWeight], [[.51, .51, .51], [.46, .46, .46], [.23, .23, .23]]);
});

await test('A scene keeps its lights when saved, and reports them on one lights: line', async () => {
  const lights = {key: {from: 'left-above', strength: 1.5, colour: 'fire'}};
  assert.deepEqual(sceneForFile(sceneWith(lights)).lights, lights);
  assert.equal(sceneForFile(sceneWith()).lights, undefined);
  assert.deepEqual(lightsLines(lights), ['lights: key from left-above, strength 1.5, fire (the rest as before)']);
  assert.deepEqual(lightsLines(null), []);
  const scene = sceneWith(lights);
  stageScene(scene, await buildScene(scene));
  assert.ok(scene.constraint_report?.includes(lightsLines(lights)[0]), String(scene.constraint_report));
});

await test('Left out or at its defaults, the picture is the same pixels; a light that is written changes it', async () => {
  const plain = await picture(sceneWith());
  assert.deepEqual(await picture(sceneWith({key: {strength: 1, colour: 'white'}, fill: {strength: 1}, ambient: {strength: 1}})), plain);
  const warm = await picture(sceneWith({key: {colour: 'fire', strength: 2}}));
  assert.notDeepEqual(warm, plain);
  assert.ok(meanOf(warm, 0) - meanOf(warm, 2) > meanOf(plain, 0) - meanOf(plain, 2) + 10, 'a fire key light warms the figure');
  const dim = await picture(sceneWith({ambient: {strength: 0.2}, key: {strength: 0.2}, fill: {strength: 0.2}}));
  assert.ok(meanOf(dim, 1) < meanOf(plain, 1) - 40, 'weaker lights darken the figure');
});
