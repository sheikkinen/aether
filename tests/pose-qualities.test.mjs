// Pose qualities and the Golgotha follow-ups (B-21, game-engine docs/2026-12-23-plan-aether-pose-qualities.md): the
// collision check on turned props, the size rule for props with contact points, the qualities sag, twist, arch and
// slump, the readability warning at a shot, and the hill prop. The figure is the Angel's mannequin and the cross a fake
// one written as glTF, so no model file is needed.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readGltf} from '../dist/import/gltf.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {setScenePropFile} from '../dist/scene-props.js';
import {solveScene} from '../dist/constraints/solve.js';
import {figurePoint, jointPoint} from '../dist/constraints/points.js';
import {boxesGltf} from './prop-fixtures.mjs';
import {readabilityLines} from '../dist/constraints/readable.js';
import {applyShot} from '../dist/camera/frame.js';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

await setScenePropFile('cross', await readGltf(boxesGltf([[-0.1, 0.1, 0, 2.6, -0.2, -0.04], [-0.75, 0.75, 1.9, 2.1, -0.18, -0.04], [-0.15, 0.15, 0.26, 0.3, -0.04, 0.2]])));

const POINTS = {leftNail: {at: [0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]}, rightNail: {at: [-0.6, 2.0, 0.015], kind: 'pin', facing: [0, 0, 1]},
  feetNail: {at: [0, 0.405, 0.02], kind: 'pin', facing: [0, 0, 1]}, footrest: {at: [0, 0.3, 0.08], kind: 'rest', facing: [0, 1, 0]}};
export const HUNG = [{attach: 'christ.leftWrist', to: 'prop:cross.leftNail'}, {attach: 'christ.rightWrist', to: 'prop:cross.rightNail'},
  {attach: ['christ.leftAnkle', 'christ.rightAnkle'], to: 'prop:cross.feetNail'}, {attach: ['christ.leftSole', 'christ.rightSole'], to: 'prop:cross.footrest'}];

/** A scene of the Angel named Christ before the fake cross, turned `turn` degrees, with these constraints. */
function crossScene(constraints = HUNG, {turn = 0, size = 1, extra = {}} = {}) {
  const scene = newScene('standing');
  scene.figures = [{...poseFigure('standing', 'angel', [0.3, 0.8]), name: 'Christ'}];
  scene.props = [{model: 'cross', position: [0, 0, 0], turn, size, points: POINTS}];
  scene.camera = {position: [0, 1.4, 5], target: [0, 1.3, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, ...extra, constraints}, () => true);
}

async function solved(scene) {
  const built = await buildScene(scene);
  return {...solveScene(scene, built), built};
}

await test('A cross turned 22 degrees with the body clear of the wood reports clear, as it does unturned', async () => {
  for (const turn of [0, 22, -22, 45]) {
    const {report, missed} = await solved(crossScene(HUNG, {turn}));
    assert.equal(missed, 0, report.join('\n'));
    const collision = report.find(line => line.startsWith('collision:'));   // 978-R1-05: the crossed feet's own skin line may follow
    assert.match(collision, /^collision: Christ and cross: (clear|touches the prop near \w+ \(\d\.\d cm\))$/, `turn ${turn}: ${collision}`);
  }
});

await test('A prop with contact points refuses a size other than 1, naming the prop and why; a plain prop still scales', () => {
  assert.throws(() => crossScene([], {size: 1.1}), /Prop 1 \(cross\): size must be 1: contact points do not scale with the body/);
  assert.ok(crossScene([], {size: 1}), 'size 1 is fine');
  const scene = newScene('standing');
  scene.props = [{model: 'triceratops', position: [0, 0, 0], turn: 0, size: 1.5}];
  assert.ok(readScene(scene, () => true), 'the triceratops has plain points only: it scales');
});

const turnOf = (rig, joint) => rig.joints[joint].getWorldQuaternion(new T.Quaternion());
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** The angle of an arm above the horizontal, shoulder to wrist, degrees. */
function armAngle(rig, side) {
  const arm = jointPoint(rig, 'wrist' + side).sub(jointPoint(rig, 'shoulder' + side));
  return Math.atan2(arm.y, Math.hypot(arm.x, arm.z)) * 180 / Math.PI;
}

