// Codex review 978, round 5: a fold point off the edge of its patch, at a slant, is outside the patch, not inside the
// body (the lay and the solve read every arm as folded, R5-01), unless the exact test found it inside (R5-03); a finger posed inside another finger of the same hand,
// apart where the model was made, is a fault past the limit, and a finger only touching is not (R5-05). Plain geometry,
// no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {foldExcess} from '../dist/constraints/skin-report.js';
import {deepestCrossing} from '../dist/constraints/finger-report.js';

/** A stand-in mesh: its vertices as made (`made`) and as posed (`posed`), world frame the identity; no skin weights unless given. */
function standIn(made, posed = made, weights = null) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(made.flat(), 3));
  if (weights) {
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(weights.flatMap(bone => [bone, 0, 0, 0]), 4));
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights.flatMap(() => [1, 0, 0, 0]), 4));
  }
  return {geometry, matrixWorld: new T.Matrix4(), getVertexPosition: (i, out) => out.set(...posed[i])};
}

// R5-01: one patch triangle facing +z (the body behind it); three points followed.
const patchMesh = standIn([[0, 0, 0], [0.1, 0, 0], [0, 0.1, 0], [0.03, 0.03, -0.008], [0.16, 0.03, -0.02], [0.03, 0.03, 0.01]]);
const fold = points => ({sources: points.map(i => [[patchMesh, i, 1]]), patch: [[patchMesh, 0, 1, 2]]});
assert.ok(Math.abs(foldExcess(fold([3]), 5) - 3) < 1e-6, 'a point 8 mm square behind the face is 3 mm past a 5 mm room');
assert.equal(foldExcess(fold([4]), 5), 0, 'a point off the patch edge at a slant is outside the patch, not 6 cm deep in the body');
assert.equal(foldExcess(fold([5]), 5), 0, 'a point in front of the face is outside');
// R5-03: a point the exact test found inside when the fold was sampled is held in by any face it is behind, even at a slant
// off the patch edge (a kiss's 7 mm fold read clear); once moved in front of the face it is out.
const sampledIn = {...fold([4]), inside: [true]};
assert.ok(foldExcess(sampledIn, 5) > 0, 'a point sampled inside reads past the room though its nearest face is at a slant');
assert.equal(foldExcess({...fold([5]), inside: [true]}, 5), 0, 'a point sampled inside, now in front of the face, is out');

/** A closed box's corners and triangles (outward), from `low` to `high`, offset by `at` in its vertex numbers. */
function box(low, high, at) {
  const corners = [];
  for (const x of [low[0], high[0]]) for (const y of [low[1], high[1]]) for (const z of [low[2], high[2]]) corners.push([x, y, z]);
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];   // each wound outward
  return {corners, triangles: faces.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]].map(tri => tri.map(i => i + at)))};
}

/** A hand of two box fingers (the thumb, bone 1; the index, bone 2), the index moved along x by `shift` metres as posed. */
function twoFingers(shift) {
  const thumb = box([0, 0, 0], [0.03, 0.03, 0.06], 0), index = box([0.04, 0.01, 0.02], [0.06, 0.02, 0.04], 8);
  const made = [...thumb.corners, ...index.corners], posed = made.map(([x, y, z], i) => (i >= 8 ? [x + shift, y, z] : [x, y, z]));
  const mesh = standIn(made, posed, made.map((_, i) => (i >= 8 ? 2 : 1)));
  mesh.geometry.setIndex([...thumb.triangles, ...index.triangles].flat());
  return {mesh, chain: {thumb: 1, fingers: [2], chains: {1: [1], 2: [2]}}};
}

const crossed = deepestCrossing(twoFingers(-0.022), 0.005);
assert.ok(crossed && Math.abs(crossed.depth - 0.01) < 1e-6, `an index 10 mm into the thumb reads ${((crossed?.depth ?? 0) * 1000).toFixed(2)} mm`);
assert.deepEqual([...crossed.pair].sort(), ['index', 'thumb']);
assert.equal(deepestCrossing(twoFingers(-0.012), 0.005), null, 'an index 2 mm into the thumb is within the limit');
assert.equal(deepestCrossing(twoFingers(0), 0.005), null, 'fingers apart cross nothing');
console.log('review-978-r5: ok');
