// Aether made simple for agents, and shot lists (B-23, game-engine docs/2026-12-23-plan-aether-simple-and-shot-lists.md):
// the scene's defaults and the writer that leaves them out, the wingless mannequin, plain errors, two-shots measured
// from the pair, the sit_on seat on a fake horse, and beats. The figures are mannequins, which need no model file.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {readScene} from '../dist/scene.js';
import {DEFAULT_RESOLUTION, sceneForFile, withDefaults} from '../dist/scene-defaults.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {applyShot} from '../dist/camera/frame.js';
import {shotFromWords} from '../dist/camera/shots.js';
import {solveScene, solveWorld} from '../dist/constraints/solve.js';
import {entityNames, resolveConstraint} from '../dist/constraints/refs.js';
import {seatMiss, sitOn} from '../dist/constraints/seat.js';
import {beatScene, mergeAnimals, mergeConstraints} from '../dist/beats.js';
import {hintFor} from '../node/hints.mjs';
import {CHARACTER_FILES} from '../tools/fetch-characters.mjs';

await loadPosesFromDisk();
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const any = () => true;

/** The smallest scene of the docs: two named figures, four constraints and a shot (the characters are mannequins here). */
const MINIMAL = `
figures:
  - {name: Hero}
  - {name: Queen}
constraints:
  - distance: [hero, queen]
    metres: 1.4
  - face: hero
    toward: queen
  - face: queen
    toward: hero
  - on_ground: hero
camera: {shot: "medium two-shot, on hero and queen"}
`;

/** Run render.mjs on a scene written to a fresh folder; gives the run and the folder. */
async function renderCli(text, words = []) {
  const folder = await mkdtemp(path.join(tmpdir(), 'aether-b23-'));
  await writeFile(path.join(folder, 'scene.yaml'), text);
  const run = spawnSync(process.execPath, [path.join(ROOT, 'render.mjs'), path.join(folder, 'scene.yaml'), path.join(folder, 'out'), ...words], {encoding: 'utf8'});
  return {run, folder};
}

await test('A 12-line scene reads with every default: 1536x1024, plain mannequins side by side, the camera from its shot', () => {
  const scene = readScene(load(MINIMAL), any);
  assert.deepEqual(scene.resolution, DEFAULT_RESOLUTION);
  assert.deepEqual(scene.figures.map(f => f.character), ['mannequin', 'mannequin']);
  assert.deepEqual(scene.figures.map(f => f.position), [[-0.6, 0.99, 0], [0.6, 0.99, 0]]);
  assert.equal(scene.active, 0);
  assert.deepEqual([scene.halo, scene.floor, scene.skeleton], [true, true, false]);
  assert.equal(scene.camera.projection, 'perspective');
  assert.equal(scene.camera.shot.size, 'medium-two-shot');
  assert.ok(MINIMAL.trim().split('\n').length <= 13);
});

await test('The 12-line scene solves with no miss and frames both figures', async () => {
  const scene = readScene(load(MINIMAL), any), built = await buildScene(scene), solved = solveScene(scene, built);
  assert.equal(solved.missed, 0, solved.report.join('\n'));
  applyShot(scene, built);
  assert.ok(scene.camera.position.every(Number.isFinite));
});

await test('An old file that writes every key reads exactly as before, and the writer leaves the defaults out', () => {
  const full = {version: 2, active: 0, halo: true, floor: true, skeleton: false, resolution: [1536, 1024],
    figures: [{character: 'angel', preset: 'custom', name: 'Guardian', position: [0, 0.99, 0], joints: {shoulderL: [0, 0, 20]}}],
    camera: {position: [3.8, 2.5, 4.2], target: [0, 1, 0], fov: 42, projection: 'perspective', orthoScale: 3.6}};
  const once = readScene(structuredClone(full), any), written = sceneForFile(once);
  for (const key of ['version', 'active', 'halo', 'floor', 'skeleton', 'resolution']) assert.ok(!(key in written), key + ' left out');
  assert.deepEqual(written.figures[0].joints, {shoulderL: [0, 0, 20]}, 'only turned joints are written');
  assert.ok(!('projection' in written.camera) && !('orthoScale' in written.camera));
  assert.deepEqual(readScene(load(dump(written)), any), once, 'the short file reads as the long one');
  assert.deepEqual(readScene({...full, halo: false, resolution: [1280, 720]}, any).resolution, [1280, 720], 'a written value wins');
});

