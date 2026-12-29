// Arms round, not through (B-33): an arm through the partner is reported on its own `arms:` line, even under a pair
// word; the embrace lays its hands with the arm clear of the partner; and the embrace is held again after a later
// move, so a pose quality inside an embrace is kept. The figures are the Angel's mannequins (no model file).
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {armLine} from '../dist/constraints/arm-contact.js';
import {solveWorld} from '../dist/constraints/solve.js';
import {measure} from '../dist/constraints/measure.js';
import {holdEmbraces} from '../dist/constraints/pairs.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** Two mannequins as built, B turned to face A and moved in front of it, its arms raised forward (no solve). */
async function armsForward(gap) {
  const scene = sceneOf(['A', 'B']);
  scene.figures[1].position = [0, scene.figures[1].position[1], gap];
  scene.figures[1].joints = {...scene.figures[1].joints, root: [0, 180, 0], shoulderL: [-90, 0, 0], shoulderR: [-90, 0, 0]};
  return {scene, built: await buildScene(scene)};
}

await test('An arm through the partner is named on the arms: line; arms held apart are clear', async () => {
  const near = await armsForward(0.3);
  const through = armLine(near.scene.figures, near.built.rigs, 0, 1);
  assert.match(through.line, /^arms: B's (left|right) (forearm|upper arm|hand) \d+\.\d cm under A's skin/, through.line);
  assert.ok(through.depth > 1.5, through.line);
  const far = await armsForward(1.6);
  assert.match(armLine(far.scene.figures, far.built.rigs, 0, 1).line, /^arms: A and B: clear/);
});

await test('An embrace lays both pairs of arms clear of the partner, and says so on its arms: line', async () => {
  const scene = sceneOf(['A', 'B'], [{embrace: ['a', 'b']}]), {lines, solved} = stageScene(scene, await buildScene(scene));
  assert.equal(solved.missed, 0, lines.join('\n'));
  assert.ok(scene.constraint_report.some(line => /^arms: A and B: clear/.test(line)), scene.constraint_report.join('\n'));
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
