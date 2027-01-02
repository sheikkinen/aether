// Codex review 978, round 6: the pose ranker reads two own-body depths within half a millimetre as one, so a pose with
// its soles solved onto the floor (fewer words missed) is kept (R6-02); a clear pose still wins over one that keeps a
// word, and a lower own depth still wins when the two differ. Plain values, no model.
import assert from 'node:assert/strict';
import {betterJudged} from '../dist/constraints/pose-solve.js';

const pose = (own, missed, pair = 0, lost = 0) => ({own, missed, pair, lost});
assert.ok(betterJudged(pose(0.481, 0), pose(0.479, 1)), 'soles on the floor, own depth the same to the report, is better');
assert.ok(!betterJudged(pose(0.479, 1), pose(0.481, 0)), 'and a missed word with the same depth is not');
assert.ok(betterJudged(pose(0.3, 1), pose(0.6, 0)), 'a lower own depth still wins when the depths differ');
assert.ok(betterJudged(pose(0, 1), pose(0.02, 0)), 'a clear pose wins over one that keeps a word (R4-02)');
console.log('review 978 round 6: ranker ties on own depth PASS');
