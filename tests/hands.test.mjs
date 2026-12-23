// Hands and holding (B-25, game-engine docs/2026-12-23-plan-aether-hands-and-holding.md): elbow, knee and palm words on
// reach and contact. The figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {solveScene} from '../dist/constraints/solve.js';
import {jointPoint} from '../dist/constraints/points.js';
import {palmNormal} from '../dist/constraints/hands.js';
import {clampJoint, HUMAN_LIMITS} from '../dist/joint-limits.js';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** A scene of the Angel's mannequins named after `names`, each at x = 0.8 k, with these constraints. */
export function sceneOf(names, constraints = []) {
  const scene = newScene('standing');
  scene.figures = names.map((name, k) => ({...poseFigure('standing', 'angel', [0.8 * k, 0]), name}));
  scene.camera = {position: [0, 1.2, 5], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, constraints}, () => true);
}

/** Solve a scene on freshly built rigs: the report and the rigs. */
async function solved(scene) {
  const built = await buildScene(scene);
  return {...solveScene(scene, built), rigs: built.rigs};
}

/** Where a figure's elbow sits off the line from its shoulder to its wrist, in the world, as a unit direction. */
function elbowLean(rig, side) {
  const shoulder = jointPoint(rig, 'shoulder' + side), wrist = jointPoint(rig, 'wrist' + side), elbow = jointPoint(rig, 'elbow' + side);
  const axis = wrist.clone().sub(shoulder).normalize(), off = elbow.clone().sub(shoulder);
  return off.sub(axis.multiplyScalar(off.dot(axis))).normalize();
}

await test('elbow: down, out and up lean the elbow that way, the hand still at its target', async () => {
  const target = [0.35, 1.25, 0.35];
  for (const [word, axis, sign] of [['down', 'y', -1], ['out', 'x', 1], ['up', 'y', 1]]) {
    const {report, rigs} = await solved(sceneOf(['A'], [{reach: 'a.leftHand', target, elbow: word}]));
    assert.match(report[0], /met/, word + ': ' + report[0]);
    assert.ok(elbowLean(rigs[0], 'L')[axis] * sign > 0.5, `elbow ${word} leans ${axis} ${sign}: ${elbowLean(rigs[0], 'L').toArray()}`);
  }
});

await test('Without a word the lean and the joints are as before; knee: out turns a raised knee out', async () => {
  const plain = await solved(sceneOf(['A'], [{reach: 'a.rightFoot', target: [-0.15, 0.45, 0.35]}]));
  const out = await solved(sceneOf(['A'], [{reach: 'a.rightFoot', target: [-0.15, 0.45, 0.35], knee: 'out'}]));
  assert.match(out.report[0], /met/, out.report[0]);
  const kneeX = rig => jointPoint(rig, 'kneeR').x - jointPoint(rig, 'hipR').x;
  assert.ok(kneeX(out.rigs[0]) < kneeX(plain.rigs[0]) - 0.05, 'the right knee goes to the figure\'s right (-x)');
});

await test('palm: down, up and toward a point turn the palm within 20°, and the report gives its angle', async () => {
  for (const [palm, want] of [['down', V(0, -1, 0)], ['up', V(0, 1, 0)], [{toward: 'b.head'}, null]]) {
    const scene = sceneOf(['A', 'B'], [{reach: 'a.leftHand', target: [0.3, 1.2, 0.35], palm}]);
    const {report, rigs} = await solved(scene);
    assert.match(report[0], /met \(\d+\.\d cm, palm \d+°\)/, report[0]);
    const wanted = want ?? jointPoint(rigs[1], 'head').sub(jointPoint(rigs[0], 'wristL')).normalize();
    assert.ok(palmNormal(rigs[0], 'L').angleTo(wanted) * 180 / Math.PI <= 20);
  }
});

await test('A palm the wrist cannot turn to is reported missed by its angle, never forced past the limits', async () => {
  const scene = sceneOf(['A'], [{reach: 'a.leftHand', target: [0.2, 1.5, 0.3], palm: 'forward'}]);
  const {report} = await solved(scene);
  assert.match(report[0], /MISSED by palm \d+° off \(\d+\.\d cm\)/, report[0]);
  for (const joint of ['shoulderL', 'elbowL', 'wristL']) {
    assert.deepEqual(clampJoint(HUMAN_LIMITS, joint, scene.figures[0].joints[joint]).clamped, false, joint + ' within its limits');
  }
});

await test('Hand words are checked: a known word, on a limb that moves, palm on a hand', () => {
  const refused = (constraint, pattern) => assert.throws(() => sceneOf(['A', 'B'], [constraint]), pattern);
  refused({reach: 'a.leftHand', target: [0, 1, 0], elbow: 'sideways'}, /elbow is one of out, in, up, down, forward, back/);
  refused({reach: 'a.leftFoot', target: [0, 0.3, 0.3], elbow: 'out'}, /elbow needs a hand or wrist/);
  refused({reach: 'a.leftHand', target: [0, 1, 0], knee: 'out'}, /knee needs a foot or ankle/);
  refused({reach: 'a.leftFoot', target: [0, 0.3, 0.3], palm: 'up'}, /palm needs a hand or wrist/);
  refused({reach: 'a.leftHand', target: [0, 1, 0], palm: {at: 'b'}}, /palm is one of/);
  assert.ok(sceneOf(['A', 'B'], [{contact: ['a.leftHand', 'b.rightHand'], elbow: 'down', palm: {toward: 'b.chest'}}]));
});