await test('A version 1 file with no character is still the Angel; a version 2 figure with none is the plain mannequin', () => {
  const v1 = {version: 1, rootY: 0.99, joints: {}, halo: true, floor: true, skeleton: false, resolution: [1280, 720], camera: {position: [0, 1, 4], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6}};
  assert.equal(readScene(v1, any).figures[0].character, 'angel');
  assert.equal(withDefaults({figures: [{}]}).version, 2);
});

await test('The plain mannequin has no wings and no halo; the Angel keeps hers', async () => {
  const scene = readScene({figures: [{name: 'A'}, {name: 'B', character: 'angel'}], camera: {shot: 'two-shot on a and b'}}, any);
  const {rigs} = await buildScene(scene), feathers = rig => rig.joints.wingL.children.length + rig.joints.wingR.children.length;
  assert.equal(feathers(rigs[0]), 0);
  assert.equal(rigs[0].halo.children.length, 0);
  assert.ok(feathers(rigs[1]) > 0 && rigs[1].halo.children.length > 0);
});

await test('Errors print as one line and a hint with no stack; --debug adds the stack; the shot error says where "on" goes', async () => {
  const {run, folder} = await renderCli('figures: [{name: A}]\ncamera: {shot: "medium shoot, on a"}\n');
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^Error: camera\.shot: "medium shoot" is not a shot size/);
  assert.match(run.stderr, /with the subject last/);
  assert.match(run.stderr, /\nHint: a shot is words split by commas/);
  assert.doesNotMatch(run.stderr, /\n\s+at /, 'no stack trace');
  const debug = spawnSync(process.execPath, [path.join(ROOT, 'render.mjs'), path.join(folder, 'scene.yaml'), path.join(folder, 'out'), '--debug'], {encoding: 'utf8'});
  assert.match(debug.stderr, /\n\s+at /, 'the stack with --debug');
  await rm(folder, {recursive: true, force: true});
  assert.match(hintFor('Horse\'s model models/animals/horse.glb is missing: run node tools/fetch-animals.mjs'), /run the command the message names/);
  assert.equal(hintFor('nothing we know'), null);
});

await test('A shot may write "on <name>" without a comma, and a two-shot takes medium, full or close', () => {
  assert.deepEqual(shotFromWords('close-up on kali'), {size: 'close-up', subject: 'kali'});
  assert.equal(shotFromWords('medium two-shot, on a and b').size, 'medium-two-shot');
  assert.equal(shotFromWords('close two-shot, on a and b').size, 'close-two-shot');
  assert.equal(shotFromWords('full two-shot, on a and b').size, 'two-shot');
});

await test('Shot words may be split by spaces only; a shot cut at its commas by YAML says to quote it', () => {
  assert.deepEqual(shotFromWords('wide eye-level front on a'), {size: 'wide', angle: 'eye-level', side: 'front', subject: 'a'});
  assert.deepEqual(shotFromWords('medium two-shot low angle three-quarter left on a and b'),
    {size: 'medium-two-shot', angle: 'low', side: 'three-quarter-left', subject: ['a', 'b']});
  assert.deepEqual(shotFromWords('close-up dutch 25 right telephoto on a'), {size: 'close-up', angle: 'dutch', dutch: -25, lens: 'telephoto', subject: 'a'});
  assert.throws(() => shotFromWords('wide sideways on a'), /"wide sideways" is not a shot size/);
  const cut = load('figures:\n  - {name: a}\ncamera: {shot: wide, eye-level, front, on a}\n');
  assert.throws(() => readScene(cut, any), /eye-level, front, on a are not part of the camera; quote the shot so its commas stay in it: shot: "wide, eye-level, front, on a"/);
  assert.throws(() => readScene(load('figures:\n  - {name: a}\ncamera: {fov: 40, zoom: 2}\n'), any), /zoom is not a camera key/);
  assert.equal(readScene(load('figures:\n  - {name: a}\ncamera: {shot: wide eye-level front on a}\n'), any).camera.shot.side, 'front');
});

await test('A list where one point goes says to write one constraint per point, and its hint says how', async () => {
  const listed = load('figures:\n  - {name: a}\n  - {name: b}\nconstraints:\n  - {reach: a.leftHand, target: [b.head, b.chest]}\n');
  assert.throws(() => readScene(listed, any), /one point here, not a list .*: write one constraint per point/);
  const {hintFor} = await import('../node/hints.mjs');
  assert.match(hintFor('Constraint 1: one point here, not a list (["b.head"]): write one constraint per point'), /its own constraint/);
  assert.match(hintFor('camera.shot: a wide needs one subject: end the words with "on <name>"'), /only extreme-wide/);
});

