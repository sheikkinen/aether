// Surface anchors and pixel picking (brief 954): an anchor's point from its posed corners, the checks that refuse a
// changed body, picking a figure's surface from a pixel, an anchor following the pose, a reach resting on an anchor, the
// revision, and the command-line words. The figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {solveScene} from '../dist/constraints/solve.js';
import {readScene} from '../dist/scene.js';
import {anchorPoint, fingerprint, readAnchors, REACH_REST} from '../dist/constraints/anchors.js';
import {jointPoint} from '../dist/constraints/points.js';
import {inspectAnchor, pickPixel, revisionOf} from '../dist/pick.js';
import {pickWords} from '../node/pick-cli.mjs';
import {sceneOf} from './hand-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const SIZE = [640, 480];

/** A rig of one mesh named body: the triangle (0,0,0), (1,0,0), (0,1,0), with the given triangle list. */
function oneTriangle(index = [0, 1, 2]) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geometry.setIndex(index);
  const actor = new T.Group(), mesh = new T.Mesh(geometry, new T.MeshBasicMaterial());
  mesh.name = 'body'; actor.add(mesh);
  return {actor, mesh};
}

/** A scene of two Angels, A and B, with anchors, read as a file is. */
function anglesWith(anchors, constraints = []) {
  const scene = sceneOf(['A', 'B'], []), [, y, z] = scene.figures[1].position;
  scene.figures[1].position = [0.45, y, z];   // within reach of A's left hand
  return readScene({...scene, anchors, constraints}, () => true);
}

/** The pixel a world point lands on. */
function pixelOf(at, camera) {
  const s = at.clone().project(camera);
  return [Math.floor((s.x + 1) / 2 * SIZE[0]), Math.floor((1 - s.y) / 2 * SIZE[1])];
}

/** Built and solved: the scene, its rigs and its camera. */
async function staged(scene) {
  const built = await buildScene(scene);
  if (scene.constraints?.length) solveScene(scene, built);
  return {built, camera: sceneCamera(scene.camera, ...SIZE)};
}

await test('A triangle anchor is its posed corners weighted: (0,0,0), (1,0,0), (0,1,0) by [0.25, 0.45, 0.30] is (0.45, 0.30, 0), normal (0, 0, 1)', () => {
  const rig = oneTriangle(), anchor = {mesh: 'body', topology: fingerprint(rig.mesh), triangle: [0, 1, 2], weights: [0.25, 0.45, 0.30]};
  const {at, normal} = anchorPoint(rig, anchor);
  assert.deepEqual(at.toArray().map(n => +n.toFixed(6)), [0.45, 0.3, 0]);
  assert.deepEqual(normal.toArray().map(n => +n.toFixed(6) + 0), [0, 0, 1]);
  assert.deepEqual(anchorPoint(rig, {mesh: 'body', topology: anchor.topology, vertex: 1}).at.toArray(), [1, 0, 0]);
});

