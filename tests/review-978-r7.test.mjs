// Codex review 978, round 7: a mesh's main piece is its largest connected piece, a seam's split vertices joined where they
// share a place as made, so a loose strand is told from the body it lies in (R7-02); an elbow's room is read between its
// twists and a body without skin has no elbow to keep (R7-03). Plain geometry, no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {mainPiece} from '../dist/constraints/skin-inside.js';
import {elbowPast, elbowRoom} from '../dist/constraints/elbow-room.js';

/** A closed box's corners and triangles (outward), from `low` to `high`, offset by `at` in its vertex numbers. */
function box(low, high, at) {
  const corners = [];
  for (const x of [low[0], high[0]]) for (const y of [low[1], high[1]]) for (const z of [low[2], high[2]]) corners.push([x, y, z]);
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  return {corners, triangles: faces.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]].map(tri => tri.map(i => i + at)))};
}

// A body of two boxes meeting at x = 0.2 (each with its own vertices there, as a seam splits them) and a loose strand box
// lying inside the body's first box.
const trunk = box([0, 0, 0], [0.2, 0.3, 0.2], 0), hips = box([0.2, 0, 0], [0.4, 0.3, 0.2], 8), strand = box([0.05, 0.1, 0.05], [0.07, 0.2, 0.07], 16);
const geometry = new T.BufferGeometry();
geometry.setAttribute('position', new T.Float32BufferAttribute([...trunk.corners, ...hips.corners, ...strand.corners].flat(), 3));
geometry.setIndex([...trunk.triangles, ...hips.triangles, ...strand.triangles].flat());
const piece = mainPiece({geometry});
assert.equal(piece.size, 16, 'the two boxes joined at their shared corners are one piece of 16 vertices');
assert.ok([...Array(16).keys()].every(i => piece.has(i)), 'every body vertex is in the main piece');
assert.ok([16, 20, 23].every(i => !piece.has(i)), 'the strand is a loose piece, judged against the body it lies in');

// A world whose figure has no skin: no elbow room to keep, nothing past it.
const plain = {rigs: [{actor: {traverse: () => {}}}], state: {figures: [{joints: {elbowL: [-150, 80, 0]}}]}};
assert.equal(elbowRoom(plain, 0, 'L', 80), Infinity, 'a body without skin has no elbow fold to keep');
assert.equal(elbowPast(plain, 0, 'L'), 0, 'so no elbow is past its room');
console.log('review 978 round 7: main piece and elbow room PASS');