await test('A two-shot\'s profile and front look across the pair\'s line, so neither hides the other; "on a and b" reads left to right', async () => {
  for (const side of ['front', 'profile-left', 'profile-right', 'three-quarter-left']) {
    const scene = readScene(load(MINIMAL.replace('medium two-shot, on hero and queen', `medium two-shot, ${side}, on hero and queen`)), any);
    const built = await buildScene(scene);
    solveScene(scene, built);
    const camera = applyShot(scene, built), line = V(...scene.figures[1].position).sub(V(...scene.figures[0].position)).setY(0).normalize();
    const look = V(...camera.target).sub(V(...camera.position)).setY(0).normalize();
    assert.ok(Math.abs(look.dot(line)) < (side.startsWith('three') ? 0.6 : 0.1), `${side}: the camera looks across the line (${look.dot(line).toFixed(2)})`);
    const view = new T.PerspectiveCamera(camera.fov, 1.5, .01, 100);
    view.position.set(...camera.position);
    view.lookAt(V(...camera.target));
    view.updateMatrixWorld(true);
    const [hero, queen] = scene.figures.map(f => V(f.position[0], 1.5, f.position[2]).project(view).x);
    assert.ok(hero < queen, `${side}: the first subject on the left`);
  }
});

/** A fake horse: an actor turned `turn` degrees with spine bones and a barrel 0.5 m wide whose back is at 1.3 m. */
function fakeHorse(turn) {
  const actor = new T.Group(), barrel = new T.Mesh(new T.BoxGeometry(0.5, 0.5, 1.6, 1, 1, 16));   // rings every 10 cm along it, as a real body's skin has
  barrel.position.set(0, 1.05, 0);
  const chest = new T.Object3D(), neck = new T.Object3D();
  chest.name = 'Torso2'; chest.position.set(0, 1.1, 0.1);
  neck.name = 'Neck1'; neck.position.set(0, 1.2, 0.7);
  actor.add(barrel, chest, neck);
  actor.rotation.y = turn * Math.PI / 180;
  actor.updateMatrixWorld(true);
  return {id: 'horse', actor, nodes: [chest, neck], meshes: [barrel]};
}

await test('sit_on seats a figure astride a fake horse: on its back, facing its front, the legs spread round the barrel', async () => {
  const scene = readScene({figures: [{name: 'Rider'}], camera: {shot: 'full shot on rider'}}, any), built = await buildScene(scene);
  const world = solveWorld(scene, {rigs: built.rigs, animals: [fakeHorse(90)]});   // sit_on re-poses only the figure
  const c = {kind: 'sit_on', who: {kind: 'figure', index: 0}, on: {kind: 'animal', index: 0, point: null}};
  sitOn(world, c);
  assert.ok(seatMiss(world, c) < 0.02, `seated within 2 cm (${(seatMiss(world, c) * 100).toFixed(1)} cm)`);
  assert.equal(scene.figures[0].joints.root[1], 90, 'turned to the horse\'s front');
  const [hipL, hipR] = [scene.figures[0].joints.hipL, scene.figures[0].joints.hipR];
  assert.ok(hipL[0] < -40 && hipL[2] > 15 && hipR[2] < -15, 'hips flexed and spread: ' + JSON.stringify([hipL, hipR]));
  assert.ok(scene.figures[0].joints.kneeL[0] > 45, 'knees bent');
});

