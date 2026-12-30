// The outside-code handle (B-34 phase 2): dist/api.js gives the same report and pixels as the steps render.mjs runs,
// calls its hooks in order (built, solved, drawn), lets a drawn hook replace a picture, and refuses a wrong call with
// the reason. The figures are the Angel's mannequins (no model file), so the handle needs no loaders.
import assert from 'node:assert/strict';
import {createAether} from '../dist/api.js';
import {readScene} from '../dist/scene.js';
import {renderSize} from '../dist/resolutions.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {colourPass, depthPass, inkPass, maskPass, posePass, softwareView} from '../dist/passes.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {load} from '../dist/vendor/js-yaml.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

const SCENE = `figures:
  - {character: mannequin, name: A}
  - {character: mannequin, name: B}
constraints:
  - {face: a, toward: b}
camera: {shot: "two-shot, on a and b"}
resolution: [128, 128]
closeups:
  - {name: face, shot: "close-up, front, on a"}
`;

/** The pictures and report by the steps render.mjs runs, without the handle. */
async function byHand(text) {
  const state = readScene(load(text), renderSize), built = await buildScene(state), {bounds, lines} = stageScene(state, built);
  const [w, h] = state.resolution, camera = sceneCamera(state.camera, w, h), view = softwareView(w, h);
  const rgb = colourPass(view, built.scene, camera), depth = depthPass(view, built.scene, camera, bounds);
  return {lines, pictures: {rgb, depth, ink: inkPass(rgb, depth, w, h), mask: maskPass(depth, w, h), pose: posePass(built.rigs, camera, w, h)}};
}

await test('The handle gives the same report and the same pixels as render.mjs\'s steps', async () => {
  const aether = createAether(), expected = await byHand(SCENE);
  await aether.read(SCENE);
  assert.deepEqual((await aether.solve()).report, expected.lines);
  const {width, height, pictures, keypoints} = await aether.render({passes: ['rgb', 'depth', 'ink', 'mask', 'pose']});
  assert.deepEqual([width, height], [128, 128]);
  for (const pass of Object.keys(expected.pictures)) assert.deepEqual(pictures[pass], expected.pictures[pass], pass);
  assert.equal(keypoints.length, 2);
  assert.deepEqual(aether.report(), expected.lines);
});

await test('Hooks run in order, a drawn hook may replace a picture, and on() gives a way to remove one', async () => {
  const aether = createAether(), seen = [];
  aether.on('built', ({rigs, scene3d}) => seen.push(`built ${rigs.length} ${scene3d.isScene}`));
  aether.on('solved', ({missed}) => seen.push(`solved ${missed}`));
  aether.on('drawn', ({pass, pixels}) => { seen.push(`drawn ${pass}`); return pass === 'rgb' ? pixels.map((value, i) => (i % 4 === 0 ? 255 : value)) : undefined; });
  const off = aether.on('drawn', () => seen.push('removed hook ran'));
  off();
  await aether.read(SCENE);
  const {pictures} = await aether.render({passes: ['rgb', 'depth']});   // solves first
  assert.deepEqual(seen, ['built 2 true', 'solved 0', 'drawn rgb', 'drawn depth']);
  assert.ok(pictures.rgb.every((value, i) => i % 4 !== 0 || value === 255), 'the hook\'s picture replaced the colour picture');
  const wrong = createAether();
  wrong.on('drawn', () => new Uint8ClampedArray(4));
  await wrong.read(SCENE);
  await assert.rejects(wrong.render({passes: ['rgb']}), /a drawn hook must return RGBA pixels of 128 by 128/);
});

await test('The scene comes back as saved, solved once solved; a close-up renders through its own camera', async () => {
  const aether = createAether(), read = await aether.read(SCENE);
  assert.equal(read.figures[1].joints, undefined);
  await aether.solve();
  assert.ok(aether.scene.figures[0].joints?.root, 'A was turned to face B');
  assert.match(aether.sceneText(), /toward: b/);
  const whole = await aether.render({passes: ['rgb']}), close = await aether.render({passes: ['rgb'], closeup: 'face'});
  assert.notDeepEqual(close.pictures.rgb, whole.pictures.rgb);
});

await test('A wrong call is refused with the reason', async () => {
  const aether = createAether();
  await assert.rejects(aether.solve(), /read a scene first/);
  assert.throws(() => aether.on('painted', () => {}), /unknown stage painted; the stages are built, solved, drawn/);
  assert.throws(() => aether.on('built', 'not a function'), /needs a function/);
  await assert.rejects(aether.read('figures:\n  - {character: mannequin}\nconstraints:\n  - {face: a}\n'), /face needs toward/);
  await aether.read(SCENE);
  await assert.rejects(aether.render({passes: ['normals']}), /unknown pass normals; the passes are rgb, depth, ink, mask, pose/);
  await assert.rejects(aether.render({closeup: 'hands'}), /No close-up named hands: the scene's are face/);
});

await test('A read that fails keeps the scene before it: its data, keypoints and pixels; a later read works', async () => {
  const {aetherNode} = await import('../node/api-node.mjs');
  const aether = await aetherNode({folder: 'tests'});
  await aether.read(SCENE);
  const before = await aether.render({passes: ['rgb']}), sceneBefore = aether.sceneText();
  const lost = `figures:\n  - {character: "local:no-such-figure-b34.glb", name: C}\ncamera: {shot: "close-up, front, on c"}\nresolution: [96, 64]\n`;
  await assert.rejects(aether.read(lost), /no-such-figure-b34\.glb is in none of/);
  assert.equal(aether.scene.figures.length, 2, 'the old scene\'s figures');
  assert.equal(aether.sceneText(), sceneBefore);
  const after = await aether.render({passes: ['rgb']});
  assert.deepEqual([after.width, after.height], [128, 128]);
  assert.equal(after.keypoints.length, 2);
  assert.deepEqual(after.pictures.rgb, before.pictures.rgb, 'the old scene renders pixel for pixel');
  const one = `figures:\n  - {character: mannequin, name: D}\ncamera: {shot: "close-up, front, on d"}\nresolution: [96, 64]\n`;
  await aether.read(one);
  const next = await aether.render({passes: ['rgb']});
  assert.deepEqual([next.width, next.height], [96, 64]);
  assert.equal(next.keypoints.length, 1);
});

await test('A solve that fails leaves nothing half-staged: the next render solves again', async () => {
  const aether = createAether(), seen = [];
  await aether.read(SCENE);
  await aether.solve();
  const off = aether.on('built', () => { throw Error('a built hook failed'); });
  await assert.rejects(aether.solve(), /a built hook failed/);
  off();
  assert.deepEqual(aether.report(), [], 'no report from the solve before');
  aether.on('solved', () => seen.push('solved'));
  const {keypoints} = await aether.render({passes: ['rgb']});
  assert.deepEqual(seen, ['solved']);
  assert.equal(keypoints.length, 2);
});
