// Codex review 978, round 1: the ground box reads only drawn, weighted vertices (R1-03), and any depth over the one
// limit is past it (R1-06); round 2, a stored ball fit does not carry its scene's last digits; round 3, the judge reads
// a skin crossing a triangle between its corners (R1-05) and a lifted foot is not a supporting sole (R3-02). Plain
// geometry, no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {drawnVertices} from '../dist/characters.js';
import {deepestBySegment, overLimit} from '../dist/constraints/skin-report.js';
import {skinOf} from '../dist/constraints/skin-distance.js';
import {RAISED, supportingSoles} from '../dist/constraints/soles.js';
import {storedBody} from '../dist/constraints/balls.js';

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

// Round 2: a fit made in one scene and in another differs only in its last digits, and is stored the same.
const fitAt = shift => [{segment: 'head', radius: 0.05 + shift, bound: [{node: {name: 'Head'}, centre: new T.Vector3(0.0123456 + shift, 0.1, -0.02), weight: 0.6 + shift}]}];
assert.deepEqual(storedBody(fitAt(0)), storedBody(fitAt(3e-12)), 'a fit stored is the same whatever its last digits');
assert.equal(storedBody(fitAt(0)).balls[0].bound[0].centre[0], 0.012346, 'a stored centre keeps a micrometre');
// Round 3: Codex's crossing fixture, a 3 cm triangle through a 2 cm cube (independent reading 9.332 mm). With every
// corner outside the judge read 0; with one corner inside, 5.67 mm. Both must read past the limit, near the truth.
const actor = new T.Group(), chest = new T.Group(), cube = new T.Mesh(new T.BoxGeometry(0.02, 0.02, 0.02), new T.MeshBasicMaterial());
cube.position.setScalar(0.01);
actor.add(chest);
chest.add(cube);
const cubeSkin = skinOf({actor, joints: {chest}}), inCube = ({x, y, z}) => [x, y, z].every(v => v > 0 && v < 0.02);
for (const [label, x] of [['all corners outside', -0.012], ['one corner inside', 0.001]]) {
  const corners = [[x, 0.009, 0.009], [0.032, 0.009, 0.009], [0.01, 0.024, 0.012]].map(at => ({at: new T.Vector3(...at), segment: 'handL', triangles: [], source: []}));
  corners.forEach(corner => corner.triangles.push(corners));
  const depth = deepestBySegment(corners, cubeSkin, inCube).get('handL')?.depth ?? 0;
  assert.ok(depth > 0.009 && depth <= 0.00934, `${label}: the crossing reads ${(depth * 1000).toFixed(2)} mm, near 9.33`);
}

// Round 3: both feet within RAISED of each other support; a foot lifted further is raised, not standing.
const sole = height => ({height});
assert.deepEqual(supportingSoles({L: sole(0.002), R: sole(0)}), ['L', 'R'], 'a sole 2 mm up still supports');
assert.deepEqual(supportingSoles({L: sole(RAISED + 0.001), R: sole(0)}), ['R'], 'a foot lifted past RAISED is raised');
console.log('review-978: ok');

// Round 4 (R4-02): a clear pose wins over one that keeps a word, and among clear poses the one losing fewer words wins.
import {betterJudged} from '../dist/constraints/pose-solve.js';
const keepsWords = {pair: 0, own: 4.4, lost: 0, missed: 0}, clear = {pair: 0, own: 0, lost: 1, missed: 1};
assert.equal(betterJudged(clear, keepsWords), true, 'a geometrically clear pose beats one 4.4 cm into its own chest');
assert.equal(betterJudged(keepsWords, clear), false, 'a kept word never outranks clipping');
assert.equal(betterJudged({...clear, lost: 0}, clear), true, 'among clear poses, fewer words lost wins');
assert.equal(betterJudged({...keepsWords, own: 0.6}, {...clear, own: 0.1}), true, 'among poses both clipping, a kept word wins (the crossed feet on one nail)');
assert.equal(betterJudged({pair: 0, own: 0.4, lost: 1, missed: 1}, {pair: 3.5, own: 0, lost: 0, missed: 0}), true, 'a pose clear between bodies beats one that keeps a word with skin in the partner');
