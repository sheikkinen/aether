// B-23's shot gaps closed (B-24, game-engine docs/2026-12-23-plan-aether-browser-agents.md): the cowboy (knees-up)
// two-shot, a figure's own height, and low angles that still look up at full size. The figures are mannequins.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {load} from '../dist/vendor/js-yaml.mjs';
import {readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {applyShot} from '../dist/camera/frame.js';
import {shotFromWords} from '../dist/camera/shots.js';
import {solveScene} from '../dist/constraints/solve.js';
import {characterBounds} from '../dist/characters.js';
import {jointPoint} from '../dist/constraints/points.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const any = () => true;
const PAIR = shot => `figures:
  - {name: tall, height: 1.95}
  - {name: short, height: 1.6}
constraints:
  - {on_ground: tall}
  - {on_ground: short}
  - {distance: [tall, short], metres: 0.7}
  - {face: tall, toward: short}
  - {face: short, toward: tall}
camera: {shot: "${shot}"}
`;

/** A scene read, built, solved and framed by its shot: {scene, built, camera}. */
async function framed(text) {
  const scene = readScene(load(text), any), built = await buildScene(scene);
  solveScene(scene, built);
  return {scene, built, camera: applyShot(scene, built)};
}

/** Degrees a camera entry looks up at its target. */
const lookUp = ({position, target}) => Math.asin((target[1] - position[1]) / Math.hypot(...position.map((v, i) => v - target[i]))) * 180 / Math.PI;

await test('A figure\'s height scales it about the floor, 1.4 to 2.1 m; the written height is kept and checked', async () => {
  const {scene, built} = await framed(PAIR('cowboy two-shot, on tall and short'));
  const [tall, short] = built.rigs.map(rig => characterBounds(rig));
  assert.ok(Math.abs(tall.min.y) < 0.03 && Math.abs(short.min.y) < 0.03, 'both stand on the floor');
  assert.ok(Math.abs(tall.max.y - 1.95) < 0.05, `the tall one is 1.95 m (${tall.max.y.toFixed(2)})`);
  assert.ok(Math.abs(short.max.y - 1.6) < 0.05, `the short one is 1.6 m (${short.max.y.toFixed(2)})`);
  assert.equal(scene.figures[0].height, 1.95);
  assert.throws(() => readScene(load('figures:\n  - {name: a, height: 2.5}\n'), any), /height must be 1.4 to 2.1 metres/);
});

await test('The cowboy two-shot frames both from the crowns to the knees, tighter than the full two-shot', async () => {
  assert.equal(shotFromWords('knees up two-shot on a and b').size, 'cowboy-two-shot');
  const cowboy = await framed(PAIR('cowboy two-shot, on tall and short'));
  const full = await framed(PAIR('two-shot, on tall and short'));
  const span = ({position, target}) => Math.hypot(...position.map((v, i) => v - target[i]));
  assert.ok(span(cowboy.camera) < span(full.camera) * 0.9, 'the camera stands closer than for the full two-shot');
  const camera = new T.PerspectiveCamera(cowboy.camera.fov, 1.5, 0.01, 100);
  camera.position.set(...cowboy.camera.position);
  camera.lookAt(...cowboy.camera.target);
  camera.updateMatrixWorld(true);
  const seen = joint => jointPoint(cowboy.built.rigs[0], joint).project(camera).y;
  assert.ok(seen('head') < 1 && seen('kneeL') > -1.05, 'the head and the knees are in the frame');
  assert.ok(jointPoint(cowboy.built.rigs[0], 'ankleL').project(camera).y < -1, 'the feet are below it');
});

await test('A low angle at full size still looks up: the floor no longer flattens it to eye level', async () => {
  for (const words of ['full shot, low angle, on tall', 'full shot, worms-eye, on tall', 'two-shot, low angle, on tall and short']) {
    const {camera} = await framed(PAIR(words));
    assert.ok(lookUp(camera) >= 20, `${words}: looks up ${lookUp(camera).toFixed(1)}°`);
  }
  const tele = await framed(PAIR('full shot, low angle, telephoto, on tall'));
  assert.equal(tele.camera.fov, 20, 'a lens the scene names is kept');
});
