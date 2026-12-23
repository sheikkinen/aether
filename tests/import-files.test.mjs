// Props and new characters from files (B-22, game-engine docs/2026-12-23-plan-aether-import-props-characters.md):
// `local:` names in the scene, the missing-file state, Prop file… and New character… on small glTF files written here.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {isLocalName, localName, localStem} from '../dist/import/local-names.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {checkSceneProp, createSceneProp, propPoints, SCENE_PROPS, scenePropReady} from '../dist/scene-props.js';
import {addPropFile, missingProps} from '../dist/local-props.js';
import {addCharacterFile, missingCharacters} from '../dist/local-characters.js';
import {characterFromGltf, findSkeleton} from '../dist/import/character-file.js';
import {readGltf} from '../dist/import/gltf.js';
import {resolvePoints} from '../dist/import/bone-maps.js';
import {CHARACTERS, characterReady, createCharacterRig} from '../dist/characters.js';
import {solveScene} from '../dist/constraints/solve.js';
import {figurePoint} from '../dist/constraints/points.js';
import {defaultState} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {decodePng} from '../node/png-read.mjs';
import {fileBones, MPFB_NAMES, skinnedGlb} from './skinned-gltf-fixture.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const decodeNode = async bytes => decodePng(bytes);

/** A glTF of one box [x0, x1, y0, y1, z0, z1] metres, as a prop file. */
function boxGlb([x0, x1, y0, y1, z0, z1]) {
  const corners = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) corners.push(x, y, z);
  const points = new Uint8Array(new Float32Array(corners).buffer), index = new Uint8Array(new Uint16Array([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7, 0, 4, 1, 1, 4, 5,
    2, 3, 6, 6, 3, 7, 0, 2, 4, 4, 2, 6, 1, 5, 3, 3, 5, 7]).buffer);
  const bin = new Uint8Array(points.length + index.length);
  bin.set(points); bin.set(index, points.length);
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{name: 'Rock', mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: 0}, indices: 1, material: 0}]}], materials: [{pbrMetallicRoughness: {baseColorFactor: [0.5, 0.5, 0.45, 1]}}],
    accessors: [{bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [x0, y0, z0], max: [x1, y1, z1]}, {bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR'}],
    bufferViews: [{buffer: 0, byteOffset: 0, byteLength: points.length}, {buffer: 0, byteOffset: points.length, byteLength: index.length}]};
  return packGltf({json, bin}, true);
}

/** A scene with these figures (character ids) and props ({model, points}), read as the studio reads a file. */
function sceneWith(characters, props = []) {
  const scene = newScene('standing');
  scene.figures = characters.map((character, i) => ({...poseFigure('standing', 'angel', [i - 0.5, 0.5]), character, name: 'man' + i}));
  if (props.length) scene.props = props.map(prop => ({position: [0, 0, 0], turn: 0, size: 1, ...prop}));
  return readScene(load(dump(scene)), () => true);
}

await test('A local: name is a .glb or .gltf file name; anything else is refused', () => {
  assert.equal(localName('C:\\models\\rock.glb'), 'local:rock.glb', 'a path keeps only its name');
  assert.ok(isLocalName('local:Hill 2.gltf') && !isLocalName('local:rock.obj') && !isLocalName('local:a/b.glb') && !isLocalName('cross'));
  assert.throws(() => localName('rock.obj'), /choose a .glb or .gltf/);
  assert.equal(localStem('local:hill-cc0.glb'), 'hill-cc0');
});

await test('A scene naming a prop file not open yet still opens: "(file missing)", built empty, its points kept', async () => {
  const points = {ledge: {at: [0, 0.4, 0.2], kind: 'rest', facing: [0, 1, 0]}};
  const scene = sceneWith(['angel'], [{model: 'local:boulder.glb', points}]);
  assert.equal(SCENE_PROPS['local:boulder.glb'].name, 'boulder.glb (file missing)');
  assert.deepEqual(missingProps(scene), ['local:boulder.glb']);
  assert.doesNotThrow(() => checkSceneProp(scene.props[0]), 'the studio opens the scene');
  assert.equal(createSceneProp('local:boulder.glb').meshes.length, 0);
  assert.doesNotThrow(() => buildScene(scene));
  assert.deepEqual(propPoints(scene.props[0]), points, 'its points are the scene\'s own');
  const again = readScene(load(dump(scene)), () => true);
  assert.equal(again.props[0].model, 'local:boulder.glb');
  assert.deepEqual(again.props[0].points, points, 'kept through Export and Import');
  assert.throws(() => sceneWith(['angel'], [{model: 'boulder.obj'}]), /cross, hill, or local:<file name>/);
});

