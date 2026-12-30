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

await test('Fitting over the poses puts the pose back and gives balls no larger than a still fit (a guard, not proof of the shrink)', () => {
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

/** A skinned arm of two bones (upper arm, forearm) along +Y: a tube of rings, its skin blended across the elbow at y = 0.3. */
function skinnedArm(T) {
  const upper = new T.Bone(), fore = new T.Bone(), hand = new T.Bone();
  upper.name = 'UpperArm.L'; fore.name = 'Forearm.L'; hand.name = 'Hand.L'; fore.position.y = 0.3; hand.position.y = 0.3; upper.add(fore); fore.add(hand);
  const points = [], index = [], skinIndex = [], skinWeight = [], RINGS = 13, AROUND = 8;
  for (let ring = 0; ring < RINGS; ring++) for (let k = 0; k < AROUND; k++) {
    const y = ring * 0.05, turn = (k / AROUND) * Math.PI * 2, onFore = Math.min(1, Math.max(0, (y - 0.2) / 0.2));
    points.push(Math.cos(turn) * 0.04, y, Math.sin(turn) * 0.04); skinIndex.push(0, 1, 0, 0); skinWeight.push(1 - onFore, onFore, 0, 0);
    if (ring) { const a = (ring - 1) * AROUND + k, b = (ring - 1) * AROUND + (k + 1) % AROUND; index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND); }
  }
  points.push(0, 0.32, 0.03); skinIndex.push(2, 0, 0, 0); skinWeight.push(1, 0, 0, 0);   // a vertex no triangle draws (a hidden copy), on the hand bone
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3)); geometry.setIndex(index);
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4)); geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeight, 4));
  const mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial()), actor = new T.Group();
  mesh.add(upper); mesh.bind(new T.Skeleton([upper, fore, hand])); actor.add(mesh); actor.updateMatrixWorld(true);
  return {rig: {actor, joints: {}}, fore};
}

await test('A ball on a skinned body takes its own part\'s skin weights round it and moves as that skin does', async () => {
  const T = await import('../dist/vendor/three.module.js'), {ballWeights, bindBall, placeBound, weightedSkin} = await import('../dist/constraints/ball-binding.js');
  const {rig, fore} = skinnedArm(T), elbow = new T.Vector3(0, 0.32, 0), weights = ballWeights(weightedSkin(rig), 'forearmL', elbow, 0.05);
  assert.ok(weights?.length === 2, 'the skin round the elbow rides both bones');
  assert.ok(![...weightedSkin(rig).cells.values()].flat().some(vertex => vertex.segment === 'handL'), 'a vertex no triangle draws is not read');
  assert.ok(Math.abs(weights.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-9);
  const bound = bindBall(elbow, weights);
  assert.ok(placeBound(bound, new T.Vector3()).distanceTo(elbow) < 1e-6, 'bound where it was fitted');
  fore.rotation.z = Math.PI / 2;
  rig.actor.updateMatrixWorld(true);
  const blended = placeBound(bound, new T.Vector3()), onFore = elbow.clone().sub(fore.getWorldPosition(new T.Vector3())).applyAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2).add(fore.getWorldPosition(new T.Vector3()));
  assert.ok(blended.distanceTo(elbow) > 1e-3 && blended.distanceTo(onFore) > 1e-3, 'the elbow bent, the ball goes between where each bone alone would carry it');
});