await test('sag on a hung body: every attach stays met, the knees bend and the arms rise toward a V as the strength grows', async () => {
  const runs = [];
  for (const strength of [null, 0.5, 1]) {
    const scene = crossScene(strength === null ? HUNG : [...HUNG, {sag: 'christ', strength}]);
    const {report, missed, built} = await solved(scene), rig = built.rigs[0];
    assert.equal(missed, 0, report.join('\n'));
    runs.push({knee: scene.figures[0].joints.kneeL[0], arm: armAngle(rig, 'L'), root: jointPoint(rig, 'root').y, head: scene.figures[0].joints.head[0]});
  }
  for (let i = 1; i < runs.length; i++) {
    assert.ok(runs[i].knee > runs[i - 1].knee, `knees ${runs.map(r => r.knee.toFixed(1))}`);
    assert.ok(runs[i].arm > runs[i - 1].arm, `arms ${runs.map(r => r.arm.toFixed(1))}`);
    assert.ok(runs[i].root < runs[i - 1].root, `root ${runs.map(r => r.root.toFixed(3))}`);
  }
  assert.ok(runs[2].head >= 20, 'the head drops');
});

await test('sag on a free body bends its knees and hips and keeps its soles on the floor', async () => {
  const scene = readScene({...crossScene([]), props: undefined, constraints: [{sag: 'christ', strength: 0.8}, {on_ground: 'christ'}]}, () => true);
  delete scene.props;
  const {report, missed, built} = await solved(scene), rig = built.rigs[0];
  assert.equal(missed, 0, report.join('\n'));
  assert.ok(scene.figures[0].joints.kneeL[0] >= 24 && scene.figures[0].joints.hipL[0] < -10, JSON.stringify(scene.figures[0].joints));
  assert.ok(Math.abs(figurePoint(rig, 'leftSole').y) < 0.03, `sole at ${figurePoint(rig, 'leftSole').y}`);
});

await test('twist turns the chest against the hips to the named side; on a hung body every attach stays met', async () => {
  for (const side of ['left', 'right']) {
    const scene = crossScene([...HUNG, {twist: 'christ', side, strength: 0.6}]);
    const {report, missed, built} = await solved(scene), rig = built.rigs[0];
    assert.equal(missed, 0, report.join('\n'));
    const chest = V(0, 0, 1).applyQuaternion(turnOf(rig, 'chest')), hips = V(0, 0, 1).applyQuaternion(turnOf(rig, 'root'));
    const turn = Math.atan2(chest.x, chest.z) - Math.atan2(hips.x, hips.z);
    assert.ok(side === 'left' ? turn > 0.4 : turn < -0.4, `${side}: ${turn}`);   // the figure's left is +X as it faces +Z
  }
});

await test('arch bends the back backward and slump folds it forward against the hips; both keep a hung body\'s attaches met', async () => {
  const lean = async quality => {
    const scene = crossScene([...HUNG, {[quality]: 'christ', strength: 0.7}]);
    const {report, missed, built} = await solved(scene), rig = built.rigs[0];
    assert.equal(missed, 0, report.join('\n'));
    return V(0, 1, 0).applyQuaternion(turnOf(rig, 'root').invert().multiply(turnOf(rig, 'chest'))).z;   // the chest's up, in the pelvis's frame: forward (+) or back (-)
  };
  assert.ok(await lean('arch') < -0.2, 'arch leans the chest back');
  assert.ok(await lean('slump') > 0.2, 'slump folds the chest forward');
});

await test('A quality names one figure, a strength 0-1 and for twist a side; a figure takes each once and not arch with slump', () => {
  const refused = (constraints, pattern) => assert.throws(() => crossScene(constraints), pattern);
  refused([{sag: 'christ', strength: 1.5}], /strength must be 0-1/);
  refused([{twist: 'christ', strength: 0.5}], /twist needs side/);
  refused([{twist: 'christ', strength: 0.5, side: 'up'}], /side must be left or right/);
  refused([{sag: 'prop:cross', strength: 0.5}], /only a figure takes sag/);
  refused([{arch: 'christ', strength: 0.5}, {slump: 'christ', strength: 0.5}], /cannot both arch and slump/);
  refused([{sag: 'christ', strength: 0.5}, {sag: 'christ', strength: 0.2}], /already has a sag/);
  assert.ok(crossScene([{sag: 'christ', strength: 0.5}, {twist: 'christ', side: 'left', strength: 0.5}, {arch: 'christ', strength: 0.3}]));
});

