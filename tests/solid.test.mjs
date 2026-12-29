// Solid bodies (B-35): after the phases, the pass turns the joints of what passes through something it may not until it
// is clear, keeps every met constraint met, leaves a scene where nothing passes through anything as it was, and gives
// the same result every time. The figures are the Angel's mannequins (no model file).
import assert from 'node:assert/strict';
import {readScene} from '../dist/scene.js';
import {renderSize} from '../dist/resolutions.js';
import {buildScene} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {solidPairs} from '../dist/constraints/solid-model.js';
import {resolvedConstraints} from '../dist/constraints/solve.js';
import {SOFT} from '../dist/constraints/asked.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** A read scene of mannequins A (and B) with these joints and constraints, staged: {scene, lines}. */
async function staged(figures, constraints) {
  const scene = readScene({figures: figures.map((figure, k) => ({character: 'mannequin', name: 'AB'[k], ...figure})), constraints}, renderSize);
  stageScene(scene, await buildScene(scene));
  return {scene, lines: scene.constraint_report};
}
const solidOf = lines => lines.find(line => line.startsWith('solid:'));

await test('Pairs: a pair word\'s contacts may press up to the soft limit; the rest, and a figure\'s own limbs, are kept clear', () => {
  const scene = readScene({figures: [{character: 'mannequin', name: 'A'}, {character: 'mannequin', name: 'B'}], constraints: [{embrace: ['a', 'b']}]}, renderSize);
  const pairs = solidPairs(2, resolvedConstraints(scene)), find = (i, part, j, into) => pairs.find(p => p.i === i && p.part === part && p.j === j && p.into === into);
  assert.equal(find(0, 'chest', 1, 'chest').allowed, SOFT);
  assert.equal(find(0, 'footL', 1, 'footR').allowed, 0.005);
  assert.equal(find(1, 'shinL', 0, 'shinR').allowed, 0.005);
  assert.ok(find(0, 'handR', 0, 'chest'), 'a hand against its own chest is checked');
  assert.equal(find(0, 'thighL', 0, 'pelvis'), undefined, 'neighbours are not');
});