await test('A changed or missing body is refused by name, never replaced by a nearby joint', () => {
  const picked = oneTriangle(), topology = fingerprint(picked.mesh), anchor = {mesh: 'body', topology, triangle: [0, 1, 2], weights: [0.2, 0.3, 0.5]};
  assert.throws(() => anchorPoint(oneTriangle([0, 2, 1]), anchor), /has changed/);
  assert.throws(() => anchorPoint(picked, {...anchor, mesh: 'robe'}), /has no mesh robe; its meshes are body/);
  assert.throws(() => anchorPoint(picked, {...anchor, triangle: [0, 2, 1]}), /is not a triangle of mesh body/);
  assert.throws(() => anchorPoint(picked, {mesh: 'body', topology, vertex: 7}), /past the mesh's 3 vertices/);
  assert.ok(anchorPoint(picked, {...anchor, triangle: [1, 2, 0], weights: [0.3, 0.5, 0.2]}), 'the same triangle turned is the same triangle');
});

await test('anchors: are checked when the scene is read: weights, names, figures and one form at a time', () => {
  const scene = {figures: [{name: 'Angel'}]}, ok = {mesh: 'head.mesh#2', topology: 'v425-7c91d55a', triangle: [1, 2, 3], weights: [0.2, 0.3, 0.5]};
  assert.deepEqual(readAnchors({angel: {leftCheek: ok}}, scene), {angel: {leftCheek: ok}});
  for (const [bad, message] of [[{...ok, weights: [0.2, 0.3, 0.6]}, /must sum to 1/], [{...ok, weights: [-0.1, 0.6, 0.5]}, /none negative/],
    [{...ok, vertex: 3}, /either triangle with weights, or vertex/], [{...ok, triangle: [1, 1, 2]}, /three different/], [{...ok, colour: 1}, /takes no colour/]]) {
    assert.throws(() => readAnchors({angel: {leftCheek: bad}}, scene), message);
  }
  assert.throws(() => readAnchors({angel: {face: ok}}, scene), /already a figure point or joint/);
  assert.throws(() => readAnchors({conan: {leftCheek: ok}}, scene), /no figure called conan/);
});

await test('A pixel on a figure gives its surface as an anchor to save; the anchor lands back on that pixel; the background misses', async () => {
  const scene = sceneOf(['A', 'B']), {built, camera} = await staged(scene);
  const pixel = pixelOf(jointPoint(built.rigs[0], 'head'), camera), hit = pickPixel(scene, built.rigs, camera, pixel, SIZE);
  assert.equal(hit.hit, true);
  assert.equal(hit.figure, 'A');
  assert.equal(hit.nearest_joint, 'head');
  assert.ok(Math.abs(hit.weights.reduce((a, b) => a + b) - 1) < 1e-9 && hit.triangle.includes(hit.vertex));
  const at = anchorPoint(built.rigs[0], hit.anchor).at, back = at.clone().project(camera);
  const px = [(back.x + 1) / 2 * SIZE[0] - 0.5, (1 - back.y) / 2 * SIZE[1] - 0.5];
  assert.ok(Math.hypot(px[0] - pixel[0], px[1] - pixel[1]) <= 1, `the anchor projects ${px} for the pixel ${pixel}`);
  assert.deepEqual(pickPixel(scene, built.rigs, camera, pixel, SIZE), hit, 'the same pixel picks the same point');
  assert.deepEqual(pickPixel(scene, built.rigs, camera, [0, 0], SIZE), {hit: false, pixel: [0, 0], isolated: false});
  const alone = pickPixel(scene, built.rigs, camera, pixel, SIZE, {only: 0});
  assert.deepEqual([alone.figure, alone.isolated, alone.triangle], ['A', true, hit.triangle], 'A alone gives the same point, marked isolated');
  const behind = pickPixel(scene, built.rigs, camera, pixel, SIZE, {only: 1});
  assert.ok(!behind.hit || behind.figure === 'B', 'only B: B or nothing');
});

await test('A saved anchor follows the pose: the head turns and the point turns with it, the same distance from the head', async () => {
  const first = sceneOf(['A', 'B']), {built, camera} = await staged(first);
  const hit = pickPixel(first, built.rigs, camera, pixelOf(jointPoint(built.rigs[0], 'head'), camera), SIZE);
  const scene = anglesWith({a: {cheek: hit.anchor}}), turned = anglesWith({a: {cheek: hit.anchor}});
  turned.figures[0].joints.head = [0, 40, 0];
  const [before, after] = await Promise.all([scene, turned].map(s => buildScene(s)));
  const where = b => ({at: anchorPoint(b.rigs[0], hit.anchor).at, head: jointPoint(b.rigs[0], 'head')});
  const [x, y] = [where(before), where(after)];
  assert.ok(x.at.distanceTo(y.at) > 0.02, 'the point moved with the head');
  assert.ok(Math.abs(x.at.distanceTo(x.head) - y.at.distanceTo(y.head)) < 1e-4, 'the same distance from the head joint');
});

await test('A hand reaches a named anchor: met, resting a hand\'s thickness off the surface, with an anchor line in millimetres', async () => {
  const first = sceneOf(['A', 'B']), {built, camera} = await staged(first);
  const head = jointPoint(built.rigs[1], 'head'), hit = pickPixel(first, built.rigs, camera, pixelOf(head, camera), SIZE);
  assert.equal(hit.figure, 'B');
  const scene = anglesWith({b: {brow: hit.anchor}}, [{reach: 'a.leftHand', target: 'b.brow'}]), {report} = solveScene(scene, await buildScene(scene));
  assert.match(report[0], /^1\. reach: a\.leftHand, target: b\.brow: met/, report[0]);
  const line = report.find(each => each.startsWith('anchor 1:'));
  assert.match(line, new RegExp(`^anchor 1: a\\.leftHand to b\\.brow: \\d+ mm from the surface point \\(rests ${REACH_REST * 1000} mm off it\\), \\d+ mm from where it rests, error \\[-?\\d+, -?\\d+, -?\\d+\\] mm: met \\(within 20 mm\\)$`), line);
  assert.throws(() => anglesWith({b: {brow: hit.anchor}}, [{reach: 'a.leftHand', target: 'b.chin'}]), /b has no point chin/);
});

await test('--inspect tells where an anchor is now; the revision is the same for the same scene and changes with the camera', async () => {
  const first = sceneOf(['A', 'B']), {built, camera} = await staged(first);
  const hit = pickPixel(first, built.rigs, camera, pixelOf(jointPoint(built.rigs[0], 'head'), camera), SIZE);
  const scene = anglesWith({a: {cheek: hit.anchor}}), again = await buildScene(scene);
  const seen = inspectAnchor(scene, again.rigs, camera, SIZE, 0, 'cheek');
  assert.equal(seen.visible, true);
  assert.deepEqual(seen.pixel, hit.pixel);
  assert.throws(() => inspectAnchor(scene, again.rigs, camera, SIZE, 0, 'chin'), /no such anchor/);
  const moved = sceneCamera({...scene.camera, position: [0.5, 1.2, 5]}, ...SIZE);
  assert.equal(revisionOf('scene', camera, SIZE, again.rigs), revisionOf('scene', camera, SIZE, again.rigs));
  assert.notEqual(revisionOf('scene', camera, SIZE, again.rigs), revisionOf('scene', moved, SIZE, again.rigs));
});

await test('The command-line words: --pick x,y with --only, --inspect figure.anchor, --revision; mistakes say what to write', () => {
  assert.deepEqual(pickWords(['s.yaml', 'out', '--pick', '634,287', '--only', 'angel', '--revision', 'r1']), {pick: [634, 287], only: 'angel', inspect: null, revision: 'r1', rest: ['s.yaml', 'out']});
  assert.deepEqual(pickWords(['s.yaml', '--strict']).rest, ['s.yaml', '--strict']);
  assert.throws(() => pickWords(['--pick', '634']), /--pick takes x,y/);
  assert.throws(() => pickWords(['--inspect', 'angel']), /--inspect takes <figure>\.<anchor>/);
  assert.throws(() => pickWords(['--only', 'angel']), /--only goes with --pick/);
  assert.throws(() => pickWords(['--pick', '1,2', '--inspect', 'a.b']), /not both/);
});