await test('sag with a side: the knees fall to that side, readable from the front, and every attach stays met', async () => {
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1, scene = crossScene([...HUNG, {sag: 'christ', strength: 1, side}]);
    const {report, missed, built} = await solved(scene), rig = built.rigs[0];
    assert.equal(missed, 0, report.join('\n'));
    const knees = (jointPoint(rig, 'kneeL').x + jointPoint(rig, 'kneeR').x) / 2, hips = jointPoint(rig, 'root').x;
    const shoulders = (jointPoint(rig, 'shoulderL').x + jointPoint(rig, 'shoulderR').x) / 2;   // the cross stands at x 0, the body faces +Z: its left is +X
    assert.ok(sign * knees > 0.1, `${side}: knees at x ${knees.toFixed(3)}`);
    assert.ok(Math.abs(hips) < 0.02 && Math.abs(shoulders) < 0.02, `${side}: the body stays centred on the upright (${hips}, ${shoulders})`);
  }
});

await test('Readable at this shot: a move under 1.5 % of the frame height warns, naming the figure, the size in px and the shot', () => {
  const state = {resolution: [1536, 1024], figures: [{name: 'gestas'}],
    camera: {position: [0, 1.5, 12], target: [0, 1.5, 0], fov: 40, projection: 'perspective', shot: {size: 'wide'}}};
  const look = {kind: 'look_at', who: {kind: 'figure', index: 0}}, twist = {kind: 'twist', who: {kind: 'figure', index: 0}};
  const small = [V(0, 1.7, 0)], moved = (dx, c) => ({c, before: small, after: [V(dx, 1.7, 0)]});
  const lines = readabilityLines(state, [moved(0.05, look), moved(0.6, twist)]);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /^readable: gestas look_at: turn reads as \d px at wide shot \(under 15.4 px\); use a closer shot or a stronger turn$/);
  assert.deepEqual(readabilityLines({...state, camera: {...state.camera, position: [0, 1.5, 1.5]}}, [moved(0.05, look)]), [], 'close in, the same turn shows');
  assert.deepEqual(readabilityLines({...state, camera: {...state.camera, shot: undefined}}, [moved(0.05, look)]), [], 'no shot, no warning');
});

await test('A solve keeps what each look and quality moved; a wide shot of a small turn warns in the report', async () => {
  const scene = crossScene([...HUNG, {look_at: 'christ', target: [0.4, 2.6, 3]}, {sag: 'christ', strength: 1, side: 'left'}], {extra: {camera: {shot: 'extreme wide, on christ'}}});
  const built = await buildScene(scene), {moves} = solveScene(scene, built);
  assert.deepEqual(moves.map(m => m.c.kind), ['sag', 'look_at'], 'qualities are met before the looks');
  applyShot(scene, built);
  const lines = readabilityLines(scene, moves);
  assert.ok(lines.some(line => /^readable: Christ look_at: turn reads as \d+ px at extreme wide shot/.test(line)), lines.join('\n'));
});

await test('The hill is terrain: on_ground stands a figure and a cross on its surface where it lies under them, and on the floor beyond it', async () => {
  await setScenePropFile('hill', await readGltf(boxesGltf([[-2, 2, 0, 0.6, -2, 2], [-1, 1, 0.6, 1.2, -1, 1]])));   // a stepped mound: 1.2 m in the middle, 0.6 m around it
  const scene = crossScene([{on_ground: 'prop:cross'}, ...HUNG, {on_ground: 'figure2', feet: 'both'}, {on_ground: 'figure3'}],
    {extra: {figures: [{...poseFigure('standing', 'angel', [0, 0]), name: 'Christ'}, {...poseFigure('standing', 'angel', [1.5, 0]), name: 'John'},
      {...poseFigure('standing', 'angel', [3, 0]), name: 'Far'}]}});
  scene.props = [{model: 'hill', position: [0, 0, 0], turn: 0, size: 1}, {model: 'cross', position: [0, 0, 0.2], turn: 0, size: 1, points: POINTS}];
  scene.constraints = scene.constraints.map(c => JSON.parse(JSON.stringify(c).replaceAll('prop:cross', 'prop2')));
  const ready = readScene(scene, () => true), {report, missed, built} = await solved(ready);
  assert.equal(missed, 0, report.join('\n'));
  const lowest = index => new T.Box3().setFromObject(built.props[index].actor).min.y;
  assert.ok(Math.abs(lowest(1) - 1.2) < 0.02, `the cross stands on the crest: ${lowest(1)}`);
  assert.ok(jointPoint(built.rigs[0], 'root').y > 2.2, 'the body on the cross is lifted with it');
  assert.ok(Math.abs(figurePoint(built.rigs[1], 'leftFoot').y - 0.6) < 0.03, `John stands on the lower step: ${figurePoint(built.rigs[1], 'leftFoot').y}`);
  assert.ok(Math.abs(figurePoint(built.rigs[2], 'leftFoot').y) < 0.03, 'beyond the hill the floor');
});
