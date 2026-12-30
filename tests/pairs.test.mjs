// The pair words (B-32): embrace, kiss and carry, met when solved and missed when not; the partner points; and a contact
// a word asks for, reported as asked instead of as one body inside another. The figures are the Angel's mannequins,
// which need no model file, so the partner points come from their joints plus offsets (figure-points.js).
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {reportScene, solveWorld} from '../dist/constraints/solve.js';
import {figurePoint, jointPoint} from '../dist/constraints/points.js';
import {PARTNER_POINT_NAMES} from '../dist/constraints/partner-points.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const scenePair = constraints => sceneOf(['A', 'B'], constraints);

/** The report of a scene as built, with no solve: a pair word placed nowhere is missed. */
async function unsolved(constraints) {
  const scene = scenePair(constraints);
  return reportScene(scene, await buildScene(scene));
}

/** The staged report of a scene: solved, measured, the overlap lines after. */
async function staged(constraints) {
  const scene = scenePair(constraints);
  return stageScene(scene, await buildScene(scene));
}

await test('Every partner point is found on a body, where its name says', async () => {
  const scene = scenePair([]), {rigs} = await buildScene(scene), rig = rigs[0];
  const at = name => figurePoint(rig, name), head = jointPoint(rig, 'head'), root = jointPoint(rig, 'root');
  for (const name of PARTNER_POINT_NAMES) assert.ok(at(name), name);
  assert.ok(at('lips').z > head.z && at('lips').y < at('nose').y, 'the lips are in front of the head, under the nose');
  assert.ok(at('leftCheek').x > at('rightCheek').x, 'a figure\'s left is +x');
  assert.ok(at('nape').z < head.z && at('lowerBack').z < root.z && at('buttocks').z < root.z, 'nape, lower back and buttocks behind');
  assert.ok(at('leftWaist').x > at('rightWaist').x && at('leftThigh').y < root.y);
});

await test('A partner point works in reach: a hand laid on the partner\'s waist is met', async () => {
  const {lines, solved} = await staged([{reach: 'a.leftHand', target: 'b.rightWaist'}]);
  assert.equal(solved.missed, 0, lines.join('\n'));
});

await test('An embrace is met once solved (hands on the back, trunks touching) and missed when the two stand apart', async () => {
  const apart = await unsolved([{embrace: ['a', 'b']}]);
  assert.match(apart.report[0], /^1\. embrace: \[a, b\]: MISSED by .*trunks \d+\.\d cm apart/, apart.report[0]);
  const {lines, solved} = await staged([{embrace: ['a', 'b']}]);
  assert.equal(solved.missed, 0, lines.join('\n'));
  assert.match(lines[0], /^1\. embrace: \[a, b\]: met \(.*A's right hand \d\.\d cm.*trunks \d\.\d cm apart\)/, lines[0]);
});

await test('An embrace from behind is met: the first figure stands at the second\'s back', async () => {
  const scene = scenePair([{embrace: ['a', 'b'], how: 'from_behind'}]), built = await buildScene(scene);
  const {lines, solved} = stageScene(scene, built);
  assert.equal(solved.missed, 0, lines.join('\n'));
  const world = solveWorld(scene, built), [a, b] = [0, 1].map(k => jointPoint(world.rigs[k], 'root'));
  const bFront = figurePoint(world.rigs[1], 'nose').sub(jointPoint(world.rigs[1], 'head')).setY(0);
  assert.ok(a.clone().sub(b).setY(0).length() < 0.6, 'the two stand close');
  assert.ok(a.clone().sub(b).setY(0).dot(bFront) < 0, 'A stands at B\'s back');
});

await test('A kiss is met once solved (lips together, each head tilted to its own left: opposite ways as seen) and missed when apart', async () => {
  const apart = await unsolved([{kiss: ['a', 'b']}]);
  assert.match(apart.report[0], /^1\. kiss: \[a, b\]: MISSED by .*lips \d+\.\d cm/, apart.report[0]);
  const {lines, solved} = await staged([{embrace: ['a', 'b']}, {kiss: ['a', 'b'], tilt: 'left'}]);
  assert.equal(solved.missed, 0, lines.join('\n'));
  assert.match(lines[1], /^2\. kiss: \[a, b\], tilt: left: met \(.*lips \d\.\d cm.*A tilts \d+° left, B tilts \d+° left/, lines[1]);
});

await test('A solved pair is judged on its skin: line, with no overlap: line beside it', async () => {
  const {lines} = await staged([{embrace: ['a', 'b']}]);
  assert.ok(lines.some(line => /^skin: A and B: /.test(line)), lines.join('\n'));
  assert.ok(!lines.some(line => /^overlap: A and B/.test(line)), lines.join('\n'));
});

for (const how of ['cradle', 'over_shoulder']) {
  await test(`A carry (${how}) is met once solved, the carried figure off the floor; missed when the two stand apart`, async () => {
    const apart = await unsolved([{carry: ['a', 'b'], how}]);
    assert.match(apart.report[0], /: MISSED by /, apart.report[0]);
    const {lines, solved} = await staged([{carry: ['a', 'b'], how}]);
    assert.equal(solved.missed, 0, lines.join('\n'));
    assert.match(lines[0], /B \d+ cm up\)$/, lines[0]);
  });
}

await test('A pair word needs two different figures and its own words', async () => {
  assert.throws(() => scenePair([{kiss: ['a', 'a']}]), /kiss needs two different figures/);
  assert.throws(() => scenePair([{carry: ['a', 'b'], how: 'piggyback'}]), /how is one of cradle, over_shoulder/);
  assert.throws(() => scenePair([{embrace: ['a', 'b'], arms: 'three'}]), /arms is one of both, one/);
});
