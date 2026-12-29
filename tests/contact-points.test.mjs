// Contact points, attach and settle (B-20, game-engine docs/2026-12-23-plan-aether-prop-contact-points.md): a prop's
// points with a kind and a facing, a scene's own points over them, the `attach` constraint, the body fit and the settle
// that stands in for gravity, and the collision report. The figure is the Angel's mannequin and the cross a fake one
// written here as glTF (an upright, a crossbeam and a footrest), so no model file is needed.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {readGltf} from '../dist/import/gltf.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {contactPoint, propPoints, SCENE_PROPS, setScenePropFile} from '../dist/scene-props.js';
import {reportScene, solveScene} from '../dist/constraints/solve.js';
import {figurePoint, jointPoint} from '../dist/constraints/points.js';
import {boxesGltf} from './prop-fixtures.mjs';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

// a cross sized for the Angel: its box centred on x and z, standing on the floor
await setScenePropFile('cross', await readGltf(boxesGltf([[-0.1, 0.1, 0, 2.6, -0.2, -0.04], [-0.75, 0.75, 1.9, 2.1, -0.18, -0.04], [-0.15, 0.15, 0.26, 0.3, -0.04, 0.2]])));

/** The Angel's points on the fake cross: wrists before the crossbeam, ankles before the upright, soles on the footrest. */
const POINTS = {leftNail: {at: [0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]}, rightNail: {at: [-0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]},
  feetNail: {at: [0, 0.405, 0.02], kind: 'pin', facing: [0, 0, 1]}, footrest: {at: [0, 0.3, 0.08], kind: 'rest', facing: [0, 1, 0]}};
const HUNG = [{attach: 'christ.leftWrist', to: 'prop:cross.leftNail'}, {attach: 'christ.rightWrist', to: 'prop:cross.rightNail'},
  {attach: ['christ.leftAnkle', 'christ.rightAnkle'], to: 'prop:cross.feetNail'}, {attach: ['christ.leftSole', 'christ.rightSole'], to: 'prop:cross.footrest'}];

/** A scene of the Angel named Christ before the fake cross, with these constraints and figure fields. */
function crossScene(constraints = HUNG, figure = {}, points = POINTS) {
  const scene = newScene('standing');
  scene.figures = [{...poseFigure('standing', 'angel', [0.3, 0.8]), name: 'Christ', ...figure}];
  scene.props = [{model: 'cross', position: [0, 0, 0], turn: 0, size: 1, points}];
  scene.camera = {position: [0, 1.4, 5], target: [0, 1.3, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, constraints}, () => true);
}

async function solved(scene) {
  const built = await buildScene(scene);
  return {...solveScene(scene, built), built};
}

/** How straight an arm is: shoulder to wrist over the upper arm and forearm's lengths. */
function straightness(rig, side) {
  const [s, e, w] = ['shoulder', 'elbow', 'wrist'].map(joint => jointPoint(rig, joint + side));
  return s.distanceTo(w) / (s.distanceTo(e) + e.distanceTo(w));
}

await test('A prop point is a plain place or a contact point; a scene adds and moves points; bad ones are refused', () => {
  const plain = SCENE_PROPS.triceratops.points.skull, nail = SCENE_PROPS.cross.points.leftNail;
  assert.deepEqual(contactPoint(plain), {at: plain, kind: null, facing: null}, 'B-18 points still work as plain targets');
  assert.equal(nail.kind, 'pin');
  const scene = crossScene([], {}, {leftNail: [0.5, 1.9, 0], ledge: {at: [0, 1, 0.1], kind: 'rest', facing: [0, 1, 0]}});
  const points = propPoints(scene.props[0]);
  assert.deepEqual(points.leftNail, [0.5, 1.9, 0], 'moved for this scene');
  assert.equal(points.ledge.kind, 'rest');
  assert.equal(points.footrest.kind, 'rest', 'the model\'s other points stay');
  const again = readScene(load(dump(scene)), () => true);
  assert.deepEqual(again.props[0].points, scene.props[0].points, 'kept through Export and Import');
  const refused = (points, pattern) => assert.throws(() => crossScene([], {}, points), pattern);
  refused({nail: {at: [0, 1, 0], kind: 'glue', facing: [0, 0, 1]}}, /kind must be pin, rest, grip/);
  refused({nail: {at: [0, 1, 0], kind: 'pin', facing: [0, 0, 0]}}, /facing must be a direction/);
  refused({nail: {at: [0, 1], kind: 'pin', facing: [0, 0, 1]}}, /needs at/);
  assert.throws(() => crossScene([], {settle: 'yes'}), /settle must be true or false/);
});