await test('Prop file… makes a prop of a glTF: placed, turned and sized, with Add point\'s points; the missing one is found', async () => {
  const id = await addPropFile('rock.glb', boxGlb([-0.5, 0.5, 0, 0.6, -0.4, 0.4]).buffer);
  assert.equal(id, 'local:rock.glb');
  assert.ok(scenePropReady(id) && SCENE_PROPS[id].name === 'rock' && !SCENE_PROPS[id].missing);
  const top = {top: {at: [0, 0.6, 0], kind: 'rest', facing: [0, 1, 0]}};
  assert.equal(sceneWith(['angel'], [{model: id, size: 1, points: top}]).props[0].points.top.kind, 'rest');
  assert.throws(() => sceneWith(['angel'], [{model: id, size: 2, points: top}]), /size must be 1/);   // B-21's rule holds for file props
  const scene = sceneWith(['angel'], [{model: id, position: [1, 0, 0], turn: 30, size: 2}]);
  const {props} = await buildScene(scene), box = new T.Box3().setFromObject(props[0].actor);
  assert.ok(Math.abs(box.max.y - 1.2) < 1e-4 && Math.abs(box.min.y) < 1e-4, 'sized 2 and standing on the floor');
  assert.ok(box.getCenter(new T.Vector3()).x > 0.9, 'placed at x 1');
  await addPropFile('boulder.glb', boxGlb([-1, 1, 0, 0.8, -1, 1]).buffer);   // Find file… for the missing one
  assert.equal(SCENE_PROPS['local:boulder.glb'].name, 'boulder');
  assert.equal(createSceneProp('local:boulder.glb').meshes.length, 1);
  await assert.rejects(addPropFile('notes.glb', new TextEncoder().encode('{}').buffer), /notes.glb: glTF file has no nodes/);
});

await test('A skeleton is found by the bone maps: MPFB\'s game_engine by its own map, Unreal\'s stays Unreal', () => {
  const mpfb = findSkeleton(fileBones().map(b => b.name));
  assert.equal(mpfb.profile, 'mpfb-game-engine');
  assert.equal(mpfb.points.chest, 'spine_03');
  const unreal = resolvePoints(['root', 'pelvis', 'spine_01', 'spine_03', 'spine_05', 'neck_01', 'head', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r',
    'foot_r', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r']);
  assert.equal(unreal.profile, 'unreal');
  assert.equal(unreal.points.chest, 'spine_05');
});

await test('A skeleton that matches no map is refused, naming the bones that were missing', async () => {
  const names = fileBones(MPFB_NAMES, {drop: ['Shin.L', 'Foot.L', 'Shin.R', 'Foot.R']}).map(b => b.name);
  assert.throws(() => findSkeleton(names, 'odd.glb'), /odd.glb: its skeleton matches no bone map \(closest: mpfb-game-engine\)\. Missing bones: kneeL \(calf_l\), ankleL \(foot_l\), kneeR \(calf_r\), ankleR \(foot_r\)/);
  await assert.rejects(addCharacterFile('odd.glb', skinnedGlb({drop: ['Shin.L', 'Foot.L', 'Shin.R', 'Foot.R']}).buffer, decodeNode), /Missing bones: kneeL/);
  assert.ok(!CHARACTERS['local:odd.glb'], 'nothing is added');
  await assert.rejects(addCharacterFile('rock2.glb', boxGlb([0, 1, 0, 1, 0, 1]).buffer, decodeNode), /no skinned skeleton/);
});

const red = {width: 2, height: 2, data: new Uint8ClampedArray([200, 40, 40, 255, 200, 40, 40, 255, 200, 40, 40, 255, 200, 40, 40, 255])};

await test('New character… adds a skinned glTF to the characters under its name, posed by Aether\'s joints, wearing its picture', async () => {
  const id = await addCharacterFile('thief.glb', skinnedGlb({picture: red}).buffer, decodeNode);
  assert.equal(id, 'local:thief.glb');
  const character = CHARACTERS[id];
  assert.equal(character.name, 'thief');
  assert.match(character.description, /mpfb-game-engine skeleton/);
  assert.ok(characterReady(id));
  assert.ok(character.scale > 0.6 && character.scale < 1.4, 'sized by its leg against the Angel\'s: ' + character.scale);
  const rig = createCharacterRig(id), mesh = rig.actor.getObjectByName('Skin');
  assert.ok(mesh?.isSkinnedMesh, 'a skinned body');
  assert.equal(rig.skin, 'own');
  assert.ok(rig.bakedMaterial?.map, 'its own picture is its textured look');
  const names = mesh.skeleton.bones.map(bone => bone.name);
  for (const name of ['Pelvis', 'Chest', 'Clavicle.L', 'UpperArm.L', 'Hand.R', 'Foot.R', 'spine_02']) assert.ok(names.includes(name), name);
  assert.ok(!names.includes('Root'), 'the bone above the pelvis is left out');
  const state = defaultState('standing');
  state.joints.shoulderL = [0, 0, 80];
  rig.apply(state);
  rig.actor.updateMatrixWorld(true);
  const bone = name => mesh.skeleton.bones[names.indexOf(name)].getWorldPosition(new T.Vector3()), joint = id => rig.joints[id].getWorldPosition(new T.Vector3());
  const cosine = bone('Forearm.L').sub(bone('UpperArm.L')).normalize().dot(joint('elbowL').sub(joint('shoulderL')).normalize());
  assert.ok(cosine > 0.995, `the upper arm follows the raised arm: cosine ${cosine.toFixed(4)}`);
  const inCm = await addCharacterFile('giant-cm.glb', skinnedGlb({units: 100}).buffer, decodeNode);
  assert.ok(Math.abs(CHARACTERS[inCm].scale - character.scale) < 1e-3, 'a file in centimetres is sized the same');
});

await test('A glTF picture counts v from its top, Aether\'s skin from its bottom: a point at the picture\'s top wears the top row', async () => {
  const topRedBottomBlue = {width: 1, height: 2, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255])};
  const id = await addCharacterFile('two-tone.glb', skinnedGlb({picture: topRedBottomBlue, v: 0.1}).buffer, decodeNode);
  const rig = createCharacterRig(id), mesh = rig.actor.getObjectByName('Skin'), pixels = new Uint8ClampedArray(4);
  rig.bakedMaterial.userData.paint(mesh.geometry, [0, 1, 2], [1, 0, 0], pixels, 0);
  assert.deepEqual([...pixels.slice(0, 3)], [255, 0, 0], 'glTF v 0.1 is near the top: red');
});

