// Codex review 978, round 1: the ground box reads only drawn, weighted vertices (R1-03), and any depth over the one
// limit is past it (R1-06). Plain geometry, no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {drawnVertices} from '../dist/characters.js';
import {overLimit} from '../dist/constraints/skin-report.js';

/** A geometry of one real triangle (vertices 0-2) and one collapsed triangle (3-5) whose stray corner, vertex 5,
 * lies 6 cm below the rest with no skin weight, like the corner under Conan's feet. */
function strayCorner() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, -0.06, 0], 3));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], 4));
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  return geometry;
}

assert.deepEqual([...drawnVertices(strayCorner())].sort(), [0, 1, 2], 'a collapsed triangle and an unweighted corner are not the body');
assert.equal(overLimit(0.001), true, 'a hundredth of a millimetre past the limit is past it');
assert.equal(overLimit(0), false);
assert.equal(overLimit(null), false, 'an unjudged scene is not failed on the skin');
console.log('review-978: ok');
