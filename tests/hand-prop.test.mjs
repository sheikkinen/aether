// The hand prop (B-26): a hand with fingers on any figure's wrist. CI has no models, so a small body is made from the
// hand bones in tests/hand-bones.json (Nefertiti's right hand under a forearm bone, one triangle per bone), cut by
// tools/cut-hand.mjs, written and read back as the released model would be.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import {cutHand, handFiles} from '../tools/cut-hand.mjs';
import {readModel} from '../dist/skinned.js';
import {HAND_FILES, hasHandModel, setHandModel} from '../dist/hand-prop.js';
import {readProps} from '../dist/props.js';
import {gripLines} from '../dist/grips.js';
import {buildScene} from '../dist/build-scene.js';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {sceneOf} from './hand-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const HAND_BONES = JSON.parse(readFileSync(new URL('./hand-bones.json', import.meta.url), 'utf8')).human;

/** A body of a forearm and Nefertiti's right hand: one small triangle on each bone, one on the forearm (cut away). */
function smallBody() {
  const right = HAND_BONES.findIndex(bone => bone.name === 'Hand.R'), from = new Map();
  const bones = [{name: 'Forearm.R', parent: -1, head: [-0.33, 1.17, -0.01]}];
  HAND_BONES.forEach((bone, i) => {
    if (i < right) return;
    from.set(i, bones.length);
    bones.push({...bone, parent: i === right ? 0 : from.get(bone.parent)});
  });
  const position = [], skinIndex = [], skinWeight = [], index = [];
  bones.forEach((bone, b) => [[0, 0, 0], [0.004, 0, 0], [0, 0.004, 0]].forEach(([x, y, z], k) => {
    position.push(bone.head[0] + x, bone.head[1] + y, bone.head[2] + z);
    skinIndex.push(b, 0, 0, 0); skinWeight.push(1, 0, 0, 0); index.push(b * 3 + k);
  }));
  const n = position.length / 3, arrays = {position: new Float32Array(position), normal: new Float32Array(n * 3).fill(0.5),
    skinIndex: new Uint16Array(skinIndex), skinWeight: new Float32Array(skinWeight), index: new Uint32Array(index)};
  return {bones, arrays};
}

const hand = cutHand(smallBody()), files = handFiles(hand), info = JSON.parse(files.json);
setHandModel({...readModel(info, files.bin.buffer.slice(files.bin.byteOffset, files.bin.byteOffset + files.bin.byteLength)), side: info.side, forearm: info.forearm});

await test('The cut keeps the hand bones from the hand down (root first) and only the triangles wholly on them', () => {
  assert.equal(hand.bones.length, 20);
  assert.equal(hand.bones[0].parent, -1);
  assert.deepEqual(hand.bones[0].head, [0, 0, 0]);
  assert.equal(info.triangles, 20, 'the forearm triangle is cut away');
  assert.ok(info.forearm > 0.2 && info.forearm < 0.3);
});

await test('hand takes a wrist joint and a scale only', () => {
  assert.deepEqual(readProps([{prop: 'hand', joint: 'wristL', scale: 1.1}], 'A'), [{prop: 'hand', joint: 'wristL', scale: 1.1}]);
  assert.ok(readProps([{prop: 'hand', joint: 'wrist2R'}], 'A'));
  assert.throws(() => readProps([{prop: 'hand', joint: 'elbowL'}], 'A'), /a hand takes a wrist joint/);
  assert.throws(() => readProps([{prop: 'hand', offset: [0, 0, 0]}], 'A'), /a hand takes a wrist joint/);
});

await test('On a mannequin the prop hides its own hand, shows a hand per wrist and lets a grip show', async () => {
  const scene = sceneOf(['A'], []);
  scene.figures[0] = {...scene.figures[0], hands: {right: 'fist', left: 'point'}, props: readProps([{prop: 'hand', joint: 'wristR'}, {prop: 'hand', joint: 'wristL'}], 'A')};
  const {rigs: [rig]} = await buildScene(scene);
  for (const side of ['L', 'R']) assert.ok(rig.joints['wrist' + side].children.filter(part => part.isMesh).every(part => !part.visible), `own ${side} hand hidden`);
  const meshes = [];
  rig.actor.traverse(node => { if (node.userData.handProp) meshes.push(node.userData.handProp); });
  assert.deepEqual(meshes.sort(), ['L', 'R']);
  assert.deepEqual(rig.fingerHands.sort(), ['L', 'R']);
  assert.deepEqual(gripLines(scene.figures, [rig]), []);
});

await test('The hand stands on the wrist, fingers away from the elbow, and a fist curls the fingers in', async () => {
  const tips = async grip => {
    const scene = sceneOf(['A'], []);
    scene.figures[0] = {...scene.figures[0], hands: grip, props: [{prop: 'hand', joint: 'wristR'}]};
    const {rigs: [rig]} = await buildScene(scene);
    const mesh = rig.actor.getObjectByName('Hand prop'), bones = mesh.skeleton.bones, wrist = rig.joints.wristR.getWorldPosition(new T.Vector3());
    const elbow = rig.joints.elbowR.getWorldPosition(new T.Vector3()), root = bones[0].getWorldPosition(new T.Vector3());
    const tip = bones.at(-1).getWorldPosition(new T.Vector3());
    return {root: root.distanceTo(wrist), along: tip.clone().sub(wrist).dot(wrist.clone().sub(elbow).normalize()), reach: tip.distanceTo(wrist)};
  };
  const open = await tips('relaxed'), fist = await tips('fist');
  assert.ok(open.root < 0.005, 'the hand bone on the wrist');
  assert.ok(open.along > 0.05, 'fingers point on from the forearm');
  assert.ok(fist.reach < open.reach - 0.02, `a fist pulls the last finger in (${fist.reach.toFixed(3)} against ${open.reach.toFixed(3)})`);
});

await test('Without the model the prop is skipped with a warning and the grip is not shown', async () => {
  setHandModel(null);
  const scene = sceneOf(['A'], []);
  scene.figures[0] = {...scene.figures[0], hands: 'fist', props: [{prop: 'hand', joint: 'wristR'}]};
  const warnings = [], warn = console.warn;
  console.warn = line => warnings.push(line);
  try {
    const {rigs: [rig]} = await buildScene(scene);
    assert.ok(rig.joints.wristR.children.some(part => part.isMesh && part.visible), 'its own hand stays');
    assert.match(gripLines(scene.figures, [rig])[0], /fist not shown/);
  } finally {
    console.warn = warn;
    setHandModel({...readModel(info, files.bin.buffer.slice(files.bin.byteOffset, files.bin.byteOffset + files.bin.byteLength)), side: info.side, forearm: info.forearm});
  }
  assert.ok(hasHandModel());
  assert.match(warnings.join('\n'), /the hand prop needs models\/hand\.json/);
});

await test('A scene with a hand prop needs the hand model files, and the skin for a textured look', () => {
  const plain = neededFiles(namedModels({figures: [{props: [{prop: 'hand'}]}]}));
  assert.ok(HAND_FILES.every(file => plain.has(file)));
  assert.ok(!plain.has('models/human-skin.png'));
  assert.ok(neededFiles(namedModels({figures: [{look: 'textured', props: [{prop: 'hand'}]}]})).has('models/human-skin.png'));
  assert.ok(!neededFiles(namedModels({figures: [{}]})).has(HAND_FILES[0]));
});
