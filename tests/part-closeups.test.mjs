// A close-up on a body part (B-25): a shot ending `on <name>.<part>` (or two parts) frames that part at close-up or
// extreme close-up, in camera:, a beat or closeups:; and render.mjs --solve-only writes the solved scene, keypoints and
// report with no pictures. The figures are mannequins, which need no model file.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readdir, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
import {load} from '../dist/vendor/js-yaml.mjs';
import {readScene} from '../dist/scene.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {figurePoint} from '../dist/constraints/points.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const any = () => true;

const HELD = `figures:
  - {name: A, position: [0, 0.99, 0]}
  - {name: B, position: [1.1, 0.99, 0]}
constraints:
  - {hold_hands: [a.leftHand, b.rightHand]}
camera: {shot: "close-up, on a.leftHand and b.rightHand"}
closeups:
  - {name: hand, shot: "extreme-close-up, on a.leftHand"}
beats:
  - {name: hands, shot: "close-up, on b.rightHand"}
`;

/** Where a world point falls in a camera's picture, -1..1 each way. */
function seen(camera, [w, h], point) {
  const lens = sceneCamera(camera, w, h);
  lens.updateMatrixWorld(true);
  return point.clone().project(lens);
}

await test('A part close-up centres the part (or the two held hands) in the picture, and closeups: takes the same shot', async () => {
  const state = readScene(load(HELD), any), built = await buildScene(state);
  stageScene(state, built);
  const hands = [figurePoint(built.rigs[0], 'leftHand'), figurePoint(built.rigs[1], 'rightHand')], middle = hands[0].clone().lerp(hands[1], 0.5);
  const centre = seen(state.camera, state.resolution, middle);
  assert.ok(Math.abs(centre.x) < 0.35 && Math.abs(centre.y) < 0.35, `the held hands near the middle: ${centre.x.toFixed(2)}, ${centre.y.toFixed(2)}`);   // B-27: their fingers are framed too
  assert.ok(new T.Vector3(...state.camera.position).distanceTo(middle) < 1.2, 'close enough for a hand to fill it');
  const own = seen(state.closeups[0].camera, state.resolution, hands[0]);
  assert.ok(Math.abs(own.x) < 0.6 && Math.abs(own.y) < 0.6, 'the close-up written as a shot is aimed at its hand');   // B-27: hand and fingertips centred together
  assert.equal(state.closeups[0].shot.size, 'extreme-close-up');
});

await test('A part is framed only at close-up or extreme close-up, and must be a point of its figure', () => {
  const scene = shot => ({figures: [{name: 'A'}, {name: 'B', position: [1, 0.99, 0]}], camera: {shot}});
  assert.throws(() => readScene(scene('medium, on a.leftHand'), any), /is framed at close-up or extreme-close-up, not medium/);
  assert.throws(() => readScene(scene('close-up, on a.tail'), any), /a has no point tail/);
  assert.throws(() => readScene(scene('close-up, on a.leftHand and b.rightHand and a.head'), any), /frame one part or two|close-up needs one subject/);
  assert.ok(readScene(scene('close-up, on a.head'), any).camera.shot.subject === 'a.head');
});

await test('--solve-only writes the solved scene, keypoints and report, no pictures, in under a minute', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'aether-b25-'));
  await writeFile(path.join(folder, 'scene.yaml'), HELD.replace(/beats:[\s\S]*$/, ''));
  const started = Date.now(), run = spawnSync(process.execPath, [path.join(ROOT, 'render.mjs'), path.join(folder, 'scene.yaml'), path.join(folder, 'out'), '--solve-only'], {encoding: 'utf8'});
  const took = Date.now() - started;
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual((await readdir(path.join(folder, 'out'))).sort(), ['keypoints.json', 'posed.yaml', 'report.txt', 'scene.yaml']);
  assert.match(await readFile(path.join(folder, 'out', 'report.txt'), 'utf8'), /^1\. hold_hands: .*: met/);
  assert.ok(load(await readFile(path.join(folder, 'out', 'scene.yaml'), 'utf8')).figures[0].joints.shoulderL, 'the solved joints are written');
  assert.ok(took < 60000, `took ${took} ms`);   // 978 round 3: the mannequins' held hands (3.4 cm into each other) and forearms (2.5 cm in the hips) are solved out, about 30 s; a scene the judge finds clear takes under 2 s
});