await test('sit_on is read for a figure on an animal or a prop\'s rest point, and refused elsewhere', () => {
  const scene = {figures: [{name: 'Rider', character: 'mannequin'}, {name: 'Other', character: 'mannequin'}], props: [{model: 'cross', position: [2, 0, 0], turn: 0, size: 1}]};
  const names = entityNames(scene), read = raw => resolveConstraint(raw, names, ['standing'], 'Constraint 1');
  assert.deepEqual(read({sit_on: 'rider', on: 'prop:cross'}).on, {kind: 'prop', index: 0, point: 'footrest'}, 'the first rest point');
  assert.throws(() => read({sit_on: 'rider', on: 'other'}), /sit_on is on an animal \(horse\) or a prop's point/);
  assert.throws(() => read({sit_on: 'prop:cross', on: 'rider'}), /only a figure takes sit_on/);
});

await test('Beats: a beat\'s constraint replaces the scene\'s of the same kind on the same target, others are added; animals merge by model', () => {
  const scene = [{face: 'a', toward: 'b'}, {distance: ['a', 'b'], metres: 1}];
  const merged = mergeConstraints(scene, [{face: 'a', toward: 'horse'}, {look_at: 'b', target: 'a'}]);
  assert.deepEqual(merged, [{distance: ['a', 'b'], metres: 1}, {face: 'a', toward: 'horse'}, {look_at: 'b', target: 'a'}]);
  const animals = mergeAnimals([{model: 'horse', clip: 'Idle', time: 0, position: [0, 0, 0], turn: 0, size: 1}], [{model: 'horse', clip: 'Gallop'}]);
  assert.equal(animals[0].clip, 'Gallop');
  assert.equal(animals[0].size, 1);
  const shown = beatScene({figures: [], constraints: scene, camera: {position: [0, 1, 4], target: [0, 1, 0], projection: 'perspective', orthoScale: 3.6, shot: {size: 'full'}}, beats: [1], constraint_report: ['x']}, {name: 'b1', shot: 'close-up on a'});
  assert.deepEqual(shown.camera, {projection: 'perspective', orthoScale: 3.6, shot: 'close-up on a'});
  assert.ok(!('beats' in shown) && !('constraint_report' in shown));
});

const BEATS = `${MINIMAL}beats:
  - {name: wide, shot: "wide shot on hero", narration: true}
  - name: look
    shot: close-up on queen
    constraints:
      - look_at: queen
        target: hero.face
`;

await test('A scene\'s beats are checked as scenes when it is read, the beat named in the message', () => {
  assert.equal(readScene(load(BEATS), any).beats.length, 2);
  assert.throws(() => readScene(load(BEATS.replace('close-up on queen', 'close-up on nobody')), any), /^Error: Beat 2 \(look\): camera\.shot subject nobody/);
  assert.throws(() => readScene(load(BEATS.replace('name: look', 'name: wide')), any), /another beat is already called wide/);
  assert.throws(() => readScene(load(BEATS.replace('narration: true', 'take: 2')), any), /a beat takes no take/);
});

await test('render --beats writes every beat\'s passes and solved scene into its folder, and beats.json', async () => {
  const {run, folder} = await renderCli(BEATS, ['--beats', '--strict']);
  // B-37/B-38: the default mannequin's stock standing pose has its forearms 2.2 cm into its own waist rings; the one
  // 0.5 cm limit fails --strict on it until the pose is fixed (B-37 phase 2). The pair is clear; every beat is written.
  assert.equal(run.status, 1, run.stderr);
  const skin = run.stderr.split('\n').filter(line => line.startsWith('skin:'));
  assert.ok(skin.length > 0 && skin.every(line => line.endsWith(': clear; trunks over 5 cm apart') || /^skin: (Hero|Queen)'s /.test(line)), skin.join('\n'));
  assert.ok(skin.filter(line => line.includes(' into ')).every(line => line.slice(6).split('; ').every(fault => / into its own (waist|hips|chest)$/.test(fault))), skin.join('\n'));
  const list = JSON.parse(await readFile(path.join(folder, 'out', 'beats.json'), 'utf8')).beats;
  assert.deepEqual(list.map(b => [b.name, b.narration, b.missed]), [['wide', true, 0], ['look', false, 0]]);
  assert.ok(list[0].passes.includes('wide/aether-rgb.png') && list[1].passes.includes('look/scene.yaml'));
  const solved = load(await readFile(path.join(folder, 'out', 'look', 'scene.yaml'), 'utf8'));
  assert.equal(solved.camera.shot.size, 'close-up');
  assert.ok(solved.constraints.some(c => c.look_at === 'queen'));
  await rm(folder, {recursive: true, force: true});
});

await test('The released characters: the bodies of conan, human and human-full, their skins and Conan\'s references', () => {
  const files = CHARACTER_FILES.map(f => `${f.folder}/${f.file}`);
  for (const body of ['conan', 'human', 'human-full']) for (const ext of ['json', 'bin']) assert.ok(files.includes(`models/${body}.${ext}`));
  assert.equal(files.filter(f => f.startsWith('references/')).length, 9);
  assert.ok(files.includes('models/LICENSE.txt'));
  for (const body of ['hyborian-woman', 'hyborian-man', 'hyborian-man-plain']) for (const end of ['.json', '.bin', '-skin-realistic.png', '-skin-drawn.png']) assert.ok(files.includes(`models/${body}${end}`));
  assert.ok(files.includes('models/genitals.json') && files.includes('models/genitals.bin'));
});
