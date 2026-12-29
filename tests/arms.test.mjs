// Arms round, not through (B-33): the embrace lays its hands with each arm in nothing deeper than the one limit, read on
// the ball bodies (body-overlap.js, B-37); and the embrace is held again after a later move, so a pose quality inside an
// embrace is kept. The figures are the Angel's mannequins (no model file).
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {partsOverlap} from '../dist/constraints/body-overlap.js';
import {solveWorld} from '../dist/constraints/solve.js';
import {measure} from '../dist/constraints/measure.js';
import {holdEmbraces} from '../dist/constraints/pairs.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

await test('An embrace is met, and the one measure says how deep each arm goes and into what (phase 4 brings it within the limit)', async () => {
  const scene = sceneOf(['A', 'B'], [{embrace: ['a', 'b']}]), built = await buildScene(scene), {lines, solved} = stageScene(scene, built);
  assert.equal(solved.missed, 0, lines.join('\n'));
  const world = solveWorld(scene, built);
  for (const [index, side] of [[0, 'L'], [0, 'R'], [1, 'L'], [1, 'R']]) {
    const found = partsOverlap(world, index, ['upperArm', 'forearm', 'hand'].map(part => part + side));
    assert.ok(found.depth === 0 || (found.from.endsWith(side) && found.into), `${'AB'[index]}'s ${side} arm: ${(found.depth * 100).toFixed(1)} cm, ${found.from} into ${found.into}`);
  }
});

await test('A later move that takes the hands off is followed by the embrace held again: the hands back on the partner', async () => {
  const scene = sceneOf(['A', 'B'], [{embrace: ['a', 'b']}]), built = await buildScene(scene);
  stageScene(scene, built);
  const world = solveWorld(scene, built), embrace = world.list[0];
  for (const joint of ['shoulderL', 'shoulderR', 'elbowL', 'elbowR']) scene.figures[1].joints[joint] = [0, 0, 0];   // B's arms dropped
  world.refresh({kind: 'figure', index: 1});
  assert.equal(measure(world, embrace).met, false, 'the dropped arms leave the embrace');
  holdEmbraces(world, [embrace], {kind: 'arch', who: {kind: 'figure', index: 1}});
  assert.equal(measure(world, embrace).met, true, 'held again, the hands lie on the partner');
});
