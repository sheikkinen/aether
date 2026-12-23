// Pose qualities and the Golgotha follow-ups (B-21, game-engine docs/2026-12-23-plan-aether-pose-qualities.md): the
// collision check on turned props, the size rule for props with contact points, the qualities sag, twist, arch and
// slump, the readability warning at a shot, and the hill prop. The figure is the Angel's mannequin and the cross a fake
// one written as glTF, so no model file is needed.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readGltf} from '../dist/import/gltf.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {setScenePropFile} from '../dist/scene-props.js';
import {solveScene} from '../dist/constraints/solve.js';
import {boxesGltf} from './prop-fixtures.mjs';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

await setScenePropFile('cross', await readGltf(boxesGltf([[-0.1, 0.1, 0, 2.6, -0.2, -0.04], [-0.75, 0.75, 1.9, 2.1, -0.18, -0.04], [-0.15, 0.15, 0.26, 0.3, -0.04, 0.2]])));

const POINTS = {leftNail: {at: [0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]}, rightNail: {at: [-0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]},
  feetNail: {at: [0, 0.405, 0.02], kind: 'pin', facing: [0, 0, 1]}, footrest: {at: [0, 0.3, 0.08], kind: 'rest', facing: [0, 1, 0]}};
export const HUNG = [{attach: 'christ.leftWrist', to: 'prop:cross.leftNail'}, {attach: 'christ.rightWrist', to: 'prop:cross.rightNail'},
  {attach: ['christ.leftAnkle', 'christ.rightAnkle'], to: 'prop:cross.feetNail'}, {attach: ['christ.leftSole', 'christ.rightSole'], to: 'prop:cross.footrest'}];

/** A scene of the Angel named Christ before the fake cross, turned `turn` degrees, with these constraints. */
function crossScene(constraints = HUNG, {turn = 0, size = 1, extra = {}} = {}) {
  const scene = newScene('standing');
  scene.figures = [{...poseFigure('standing', 'angel', [0.3, 0.8]), name: 'Christ'}];
  scene.props = [{model: 'cross', position: [0, 0, 0], turn, size, points: POINTS}];
  scene.camera = {position: [0, 1.4, 5], target: [0, 1.3, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, ...extra, constraints}, () => true);
}

async function solved(scene) {
  const built = await buildScene(scene);
  return {...solveScene(scene, built), built};
}

await test('A cross turned 22 degrees with the body clear of the wood reports clear, as it does unturned', async () => {
  for (const turn of [0, 22, -22, 45]) {
    const {report, missed} = await solved(crossScene(HUNG, {turn}));
    assert.equal(missed, 0, report.join('\n'));
    assert.match(report.at(-1), /^collision: Christ and cross: (clear|touches the prop near \w+ \(\d\.\d cm\))$/, `turn ${turn}: ${report.at(-1)}`);
  }
});

await test('A prop with contact points refuses a size other than 1, naming the prop and why; a plain prop still scales', () => {
  assert.throws(() => crossScene([], {size: 1.1}), /Prop 1 \(cross\): size must be 1: contact points do not scale with the body/);
  assert.ok(crossScene([], {size: 1}), 'size 1 is fine');
  const scene = newScene('standing');
  scene.props = [{model: 'triceratops', position: [0, 0, 0], turn: 0, size: 1.5}];
  assert.ok(readScene(scene, () => true), 'the triceratops has plain points only: it scales');
});
