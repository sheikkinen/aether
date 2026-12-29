// The ball body's fit over many poses (B-37): balls bound like the skin, radii read over the library's poses, and the
// parts that always touch found by sampling, none listed. The figure is the Angel's mannequin's left arm and right hand,
// which need no model.
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';
import {placeFigure} from '../dist/scene.js';
import {fitBalls, placeBalls} from '../dist/constraints/balls.js';
import {touchingParts} from '../dist/constraints/sampled-fit.js';

await loadPosesFromDisk();
const ARM = new Set(['upperArmL', 'forearmL', 'handL', 'handR']);   // one arm, and the other hand to stay apart from
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const scene = sceneOf(['A']), built = await buildScene(scene), rig = built.rigs[0], figure = scene.figures[0];
const refresh = () => placeFigure(rig, figure, false);
figure.joints = {};
refresh();
const still = fitBalls(rig, ARM), posed = fitBalls(rig, ARM, {figure, refresh});

await test('Read over the poses, no ball is larger than in the rest pose, and the pose is put back', () => {
  const largest = new Map();
  for (const ball of still) largest.set(ball.segment, Math.max(largest.get(ball.segment) ?? 0, ball.radius));
  assert.ok(posed.length > 6);
  for (const ball of posed) assert.ok(ball.radius <= largest.get(ball.segment) + 1e-9, `a ${ball.segment} ball is no larger than the part's largest`);
  assert.deepEqual(figure.joints, {});
});

await test('Each ball is bound to bones with weights summing to one, and follows them', () => {
  for (const ball of posed) assert.ok(Math.abs(ball.bound.reduce((sum, {weight}) => sum + weight, 0) - 1) < 1e-9);
  const before = placeBalls(posed).map(p => p.clone());
  figure.joints = {elbowL: [-90, 0, 0]};
  refresh();
  const after = placeBalls(posed), moved = posed.filter((ball, k) => after[k].distanceTo(before[k]) > 0.01).map(ball => ball.segment);
  assert.ok(moved.includes('handL') && moved.includes('forearmL') && !moved.includes('handR'), 'bending the left elbow moves the left forearm and hand only');
  figure.joints = {};
  refresh();
});

await test('The parts that always touch are found by sampling: an upper arm with its own forearm, never one hand with the other', () => {
  const touching = touchingParts(posed, () => placeBalls(posed), figure, refresh);
  assert.ok(touching.includes('forearmL|upperArmL'), touching.join(' '));
  assert.ok(!touching.includes('handL|handR'), touching.join(' '));
});
