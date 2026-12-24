// The genital prop (B-29): a penis and scrotum on any figure's pelvis, its shaft turned by a scene word. CI has no
// models, so a small model is made here with the cut's five bones (tools/cut-genitals.mjs) and one small triangle on
// each, written and read back as the released model would be.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {GENITAL_FILES, GENITAL_POSE_WORDS, buildGenitals, hasGenitalModel, removeGenitals, setGenitalModel} from '../dist/genital-prop.js';
import {BONES} from '../tools/cut-genitals.mjs';
import {modelBytes} from '../tools/glb-to-character.mjs';
import {readProps} from '../dist/props.js';
import {buildScene} from '../dist/build-scene.js';
import {hideableGenitals, readModel} from '../dist/skinned.js';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {sceneOf} from './hand-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** A small genital model: the cut's bones (heads from the pelvis, as the Hyborian man's) with one triangle on each. */
function smallGenitals() {
  const heads = [[0, -0.062, 0.109], [0, -0.072, 0.114], [0, -0.096, 0.127], [0, -0.127, 0.143], [0, -0.077, 0.094]];
  const bones = BONES.map((name, i) => ({name, parent: [-1, 0, 1, 2, 0][i], head: heads[i]}));
  const position = [], skinIndex = [], skinWeight = [], index = [];
  heads.forEach((head, b) => [[0, 0, 0], [0.004, 0, 0], [0, 0.004, 0]].forEach(([x, y, z], k) => {
    position.push(head[0] + x, head[1] + y, head[2] + z);
    skinIndex.push(b, 0, 0, 0); skinWeight.push(1, 0, 0, 0); index.push(b * 3 + k);
  }));
  const n = position.length / 3, arrays = {position: new Float32Array(position), normal: new Float32Array(n * 3).fill(0.5),
    skinIndex: new Uint16Array(skinIndex), skinWeight: new Float32Array(skinWeight), index: new Uint32Array(index)};
  const info = {points: n, triangles: n / 3, uv: false, bones, leg: 0.941, shaft: {length: 0.086}}, bytes = modelBytes(arrays);
  return {...readModel(info, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), leg: info.leg, shaft: info.shaft};
}
setGenitalModel(smallGenitals());

/** A one-figure scene with the prop in `pose`; the built rig and the prop's bones in the world. */
async function withProp(given = {}) {
  const scene = sceneOf(['A'], []);
  scene.figures[0] = {...scene.figures[0], props: readProps([{prop: 'genitals', ...given}], 'A')};
  const {rigs: [rig]} = await buildScene(scene);
  const mesh = rig.actor.getObjectByName('Genital prop');
  return {rig, mesh, at: i => mesh.skeleton.bones[i].getWorldPosition(new T.Vector3())};
}

await test('genitals take the root joint, an offset, a scale and a pose word only', () => {
  assert.deepEqual(readProps([{prop: 'genitals', pose: 'rise', scale: 1.2}], 'A'), [{prop: 'genitals', scale: 1.2, pose: 'rise'}]);
  assert.ok(readProps([{prop: 'genitals', offset: [0, 0.01, 0]}], 'A'));
  assert.throws(() => readProps([{prop: 'genitals', joint: 'chest'}], 'A'), /genitals take the root joint/);
  assert.throws(() => readProps([{prop: 'genitals', turn: [0, 10, 0]}], 'A'), /genitals take the root joint/);
  assert.throws(() => readProps([{prop: 'genitals', pose: 'up'}], 'A'), /pose must be one of hang, lift, rise, curve-left, curve-right/);
  assert.throws(() => readProps([{prop: 'hand', pose: 'rise'}], 'A'), /only genitals take a pose/);
  assert.deepEqual(GENITAL_POSE_WORDS, ['hang', 'lift', 'rise', 'curve-left', 'curve-right']);
});

await test('The prop sits on the pelvis, in front of it, and is sized by the leg', async () => {
  const {rig, at} = await withProp(), root = rig.joints.root.getWorldPosition(new T.Vector3());
  const base = at(0), facing = new T.Vector3(0, 0, 1).applyQuaternion(rig.joints.root.getWorldQuaternion(new T.Quaternion()));
  assert.ok(base.distanceTo(root) < 0.25, `the base near the pelvis (${base.distanceTo(root).toFixed(3)})`);
  assert.ok(base.clone().sub(root).dot(facing) > 0, 'the base in front of the pelvis');
  const big = await withProp({scale: 1.5});
  assert.ok(Math.abs(big.at(3).distanceTo(big.at(1)) / at(3).distanceTo(at(1)) - 1.5) < 0.01, 'scale 1.5 makes the shaft half again as long');
});

await test('The words turn the chain: lift and rise raise the tip, the curves bend it to either side, the base stays', async () => {
  const words = {};
  for (const word of GENITAL_POSE_WORDS) words[word] = await withProp({pose: word});
  const tipHeight = word => words[word].at(3).y - words[word].at(1).y, side = word => words[word].at(3).x - words[word].at(1).x;
  assert.ok(tipHeight('hang') < 0, 'hang: the tip below the root');
  assert.ok(tipHeight('lift') > tipHeight('hang') && tipHeight('lift') < tipHeight('rise'), 'lift between hang and rise');
  assert.ok(tipHeight('rise') > 0, 'rise: the tip above the root');
  assert.ok(Math.sign(side('curve-left')) === -Math.sign(side('curve-right')) && Math.abs(side('curve-left')) > 0.005, 'the curves go to opposite sides');
  for (const word of GENITAL_POSE_WORDS) assert.ok(words[word].at(0).distanceTo(words.hang.at(0)) < 1e-6, `${word}: the base keeps its place`);
  for (const word of GENITAL_POSE_WORDS) assert.ok(words[word].at(4).distanceTo(words.hang.at(4)) < 1e-6, `${word}: the scrotum keeps its place`);
});

await test("The prop hides the body's own genitals while it is on and shows them again when taken off", () => {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]), 3));
  const rig = {actor: new T.Group(), skinParts: []}, mesh = new T.Mesh(geometry);
  hideableGenitals(rig, mesh, {points: [1], flat: [0.5, 0.5, 0.5]});
  const piece = buildGenitals(rig);
  assert.deepEqual([...geometry.attributes.position.array.slice(3, 6)], [0.5, 0.5, 0.5], 'hidden: laid on the body');
  assert.ok(rig.skinParts.includes(piece.mesh), 'the looks change the prop as the body');
  removeGenitals(rig, piece);
  assert.deepEqual([...geometry.attributes.position.array.slice(3, 6)], [1, 1, 1], 'shown again');
  assert.ok(!rig.skinParts.includes(piece.mesh));
});

await test('Without the model the prop is skipped with a warning', async () => {
  setGenitalModel(null);
  const warnings = [], warn = console.warn;
  console.warn = line => warnings.push(line);
  try {
    const {mesh} = await withProp();
    assert.equal(mesh, undefined);
  } finally {
    console.warn = warn;
    setGenitalModel(smallGenitals());
  }
  assert.ok(hasGenitalModel());
  assert.match(warnings.join('\n'), /the genital prop needs models\/genitals\.json/);
});

await test('A scene with the genital prop needs its model files; one without does not', () => {
  assert.ok(GENITAL_FILES.every(file => neededFiles(namedModels({figures: [{props: [{prop: 'genitals'}]}]})).has(file)));
  assert.ok(!neededFiles(namedModels({figures: [{}]})).has(GENITAL_FILES[0]));
});
