// B-39: the child, the mermaid and the female centaur. The tail's shape and weights, the legs cut away, the centaur's
// horse posed by its clip under the woman's pose, the scene words (`horse:`, a character's own `heights`), the files a
// scene needs and the pose points a centaur hides. Made-up bodies only (creature-fixtures.mjs): fast, no model files.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readGltf} from '../dist/import/gltf.js';
import {setAnimalFile} from '../dist/animals.js';
import {CHARACTERS, createCharacterRig, registerCharacter} from '../dist/characters.js';
import {posePoints} from '../dist/rig.js';
import {readScene as readWritten} from '../dist/scene.js';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {keypoints} from '../dist/passes.js';
import {withoutLegs} from '../dist/characters/lower-body.js';
import {RING, stationBones, tailArrays, tailCourse} from '../dist/characters/mermaid-tail.js';
import {coatShares, horseEntry, horseOf} from '../dist/characters/centaur.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {smallWoman, tinyHorse} from './creature-fixtures.mjs';

await loadPosesFromDisk();
const woman = smallWoman(), V = (...a) => new T.Vector3(...a);
const STAND = 0.99;
const readScene = written => readWritten(written, () => true);

function check(name, run) {
  run();
  console.log(name, 'PASS');
}

check('The legs are cut away and the bones kept; a height cuts what a tail covers', () => {
  const legless = withoutLegs(woman), triangles = woman.arrays.index.length / 3;
  assert.equal(legless.bones.length, woman.bones.length);
  assert.equal(legless.arrays.index.length / 3, triangles - 4 * 2 * 8);   // two bands of 8 quads on each leg
  assert.equal(withoutLegs(woman, 1.0).arrays.index.length / 3, 2 * 8);   // only the chest band reaches above 1 m
});

check('The tail hangs from both legs, half each, down the chain', () => {
  assert.deepEqual(stationBones(0, 0.5), [['Pelvis', 1]]);
  assert.deepEqual(stationBones(0.5, 0.5).map(([name]) => name), ['Thigh', 'Shin']);
  assert.deepEqual(stationBones(1.2, 0.5), [['Shin', 1]]);
  assert.deepEqual(stationBones(1.7, 0.5).map(([name]) => name), ['Shin', 'Foot']);
  assert.deepEqual(stationBones(2, 0.5), [['Foot', 1]]);
  const names = woman.bones.map(b => b.name), at = name => names.indexOf(name);
  const arrays = tailArrays(woman, at), count = arrays.position.length / 3;
  for (let v = 0; v < count; v++) {
    let sum = 0;
    const share = {L: 0, R: 0};
    for (let k = 0; k < 4; k++) {
      const weight = arrays.skinWeight[v * 4 + k], name = names[arrays.skinIndex[v * 4 + k]];
      sum += weight;
      if (weight && /\.L$/.test(name)) share.L += weight;
      if (weight && /\.R$/.test(name)) share.R += weight;
    }
    assert.ok(Math.abs(sum - 1) < 1e-5, `point ${v} weights sum to ${sum}`);
    assert.ok(Math.abs(share.L - share.R) < 1e-5, `point ${v} hangs from both legs alike`);
  }
});

check('The tail covers the hips, reaches the ankles and lies back along the floor in a fluke', () => {
  const {stations, hips, ankle} = tailCourse(woman), top = stations[0];
  assert.ok(top.width > hips.width && top.depth > hips.depth, 'the top ring is wider than the hips');
  const names = woman.bones.map(b => b.name), arrays = tailArrays(woman, name => Math.max(0, names.indexOf(name)));
  const ys = [], zs = [];
  for (let v = 0; v < arrays.position.length / 3; v++) { ys.push(arrays.position[v * 3 + 1]); zs.push(arrays.position[v * 3 + 2]); }
  assert.ok(Math.min(...ys) > 0, 'nothing under the floor');
  assert.ok(Math.min(...zs) < ankle[2] - 0.25, 'the fluke lies back behind the ankles');
  const last = (stations.length - 1) * RING, tip = arrays.position.length / 3 - 1;
  assert.ok(arrays.position[last * 3 + 2] < arrays.position[tip * 3 + 2], 'the lobes reach past the fluke\'s middle');
});

// The figures built on the made-up woman: the mermaid and the centaur use the Hyborian woman's model, here a stand-in.
registerCharacter(CHARACTERS.mermaid, woman);
registerCharacter(CHARACTERS.centaur, woman);
await setAnimalFile('horse', await readGltf(tinyHorse()));

/** A built rig in a pose: rootY and joints, and for a centaur its horse. */
function posed(character, joints = {}, extra = {}) {
  const rig = createCharacterRig(character);
  rig.apply({rootY: STAND, joints, halo: false, ...extra});
  rig.actor.updateMatrixWorld(true);
  return rig;
}

/** The tail's lowest point and its point furthest back, in the world. */
function tailEnds(rig) {
  const at = V(), points = [];
  for (let v = 0; v < rig.tail.geometry.attributes.position.count; v++) points.push(rig.tail.getVertexPosition(v, at).applyMatrix4(rig.tail.matrixWorld).clone());
  return {low: Math.min(...points.map(p => p.y)), back: Math.min(...points.map(p => p.z)), front: Math.max(...points.map(p => p.z))};
}

check('The mermaid\'s tail bends with her legs\' pose', () => {
  const standing = tailEnds(posed('mermaid')), kneeling = tailEnds(posed('mermaid', {kneeL: [90, 0, 0], kneeR: [90, 0, 0]}));
  assert.ok(standing.low > -0.01, 'standing, the tail is above the floor');
  assert.ok(kneeling.low > standing.low + 0.1, 'bent knees lift the tail\'s end');
  const forward = tailEnds(posed('mermaid', {hipL: [-80, 0, 0], hipR: [-80, 0, 0]}));
  assert.ok(forward.front > standing.front + 0.3, 'the legs raised forward carry the tail forward');
});

