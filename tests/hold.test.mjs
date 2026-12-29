// hold_hands (B-25): two hands meeting, palms facing, the grip on both, elbows down; or a hand round a wrist. The
// figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {resolvedConstraints, solveScene, solveWorld} from '../dist/constraints/solve.js';
import {measure} from '../dist/constraints/measure.js';
import {sceneOf} from './hand-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';
import * as T from '../dist/vendor/three.module.js';
import {readScene} from '../dist/scene.js';
import {setHandModel} from '../dist/hand-prop.js';
import {handPoints} from '../dist/hand-points.js';
import {figurePoint, palmAxes} from '../dist/constraints/points.js';
import {palmNormal} from '../dist/constraints/hands.js';
import {smallHand} from './hand-model-fixture.mjs';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** Solve a scene: its report, figures and the measures of its constraints as solved. */
async function solved(scene) {
  const built = await buildScene(scene), {report} = solveScene(scene, built), world = solveWorld(scene, built);
  return {report, figures: scene.figures, measures: resolvedConstraints(scene).map(c => measure(world, c))};
}

await test('Two figures side by side hold hands: within 2 cm, palms within 20° of facing, both hands take the grip', async () => {
  for (const grip of ['clasp', 'interlaced']) {
    const {report, figures, measures} = await solved(sceneOf(['A', 'B'], [{hold_hands: ['a.leftHand', 'b.rightHand'], grip}]));
    assert.match(report.findLast(line => /^\d+\. /.test(line)), /^1\. hold_hands: \[a\.leftHand, b\.rightHand\], grip: \w+: met \(\d\.\d cm, palm \d+°\)$/, report.findLast(line => /^\d+\. /.test(line)));
    assert.ok(measures[0].miss <= 2 && measures[0].palm <= 20);
    assert.deepEqual([figures[0].hands, figures[1].hands], [{left: grip === 'clasp' ? 'grasp' : grip}, {right: grip === 'clasp' ? 'grasp' : grip}]);
  }
});

await test('A grip the figure names itself is kept; grip: wrist closes one hand round the other\'s wrist and leaves that hand', async () => {
  const scene = sceneOf(['A', 'B'], [{hold_hands: ['a.leftHand', 'b.rightHand'], grip: 'wrist'}]);
  scene.figures[1].hands = 'open';
  const before = structuredClone(scene.figures[1].joints), {report, figures} = await solved(scene);
  assert.match(report[0], /met/, report[0]);
  assert.deepEqual(figures[0].hands, {left: 'grasp'});
  assert.equal(figures[1].hands, 'open');
  assert.deepEqual(figures[1].joints, before, 'the held arm does not move');
});

await test('hold_hands is checked: two hands, different ones, a known grip', () => {
  const refused = (constraint, pattern) => assert.throws(() => sceneOf(['A', 'B'], [constraint]), pattern);
  refused({hold_hands: ['a.leftHand', 'b.head']}, /hold_hands joins two hands/);
  refused({hold_hands: ['a.leftHand', 'a.leftWrist']}, /two different hands/);
  refused({hold_hands: ['a.leftHand', 'b.rightHand'], grip: 'hug'}, /grip is one of clasp, interlaced, wrist/);
  refused({hold_hands: ['a.leftHand', 'b.rightHand'], elbow: 'sideways'}, /elbow is one of/);
  assert.ok(sceneOf(['A', 'B'], [{hold_hands: ['a.leftHand', 'a.rightHand']}]), 'a figure may clasp its own hands');
});

await test('Face to face 1 m apart with no elbow word, the hold tries other elbow words when down leaves it short', async () => {
  const scene = sceneOf(['A', 'B'], [{face: 'a', toward: 'b'}, {face: 'b', toward: 'a'}, {distance: ['a', 'b'], metres: 1},
    {hold_hands: ['a.rightHand', 'b.leftHand'], grip: 'interlaced'}]);
  const {report} = await solved(scene);
  assert.match(report.findLast(line => /^\d+\. /.test(line)), /^4\. hold_hands: \[a\.rightHand, b\.leftHand\], grip: interlaced: met /, report.findLast(line => /^\d+\. /.test(line)));
});

await test('A hold on hands with finger bones sets them apart from the hand bone\'s middle in its old frame, not the measured palm (B-27)', async () => {
  // Cause pinned: holding by the measured palm, in the measured frame, laid one hand's curled fingers through the other
  // (the B-25 elopement close-up). The hold keeps the point and the frame a hand had before B-27 (points.js GRIP_POINTS).
  setHandModel(smallHand().model);
  const props = [{prop: 'hand', joint: 'wristR'}, {prop: 'hand', joint: 'wristL'}], scene = sceneOf(['A', 'B'], []);
  scene.figures.forEach(figure => { figure.props = props; });
  const held = readScene({...scene, constraints: [{hold_hands: ['a.leftHand', 'b.rightHand'], grip: 'interlaced'}]}, () => true);
  const built = await buildScene(held), {report} = solveScene(held, built), world = solveWorld(held, built), [a, b] = built.rigs;
  assert.match(report[0], /grip: interlaced: met /, report[0]);
  assert.ok(handPoints(a, 'L') && handPoints(b, 'R'), 'both hands have finger bones');
  const gripA = figurePoint(a, 'leftGrip'), gripB = figurePoint(b, 'rightGrip');
  assert.ok(gripA.distanceTo(figurePoint(a, 'leftHand')) > 0.01, 'the grip point is not the measured palm');
  assert.ok(gripA.distanceTo(gripB) <= 0.035 + 0.02, `the hand bones' middles meet: ${gripA.distanceTo(gripB)}`);
  const old = palmNormal(a, 'L', 'leftGrip'), unmeasured = palmAxes(a, 'L', 'leftGrip').palm;
  assert.ok(unmeasured.distanceTo(new T.Vector3(0, 0, 1)) < 1e-6, 'the grip frame is the unmeasured one: palm forward on a body of shapes');
  assert.ok(old.angleTo(palmNormal(a, 'L')) > 0.05, 'and differs from the measured palm');
  assert.ok(measure(world, resolvedConstraints(held)[0]).palm <= 20);
  setHandModel(null);
});
