// The judge and the ball bodies (B-37 phase 0): the real skin's depth, the skin: lines, the balls fitted inside the
// skin, ball contact and the clear path, each on its own. The figures are the Angel's mannequin, which needs no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';
import {solveWorld} from '../dist/constraints/solve.js';
import {jointPoint} from '../dist/constraints/points.js';
import {LIMIT, NEAR, skinClearance, skinDepth, skinFor} from '../dist/constraints/skin-distance.js';
import {insideTest} from '../dist/constraints/skin-inside.js';
import {skinLines} from '../dist/constraints/skin-report.js';
import {ballKey, fitBalls, placeBalls, storedBody} from '../dist/constraints/balls.js';
import {bodyMeshes, skinSegment} from '../dist/constraints/overlap.js';
import {gapBetween, overlapBetween, placedBody} from '../dist/constraints/body-overlap.js';
import {clearPath} from '../dist/constraints/clear-path.js';

await loadPosesFromDisk();
const ARM_PARTS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);
const fits = new Map();   // the clear path's ball bodies: the arms only, fitted once (a whole body takes half a minute)
globalThis.aetherBallStore = {get: key => fits.get(key) ?? null, set: (key, value) => fits.set(key, value)};
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** Two mannequins `gap` metres apart, built: {scene, built}. */
async function pairAt(gap) {
  const scene = sceneOf(['A', 'B']);
  scene.figures[1].position[0] = gap;
  return {scene, built: await buildScene(scene)};
}

await test('A point a metre off the chest reads only clear', async () => {
  const {built} = await pairAt(1.4), rig = built.rigs[0], skin = skinFor(rig), chest = jointPoint(rig, 'chest');
  assert.equal(skinDepth(skin, chest.clone().add(new T.Vector3(0, 0, 1))).depth, -NEAR);
});

await test('The exact inside test: the chest, head, a knee and a wrist are inside, points off the body are not; the judge takes its side', async () => {
  const {built} = await pairAt(1.4), rig = built.rigs[0], inside = insideTest(rig), skin = skinFor(rig);
  for (const name of ['chest', 'head', 'kneeL', 'wristR']) assert.ok(inside(jointPoint(rig, name)), `${name} is inside`);
  for (const off of [[0, 0, 1], [1, 0, 0], [0, 3, 0]]) assert.ok(!inside(jointPoint(rig, 'chest').add(new T.Vector3(...off))), `${off} off the chest is outside`);
  const chest = jointPoint(rig, 'chest');
  assert.ok(skinDepth(skin, chest, null, NEAR, inside).depth > 0, 'read with the test, the chest is inside (a body of overlapping shapes reads to the nearest face, so it may under-read)');
});

await test('Bodies apart read clear on the skin; one inside the other is named past the one limit', async () => {
  const apart = await pairAt(1.4), inside = await pairAt(0.4);
  const clear = skinLines(apart.scene, apart.built.rigs), deep = skinLines(inside.scene, inside.built.rigs);
  assert.match(clear.lines[0], /^skin: A and B: clear; trunks over 5 cm apart$/, clear.lines[0]);
  assert.equal(clear.past, 0);
  assert.match(deep.lines[0], /^skin: A and B: [AB]'s [\w ]+ \d+\.\d cm into [AB]'s/, deep.lines[0]);
  assert.ok(deep.past > LIMIT * 100);
});

/** Every vertex of a figure's body (clothing left out) in the given segments, in the world as posed. */
function verticesOf(rig, segments) {
  rig.actor.updateMatrixWorld(true);
  const out = [];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      if (!segments.has(segment ?? skinSegment(mesh, i))) continue;
      out.push((mesh.isSkinnedMesh ? mesh.getVertexPosition(i, new T.Vector3()) : new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld));
    }
  }
  return out;
}

await test('The balls are as deep as the skin lets them be and reach most of it', async () => {
  const {built} = await pairAt(1.4), rig = built.rigs[0], balls = fitBalls(rig, ARM_PARTS), at = placeBalls(balls), skin = skinFor(rig);
  assert.ok(balls.length > 6);
  fits.set(ballKey(rig, {character: 'angel'}), storedBody(balls));   // centres in bone frames ride any pose
  for (const [k, ball] of balls.entries()) {   // each ball as deep as the skin lets it be (that balls stay inside a closed skin is
    // checked on the skinned characters by a probe: the mannequin's open domes have no true inside)
    assert.ok(Math.abs(skinClearance(skin, at[k], 0.16).depth - ball.radius) < 1e-6, `a ${ball.segment} ball's radius is its clearance`);
  }
  const points = verticesOf(rig, ARM_PARTS), reached = points.filter(p => balls.some((ball, k) => p.distanceTo(at[k]) - ball.radius < 0.01));
  assert.ok(reached.length / points.length > 0.85, `${reached.length} of ${points.length} arm vertices within 1 cm`);
});

await test('One distance: two balls\' gap, how deep one body goes into another, and one body into itself', () => {
  const body = (x, segment, touching = []) => ({balls: [{segment, radius: 0.1}], at: [new T.Vector3(x, 0, 0)], touching: new Set(touching)});
  assert.ok(Math.abs(gapBetween(body(0, 'chest'), body(0.3, 'handL')) - 0.1) < 1e-9);
  const found = overlapBetween(body(0, 'handL'), body(0.15, 'upperArmR'));
  assert.ok(Math.abs(found.depth - 0.05) < 1e-9 && found.from === 'handL' && found.into === 'upperArmR');
  assert.equal(overlapBetween(body(0, 'handL'), body(0.15, 'upperArmR'), {mine: ball => ball.segment !== 'handL'}).depth, 0);
  const one = {balls: [{segment: 'handL', radius: 0.1}, {segment: 'pelvis', radius: 0.1}, {segment: 'forearmL', radius: 0.1}],
    at: [new T.Vector3(0, 0, 0), new T.Vector3(0.15, 0, 0), new T.Vector3(-0.15, 0, 0)], touching: new Set(['forearmL|handL'])};
  const own = overlapBetween(one, one, {own: true});
  assert.ok(Math.abs(own.depth - 0.05) < 1e-9 && own.into === 'pelvis', 'a hand in its own hips counts; in its own forearm, which it always touches, not');
});

await test('Clear path lifts the partner\'s arm out of a laid arm, and leaves a clear arm alone', async () => {
  const {scene, built} = await pairAt(0.5), world = solveWorld(scene, built), job = {hand: {kind: 'figure', index: 0, point: 'leftHand'}, on: {kind: 'figure', index: 1}};
  const arm = ['upperArmL', 'forearmL', 'handL'], through = () => overlapBetween(placedBody(world, 0), placedBody(world, 1), {mine: ball => arm.includes(ball.segment), theirs: ball => /^(upperArm|forearm)[LR]$/.test(ball.segment)}).depth;
  const before = through();
  assert.ok(before > LIMIT, 'side by side, A\'s left arm lies in B\'s right arm');
  let laid = 0;
  clearPath(world, job, arm, () => { laid++; });
  assert.ok(laid > 0, 'the hand is laid again after each lift');
  assert.ok(through() < before - 0.01, `${before} -> ${through()}`);
  const far = await pairAt(1.4), farWorld = solveWorld(far.scene, far.built), still = structuredClone(far.scene.figures[1].joints);
  clearPath(farWorld, job, arm, () => { throw new Error('a clear arm is not laid again'); });
  assert.deepEqual(far.scene.figures[1].joints, still);
});
