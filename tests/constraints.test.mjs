// Constraints and IK (B-18, game-engine docs/2026-12-23-plan-aether-constraints-ik.md): the scene's `constraints:`
// read and checked, measured into `constraint_report:`, and solved into joints, positions and turns. The figures here
// are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {aimTurn, hingeAngle, limbEnd} from '../dist/constraints/two-bone.js';
import {clampJoint, HUMAN_LIMITS} from '../dist/joint-limits.js';
import {reportScene, solveScene, solveWorld} from '../dist/constraints/solve.js';
import {figurePoint} from '../dist/constraints/points.js';
import {MAX_CONSTRAINTS} from '../dist/constraints/refs.js';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** A scene of the Angel's mannequins named after `names`, each at x = 0.8 k, with these constraints. */
function sceneOf(names, constraints = []) {
  const scene = newScene('standing');
  scene.figures = names.map((name, k) => ({...poseFigure('standing', 'angel', [0.8 * k, 0]), name}));
  scene.camera = {position: [0, 1.2, 5], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, constraints}, () => true);
}

/** Solve a scene's constraints on freshly built rigs: the report, the count missed, and the world. */
async function solved(scene) {
  const built = await buildScene(scene);
  const result = solveScene(scene, built);
  return {...result, world: solveWorld(scene, built), built};
}

const missedLines = report => report.filter(line => line.includes('MISSED'));

await test('A scene keeps its constraints through Export and Import, and a bad one is refused with the reason', () => {
  const scene = sceneOf(['Conan', 'Octavia'], [{on_ground: 'conan'}, {reach: 'conan.rightHand', target: 'octavia.leftShoulder'}]);
  assert.equal(scene.constraints.length, 2);
  const again = readScene(load(dump({...scene, constraint_report: ['1. on_ground: conan: met (0.0 cm)']})), () => true);
  assert.deepEqual(again.constraints, scene.constraints);
  assert.deepEqual(again.constraint_report, ['1. on_ground: conan: met (0.0 cm)']);
  const refused = (constraints, pattern) => assert.throws(() => sceneOf(['Conan', 'Octavia'], constraints), pattern);
  refused([{hover: 'conan'}], /name one kind/);
  refused([{on_ground: 'thuvia'}], /no figure, animal or prop called thuvia/);
  refused([{reach: 'conan.leftShoulder', target: [0, 1, 0]}], /reach moves a hand or foot/);
  refused([{reach: 'conan.rightHand', target: 'octavia.tail'}], /octavia has no point tail/);
  refused([{distance: ['conan', 'octavia']}], /distance needs metres/);
  refused([{face: 'conan', toward: 'octavia', speed: 3}], /face takes no speed/);
  refused([{pose: 'conan', base: 'cartwheel'}], /base must be rest or one of/);
  refused(Array.from({length: MAX_CONSTRAINTS + 1}, () => ({on_ground: 'conan'})), /at most 32/);
  assert.ok(sceneOf(['A'], [{on_ground: 'figure1'}, {on_ground: 'angel'}]), 'figure1 and a character named once also work');
});

await test('The two-bone solve reaches a point exactly and keeps the hinge in its range', () => {
  const u = V(0, -0.285, 0), f = V(0, -0.32, 0.01);
  for (const d of [0.2, 0.35, 0.5, 0.59]) {
    const theta = hingeAngle(u, f, d, [-155 * Math.PI / 180, 0]);
    assert.ok(theta <= 1e-9 && theta >= -155 * Math.PI / 180, 'a forward bend only');
    assert.ok(Math.abs(limbEnd(u, f, theta).length() - d) < 1e-9);
  }
  const far = hingeAngle(u, f, 2, [-155 * Math.PI / 180, 0]);
  assert.ok(Math.abs(limbEnd(u, f, far).length() - u.length() - f.length()) < 1e-3, 'out of reach: straight out');
  const turn = aimTurn(V(0, -1, 0), V(1, 1, 0), V(0, -0.5, 0.2), V(0, 0, -1));
  assert.ok(V(0, -1, 0).applyQuaternion(turn).angleTo(V(1, 1, 0)) < 1e-9, 'aimed');
  assert.ok(V(0, -0.5, 0.2).applyQuaternion(turn).z < 0, 'the middle leans to the pole');
});

await test('Joint limits clamp what a solve writes and say so', () => {
  assert.deepEqual(clampJoint(HUMAN_LIMITS, 'elbowL', [30, 5, 9]), {angles: [0, 5, 0], clamped: true});
  assert.deepEqual(clampJoint(HUMAN_LIMITS, 'kneeR', [90, 0, 0]), {angles: [90, 0, 0], clamped: false});
  assert.deepEqual(clampJoint(HUMAN_LIMITS, 'shoulderR', [0, 0, 120]).angles, [0, 0, 50], 'the right arm mirrors the left');
  assert.equal(clampJoint(HUMAN_LIMITS, 'ankleL', [99, 0, 0]).clamped, false, 'a joint without a row is never cut');
});

await test('A hand reaches points around the body within 1 cm, and an elbow never bends backwards', async () => {
  const targets = [[0.3, 1.2, 0.4], [-0.2, 1.4, 0.3], [0.45, 1.05, 0.2], [0.1, 1.6, 0.35], [0.35, 1.0, 0.05], [0, 1.25, 0.5]];
  for (const [k, target] of targets.entries()) {
    const scene = sceneOf(['Conan'], [{reach: 'conan.leftHand', target}]);
    const {report, missed, built} = await solved(scene);
    assert.equal(missed, 0, `target ${k}: ${report}`);
    assert.ok(figurePoint(built.rigs[0], 'leftHand').distanceTo(V(...target)) < 0.01);
    const [x, y, z] = scene.figures[0].joints.elbowL;
    assert.ok(x <= 0 && x >= -155 && y === 0 && z === 0, `elbow ${x} ${y} ${z}`);
  }
});