await test('Points weighted to no bone of the body (Blender\'s neutral_bone) are counted and named, so a body maker can fix them', async () => {
  const fine = characterFromGltf(await readGltf(skinnedGlb()), 'fine.glb');
  assert.equal(fine.loosePoints, 0);
  const loose = characterFromGltf(await readGltf(skinnedGlb({loose: true})), 'loose.glb');
  assert.equal(loose.loosePoints, 1, 'the head\'s point');
  const id = await addCharacterFile('loose.glb', skinnedGlb({loose: true}).buffer, decodeNode);
  assert.match(CHARACTERS[id].description, /1 point held by no bone/);
});

await test('A body the size of a MakeHuman one (300 000 triangles) opens', async () => {
  const id = await addCharacterFile('big.glb', skinnedGlb({triangles: 300000}).buffer, decodeNode);
  assert.ok(createCharacterRig(id).actor.getObjectByName('Skin'));
});

await test('A scene names the character local:<file>; a missing one opens as a mannequin and the file completes it', async () => {
  const scene = sceneWith(['local:dismas.glb', 'local:thief.glb']);
  assert.equal(CHARACTERS['local:dismas.glb'].name, 'dismas.glb (file missing)');
  assert.deepEqual(missingCharacters(scene), ['local:dismas.glb']);
  assert.ok(!characterReady('local:dismas.glb'), 'not offered in the menus');
  assert.ok(!createCharacterRig('local:dismas.glb').actor.getObjectByName('Skin'), 'the stand-in has no body');
  assert.equal(load(dump(scene)).figures[0].character, 'local:dismas.glb');
  await addCharacterFile('dismas.glb', skinnedGlb().buffer, decodeNode);
  assert.deepEqual(missingCharacters(scene), []);
  assert.ok(createCharacterRig('local:dismas.glb').actor.getObjectByName('Skin'));
});

await test('A character from a file is attached and settled like a built-in one', async () => {
  const scene = sceneWith(['local:thief.glb']);
  scene.constraints = readScene({...load(dump(scene)), constraints: [{pose: 'man0', base: 'standing'},
    {attach: 'man0.leftWrist', to: [0.45, 1.9, 0.5]}, {attach: 'man0.rightWrist', to: [-0.55, 1.9, 0.5]}]}, () => true).constraints;
  const built = await buildScene(scene), solved = solveScene(scene, built);
  assert.equal(solved.missed, 0, solved.report.join('\n'));
  assert.ok(figurePoint(built.rigs[0], 'leftWrist').distanceTo(new T.Vector3(0.45, 1.9, 0.5)) < 0.03);
});
