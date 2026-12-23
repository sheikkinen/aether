// hold_hands (B-25): two hands meeting, palms facing, the grip on both, elbows down; or a hand round a wrist. The
// figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {resolvedConstraints, solveScene, solveWorld} from '../dist/constraints/solve.js';
import {measure} from '../dist/constraints/measure.js';
import {sceneOf} from './hand-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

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
    assert.match(report.at(-1), /^1\. hold_hands: \[a\.leftHand, b\.rightHand\], grip: \w+: met \(\d\.\d cm, palm \d+°\)$/, report.at(-1));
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
  assert.match(report.at(-1), /^4\. hold_hands: \[a\.rightHand, b\.leftHand\], grip: interlaced: met /, report.at(-1));
});