check('The centaur rides her horse: on the floor, seated at its neck, pitched with its gait, turned with her root', () => {
  const rig = posed('centaur'), {holder, horse} = rig.centaur;
  assert.equal(holder.parent, rig.actor);
  const box = new T.Box3().setFromObject(holder, true);
  assert.ok(Math.abs(box.min.y) < 0.02, `the hooves stand on the floor (${box.min.y.toFixed(3)})`);
  const neck = horse.nodes.find(node => node.name === 'Neck1');
  assert.ok(neck.children[0].scale.x < 0.01 && neck.scale.x === 1, 'the horse\'s upper neck and head are folded away');
  const root = rig.joints.root.getWorldPosition(V()), seat = neck.getWorldPosition(V());
  assert.ok(root.distanceTo(seat) < 0.2, `her root sits at the horse's neck (${root.distanceTo(seat).toFixed(3)} m)`);
  assert.ok(root.y > seat.y + 0.05, `she sits above the base of the horse's neck (${(root.y - seat.y).toFixed(3)} m)`);
  const pitchOf = r => new T.Euler().setFromQuaternion(r.joints.root.getWorldQuaternion(new T.Quaternion()), 'YXZ').x;
  const galloping = posed('centaur', {}, {horse: {clip: 'Gallop', time: 1}});
  assert.ok(Math.abs(Math.abs(pitchOf(galloping) - pitchOf(rig)) - T.MathUtils.degToRad(20)) < 0.02, 'she pitches as the horse\'s chest does');
  const turned = posed('centaur', {root: [0, 90, 0]});
  const yaw = new T.Euler().setFromQuaternion(turned.centaur.holder.quaternion, 'YXZ').y;
  assert.ok(Math.abs(yaw - Math.PI / 2) < 1e-6, 'the horse turns with her root');
  const leaning = posed('centaur', {root: [30, 0, 0]});
  assert.ok(Math.abs(pitchOf(leaning) - pitchOf(rig)) < 1e-6, 'a runner\'s lean of the root is not hers');
  const lifted = posed('centaur', {}, {rootY: STAND + 0.3});
  assert.ok(Math.abs(lifted.centaur.holder.position.y - 0.3) < 1e-9, 'the root height lifts the whole creature');
});

check('The centaur\'s skin turns to the horse\'s coat from the waist down to the hips', () => {
  const model = {arrays: {position: new Float32Array([0, 1.5, 0, 0, 1.11, 0, 0, 1.0, 0, 0, 0.8, 0])}};
  const shares = coatShares(model, 1.0);
  assert.equal(shares[0], 0, 'her chest keeps its skin');
  assert.ok(shares[1] > 0 && shares[1] < 1, 'her belly is between');
  assert.equal(shares[2], 1, 'her hips are the coat');
  assert.equal(shares[3], 1, 'below the hips, coat');
});

check('The centaur\'s pose points leave out the knees and ankles', () => {
  const rig = posed('centaur'), camera = new T.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(0, 1.2, 6); camera.lookAt(0, 1.2, 0); camera.updateMatrixWorld(true);
  const [points] = keypoints([rig], camera, 512, 512);
  for (const hidden of [9, 10, 12, 13]) assert.equal(points[hidden], null);
  assert.ok(points[0] && points[1], 'the nose and neck are drawn');
  assert.equal(posePoints(rig).length, 18);
});

check('Scene words: a horse only on a centaur, a character\'s own heights, the files it needs', () => {
  const scene = figure => ({version: 2, figures: [{position: [0, STAND, 0], joints: {}, ...figure}]});
  const read = readScene(scene({character: 'centaur', horse: {model: 'horse-white', clip: 'Gallop', time: 0.4, joints: {tail: [10, 0, 0]}}}));
  assert.deepEqual(read.figures[0].horse, {model: 'horse-white', clip: 'Gallop', time: 0.4, joints: {tail: [10, 0, 0]}});
  assert.throws(() => readScene(scene({character: 'mermaid', horse: {clip: 'Gallop'}})), /only a centaur has a horse/);
  assert.throws(() => readScene(scene({character: 'centaur', horse: {model: 'cow'}})), /horse.model must be one of horse, horse-white/);
  assert.throws(() => readScene(scene({character: 'centaur', horse: {time: 99}})), /horse.time/);
  assert.equal(readScene(scene({character: 'child', height: 1.2})).figures[0].height, 1.2);
  assert.throws(() => readScene(scene({character: 'mannequin', height: 1.2})), /1.4 to 2.1/);
  assert.throws(() => readScene(scene({character: 'child', height: 1.8})), /0.9 to 1.6/);
  assert.equal(horseOf({horse: {model: 'horse-white'}}), 'horse-white');
  assert.equal(horseOf({}), 'horse');
  assert.deepEqual(horseEntry('horse', {clip: 'Gallop'}), {model: 'horse', clip: 'Gallop', time: 0, position: [0, 0, 0], turn: 0, size: 1});
  const files = neededFiles(namedModels(scene({character: 'centaur', horse: {model: 'horse-white'}})));
  for (const file of ['models/hyborian-woman.json', 'models/hyborian-woman.bin', 'models/animals/horse-white.glb']) assert.ok(files.has(file), file);
  assert.ok(neededFiles(namedModels(scene({character: 'child'}))).has('models/child.bin'));
});