await test('attach takes wrists, ankles, soles, hands and feet of one figure and names what is wrong', () => {
  const refused = (constraint, pattern) => assert.throws(() => crossScene([constraint]), pattern);
  refused({attach: 'christ.head', to: 'prop:cross.leftNail'}, /attach fixes a figure's wrist/);
  refused({attach: 'christ.leftWrist'}, /attach needs to/);
  refused({attach: 'christ.leftWrist', to: 'prop:cross.nowhere'}, /cross has no point nowhere/);
  refused({attach: ['christ.leftWrist', 'christ.rightWrist', 'christ.leftAnkle', 'christ.rightAnkle', 'christ.leftSole'], to: 'prop:cross.top'}, /up to 4/);
  assert.ok(crossScene([{attach: 'christ.rightHand', to: [0, 1, 0.5]}]), 'a hand to a world point is a pin');
});

await test('Four pins on a hanging body are met within 2 cm, the arms 90-97 % straight, the root below the wrist pins', async () => {
  const scene = crossScene();
  const {report, missed, built} = await solved(scene), rig = built.rigs[0];
  assert.equal(missed, 0, report.join('\n'));
  for (const side of ['L', 'R']) {
    const straight = straightness(rig, side);
    assert.ok(straight >= 0.9 && straight <= 0.975, `arm ${side} ${straight.toFixed(3)}`);
  }
  assert.ok(jointPoint(rig, 'root').y < 2.0, 'the body hangs below its wrists');
  assert.ok(figurePoint(rig, 'leftWrist').y > jointPoint(rig, 'shoulderL').y, 'arms in a Y above the shoulders');
  assert.ok(scene.figures[0].joints.kneeL[0] > 0, 'the knees bend');
  assert.ok(Math.abs(scene.figures[0].joints.root[1]) < 1e-6, 'turned to face out from the cross');
  assert.match(report.find(line => line.startsWith('collision:')), /^collision: Christ and cross: (clear|touches the prop near \w+ \(\d\.\d cm\))$/);   // 978-R1-05: the crossed feet's own skin line may follow
});

await test('Settle drops the body as far as its pins allow; settle: false keeps a higher root', async () => {
  const settled = crossScene(), held = crossScene(HUNG, {settle: false});
  held.figures[0].position[1] = 1.2;
  const low = (await solved(settled)).built.rigs[0], high = (await solved(held)).built.rigs[0];
  assert.ok(jointPoint(high, 'root').y > jointPoint(low, 'root').y + 0.02, `${jointPoint(high, 'root').y} vs ${jointPoint(low, 'root').y}`);
  assert.ok(straightness(high, 'L') < straightness(low, 'L'), 'the arms hang straighter when the body settles');
});

await test('Pinned palms face out from the wood; resting soles lie flat on the footrest; listed parts sit side by side', async () => {
  const {built} = await solved(crossScene()), rig = built.rigs[0], turn = joint => rig.joints[joint].getWorldQuaternion(new T.Quaternion());
  assert.ok(V(0, 0, 1).applyQuaternion(turn('wristL')).z > 0.8, 'the left palm faces out');
  for (const side of ['L', 'R']) assert.ok(V(0, 1, 0).applyQuaternion(turn('ankle' + side)).y > 0.99, `the ${side} sole lies flat`);
  const [left, right] = ['leftAnkle', 'rightAnkle'].map(point => figurePoint(rig, point));
  assert.ok(Math.abs(left.x - right.x - 0.1) < 0.02 && left.x > right.x, 'feet together, the left on its own left');
});

await test('A body pushed into the wood is reported, not solved; a solved file re-measures the same with no solve', async () => {
  const scene = crossScene();
  await solved(scene);
  const replay = readScene(load(dump(scene)), () => true);
  assert.deepEqual(reportScene(replay, await buildScene(replay)).report, scene.constraint_report.filter(line => !line.startsWith('skin:')));   // re-measuring does not judge the skin (978-R1-05: the crossed feet's own line)
  replay.figures[0].position[2] -= 0.25;
  const pushed = reportScene(replay, await buildScene(replay)).report;
  assert.match(pushed.at(-1), /collision: Christ and cross: the body is [\d.]+ cm inside the prop near \w+/);
  assert.ok(pushed.slice(0, -1).some(line => line.includes('MISSED')), 'the pins are missed too');
});
