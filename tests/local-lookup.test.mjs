// Where a scene's `local:` files are found without asking (B-23): render.mjs looks beside the scene, then in
// dist/models/, dist/models/props/ and dist/models/animals/; the studio fetches its served models/props/, then models/.
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {SCENE_PROPS} from '../dist/scene-props.js';
import {missingProps} from '../dist/local-props.js';
import {fetchLocalFiles, SERVED_FOLDERS} from '../dist/local-fetch.js';
import {loadLocalFiles, modelFolders} from '../node/local-node.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** A glTF of one 1 m box, as a prop file's bytes. */
function boxGlb() {
  const corners = [];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) corners.push(x, y, z);
  const points = new Uint8Array(new Float32Array(corners).buffer), index = new Uint8Array(new Uint16Array([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7, 0, 4, 1, 1, 4, 5,
    2, 3, 6, 6, 3, 7, 0, 2, 4, 4, 2, 6, 1, 5, 3, 3, 5, 7]).buffer);
  const bin = new Uint8Array(points.length + index.length);
  bin.set(points); bin.set(index, points.length);
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{name: 'Box', mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: 0}, indices: 1}]}],
    accessors: [{bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1]}, {bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR'}],
    bufferViews: [{buffer: 0, byteOffset: 0, byteLength: points.length}, {buffer: 0, byteOffset: points.length, byteLength: index.length}]};
  return packGltf({json, bin}, true);
}

/** A scene with one figure and one `local:` prop of this file name, read as a file is read. */
function sceneWithProp(file) {
  const scene = newScene('standing');
  scene.figures = [{...poseFigure('standing', 'mannequin', [0, 0]), name: 'man'}];
  scene.props = [{model: 'local:' + file, position: [0, 0, 0], turn: 0, size: 1}];
  return readScene(load(dump(scene)), () => true);
}

await test('render.mjs finds a local: prop in the models props/ folder, and animals/ is looked in too', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aether-models-'));
  try {
    assert.deepEqual(modelFolders(root), [root, path.join(root, 'props'), path.join(root, 'animals')]);
    await mkdir(path.join(root, 'props'));
    await writeFile(path.join(root, 'props', 'node-cage.glb'), boxGlb());
    const scene = sceneWithProp('node-cage.glb');
    assert.deepEqual(missingProps(scene), ['local:node-cage.glb']);
    await loadLocalFiles(scene, [], modelFolders(root));
    assert.deepEqual(missingProps(scene), [], 'opened from props/');
    const lost = sceneWithProp('node-gibbet.glb');
    await assert.rejects(loadLocalFiles(lost, [], modelFolders(root)), /node-gibbet\.glb is in none of .*props.*animals/);
  } finally { await rm(root, {recursive: true, force: true}); }
});

await test('The studio opens a local: prop from its served models/props/ before Find file… asks; a missing one still waits', async () => {
  assert.deepEqual(SERVED_FOLDERS, ['models/props/', 'models/']);
  const asked = [], bytes = boxGlb();
  const get = async url => { asked.push(url); return url === 'models/props/studio-cage.glb' ? {ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)} : {ok: false}; };
  const scene = sceneWithProp('studio-cage.glb');
  assert.deepEqual(await fetchLocalFiles(scene, get), ['studio-cage.glb']);
  assert.equal(SCENE_PROPS['local:studio-cage.glb'].missing, undefined, 'the prop is open');
  assert.deepEqual(asked, ['models/props/studio-cage.glb']);
  asked.length = 0;
  const lost = sceneWithProp('studio-wall.glb');
  assert.deepEqual(await fetchLocalFiles(lost, get), []);
  assert.deepEqual(asked, ['models/props/studio-wall.glb', 'models/studio-wall.glb'], 'props/ first, then models/');
  assert.deepEqual(missingProps(lost), ['local:studio-wall.glb'], 'still missing: Find file… asks');
  assert.deepEqual(await fetchLocalFiles(lost, get, new Set(['local:studio-wall.glb'])), [], 'a file already looked for is skipped');
  assert.equal(asked.length, 2);
});