await test('A foot reaches a raised point and the knee bends forward', async () => {
  const scene = sceneOf(['Conan'], [{reach: 'conan.rightFoot', target: [-0.1, 0.45, 0.45]}]);
  const {missed, built} = await solved(scene);
  assert.equal(missed, 0);
  assert.ok(scene.figures[0].joints.kneeR[0] > 0, 'the knee bends the shin back');
  const knee = built.rigs[0].joints.kneeR.getWorldPosition(V()), hip = built.rigs[0].joints.hipR.getWorldPosition(V());
  assert.ok(knee.z > hip.z, 'the knee points forward');
});

await test('A point out of reach is reported missed by how far, never met silently', async () => {
  const scene = sceneOf(['Conan'], [{reach: 'conan.rightHand', target: [-0.2, 1.3, 1.5]}]);
  const {report, missed} = await solved(scene);
  assert.equal(missed, 1);
  const cm = Number(/MISSED by ([\d.]+) cm/.exec(report[0])[1]);
  assert.ok(cm > 80 && cm < 110, report[0]);
});

await test('Placement: on the ground, apart, left of as the camera sees it, and facing', async () => {
  const scene = sceneOf(['Conan', 'Octavia'], [
    {on_ground: 'conan'}, {on_ground: 'octavia', feet: 'both'}, {distance: ['conan', 'octavia'], metres: 1.2},
    {left_of: ['octavia', 'conan'], from: 'camera'}, {face: 'conan', toward: 'octavia'}, {face: 'octavia', toward: 'conan'}]);
  scene.figures[0].position[1] = 1.4;
  const {report, missed, built} = await solved(scene);
  assert.equal(missed, 0, report.join('\n'));
  const [conan, octavia] = scene.figures;
  assert.ok(Math.abs(Math.hypot(conan.position[0] - octavia.position[0], conan.position[2] - octavia.position[2]) - 1.2) < 0.02);
  assert.ok(octavia.position[0] < conan.position[0], 'mirrored to the left, the distance kept');
  assert.ok(Math.abs(conan.joints.root[1] + 90) < 1 && Math.abs(octavia.joints.root[1] - 90) < 1, `turned ${conan.joints.root} ${octavia.joints.root}`);
  for (const rig of built.rigs) assert.ok(Math.abs(new T.Box3().setFromObject(rig.actor).min.y) < 0.02);
});

await test('A head looks at a point with the neck and head only', async () => {
  const scene = sceneOf(['Kali', 'Nefertiti'], [{look_at: 'kali', target: [0.6, 2.2, 1]}]);
  const before = structuredClone(scene.figures[0].joints);
  const {missed} = await solved(scene);
  assert.equal(missed, 0);
  const changed = Object.keys(before).filter(id => JSON.stringify(before[id]) !== JSON.stringify(scene.figures[0].joints[id]));
  assert.deepEqual(changed.sort(), ['head', 'neck']);
});

await test('Two hands meet at a point in front of the chest: praying hands', async () => {
  const scene = sceneOf(['Kali'], [{pose: 'kali', base: 'kneeling'}, {on_ground: 'kali'},
    {contact: ['kali.leftHand', 'kali.rightHand'], at: 'kali.chest', offset: [0, 0, 0.18]}]);
  const {report, missed, built} = await solved(scene);
  assert.equal(missed, 0, report.join('\n'));
  const [left, right] = ['leftHand', 'rightHand'].map(hand => figurePoint(built.rigs[0], hand));
  assert.ok(left.distanceTo(right) < 0.05 && left.z > 0.15, 'together and in front');
  const turn = side => built.rigs[0].joints['wrist' + side].getWorldQuaternion(new T.Quaternion());
  assert.ok(V(0, 0, 1).applyQuaternion(turn('L')).dot(right.clone().sub(left).normalize()) > 0.7, 'the left palm faces the right hand');
  assert.ok(V(0, -1, 0).applyQuaternion(turn('R')).y > 0.5, 'fingers up');
  assert.deepEqual(scene.figures[0].joints.kneeL, [86, 0, 0], 'the base pose kneels');
});

await test('The first constraint in file order wins; the later one is reported', async () => {
  const scene = sceneOf(['Conan'], [{reach: 'conan.leftHand', target: [0.3, 1.2, 0.4]}, {reach: 'conan.leftHand', target: [0.5, 0.6, 0.1]}]);
  const {report} = await solved(scene);
  assert.match(report[0], /met/);
  assert.match(report[1], /MISSED/);
});

await test('The same file solves to the same joints every time, and a solved file measures met with no solve', async () => {
  const constraints = [{pose: 'conan', base: 'standing'}, {on_ground: 'conan'}, {distance: ['conan', 'octavia'], metres: 0.6},
    {face: 'conan', toward: 'octavia'}, {reach: 'conan.rightHand', target: 'octavia.leftShoulder'}, {look_at: 'conan', target: 'octavia.head'}];
  const once = sceneOf(['Conan', 'Octavia'], constraints), twice = sceneOf(['Conan', 'Octavia'], constraints);
  await solved(once);
  await solved(twice);
  assert.deepEqual(once.figures, twice.figures);
  const replay = readScene(load(dump(once)), () => true), built = await buildScene(replay);
  assert.deepEqual(reportScene(replay, built).report, once.constraint_report.filter(line => !line.startsWith('skin:')));   // B-37: the skin lines judge a solve
});
