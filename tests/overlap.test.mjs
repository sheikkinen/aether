// The overlap report (B-25): one line per pair of figures, clear, touch or inside, and a figure's arm through its own
// trunk; reported after the constraint lines and never solved. The figures are the Angel's mannequin (arms held a
// little out from the body), which needs no model file.
import assert from 'node:assert/strict';
import {buildScene} from '../dist/build-scene.js';
import {overlapLines, STRICT_DEPTH} from '../dist/constraints/overlap.js';
import {stageScene} from '../dist/stage.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';
import {readScene} from '../dist/scene.js';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** The overlap of two mannequins `gap` metres apart, as built. */
async function pairAt(gap) {
  const scene = sceneOf(['A', 'B']);
  scene.figures[1].position[0] = gap;
  return overlapLines(scene.figures, (await buildScene(scene)).rigs);
}

await test('Two bodies apart are clear, touching are a touch, and one inside the other says how deep and where', async () => {
  const apart = await pairAt(1.4), touching = await pairAt(1.0), inside = await pairAt(0.6);
  assert.deepEqual(apart, {lines: ['overlap: A and B: clear'], deepest: 0});
  assert.match(touching.lines[0], /^overlap: A and B: touch near [AB]'s (left|right) \w+ \(\d\.\d cm\)$/, touching.lines[0]);
  assert.ok(touching.deepest > 0.5 && touching.deepest <= 2);
  assert.match(inside.lines[0], /^overlap: [AB]'s (left|right) [\w ]+ is \d+\.\d cm inside [AB] near the [\w ]+$/, inside.lines[0]);
  assert.ok(inside.deepest > STRICT_DEPTH, 'deep enough to fail --strict');
});

await test('A figure\'s hand pushed into its own trunk is reported (solved: on its skin: line); arms resting at its sides are not', async () => {
  const scene = sceneOf(['A'], [{reach: 'a.leftHand', target: 'a.belly', offset: [0, 0, -0.12]}]);
  const {lines, past} = stageScene(scene, await buildScene(scene));
  assert.ok(lines.some(line => /^skin: A's left (hand|forearm) \d+\.\d cm into its own (hips|waist|chest)/.test(line)), lines.join('\n'));
  assert.ok(past > 0.5, 'past the one limit');
  const resting = sceneOf(['A']);
  assert.deepEqual(stageScene(resting, await buildScene(resting)).lines, ['overlap: A: clear']);   // B-27: a lone figure says it is clear
});

await test('A solved pair holding hands is judged on its skin: line alone (the fingerless hands are in each other, and it says so)', async () => {
  const scene = sceneOf(['A', 'B'], [{hold_hands: ['a.leftHand', 'b.rightHand']}]);
  scene.figures[1].position[0] = 1.1;
  const {lines, solved} = stageScene(scene, await buildScene(scene));
  assert.equal(solved.missed, 0, lines.join('\n'));
  assert.match(lines[0], /^1\. hold_hands: .*: met/);
  assert.ok(lines.some(line => /^skin: A and B: .*B's right hand \d+\.\d cm into A's left hand/.test(line)), lines.join('\n'));   // the deeper of the two hands is named first
  assert.ok(!lines.some(line => /^overlap:/.test(line)), lines.join('\n'));
  assert.deepEqual(scene.constraint_report, lines, 'the scene file keeps the same lines');
});

await test('A body whose whole trunk is one shape (Yasmine) is split by height, so her hanging arms are not inside it', async () => {
  const scene = readScene({figures: [{name: 'Yasmine', character: 'yasmina', position: [0, 0.99, 0]}], camera: {shot: 'full shot, on yasmine'}}, () => true);
  assert.deepEqual(overlapLines(scene.figures, (await buildScene(scene)).rigs).lines, ['overlap: Yasmine: clear']);
});

await test('A lone figure gets its overlap line too: clear, or its own self-overlap (B-27)', async () => {
  const scene = sceneOf(['Nefertiti']);
  assert.deepEqual(overlapLines(scene.figures, (await buildScene(scene)).rigs), {lines: ['overlap: Nefertiti: clear'], deepest: 0});
});
