// Props: fixed meshes placed in a scene (docs/props-plan.md). A tiny textured prop is written here as glTF, so no
// download is needed: a box 2 m wide, 1 m high and 4 m long, standing off-centre in its file, wearing a picture.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {load, dump} from '../dist/vendor/js-yaml.mjs';
import {readGltf} from '../dist/import/gltf.js';
import {checkSceneProp, createSceneProp, placeSceneProp, scenePropBounds, scenePropReady, scenePropTextured, setScenePropFile,
  SCENE_PROPS, MAX_SCENE_PROPS} from '../dist/scene-props.js';
import {firstStepPrompt, newScene, newSceneProp, readScene, scenePropWords, sceneBounds} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {packGltf} from './skeleton-fixtures.mjs';

await loadPosesFromDisk();

/** A box from (3, 1, -1) to (5, 2, 3) in file units, with texture coordinates and a one-pixel picture as its base colour. */
function tinyProp() {
  const chunks = [], views = [], accessors = [];
  const add = (bytes, extraView = {}) => {
    const offset = chunks.reduce((sum, c) => sum + c.length, 0);
    chunks.push(bytes, new Uint8Array((4 - bytes.length % 4) % 4));
    views.push({buffer: 0, byteOffset: offset, byteLength: bytes.length, ...extraView});
    return views.length - 1;
  };
  const accessor = (array, type, componentType, extra = {}) => {
    accessors.push({bufferView: add(new Uint8Array(array.buffer.slice(0))), componentType, count: array.length / {SCALAR: 1, VEC2: 2, VEC3: 3}[type], type, ...extra});
    return accessors.length - 1;
  };
  const corners = [];
  for (const x of [3, 5]) for (const y of [1, 2]) for (const z of [-1, 3]) corners.push(x, y, z);
  const position = accessor(new Float32Array(corners), 'VEC3', 5126);
  const uv = accessor(new Float32Array(Array.from({length: 8}, (_, k) => [k % 2, (k >> 1) % 2]).flat()), 'VEC2', 5126);
  const indices = accessor(new Uint16Array([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7, 0, 4, 1, 1, 4, 5, 2, 3, 6, 6, 3, 7]), 'SCALAR', 5123);
  const picture = add(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));   // stands for a PNG: the test's decoder does not read it
  const json = {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{name: 'Scan', mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: position, TEXCOORD_0: uv}, indices, material: 0}]}],
    materials: [{pbrMetallicRoughness: {baseColorTexture: {index: 0}}}], textures: [{source: 0}],
    images: [{bufferView: picture, mimeType: 'image/png'}], accessors, bufferViews: views};
  const bin = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) { bin.set(c, at); at += c.length; }
  return packGltf({json, bin}, true);
}

const near = (a, b, within = 1e-4) => Math.abs(a - b) <= within;
let decoded = null;
await setScenePropFile('triceratops', await readGltf(tinyProp()), (bytes, mimeType) => {
  decoded = {bytes: [...bytes], mimeType};
  return {width: 1, height: 1, data: new Uint8Array([200, 180, 150, 255])};
});

// the prop's picture is the one its material names, and it wears it laid out as glTF lays pictures
assert.ok(scenePropReady('triceratops') && scenePropTextured('triceratops'));
assert.deepEqual(decoded, {bytes: [0x89, 0x50, 0x4e, 0x47], mimeType: 'image/png'});
const prop = createSceneProp('triceratops');
const [mesh] = prop.meshes;
assert.ok(mesh.material.map, 'the prop wears its picture');
assert.equal(mesh.material.map.flipY, false);
assert.equal(mesh.material.map.colorSpace, T.SRGBColorSpace);
assert.equal(mesh.geometry.attributes.uv.count, 8, 'its texture coordinates are read');
assert.ok(!mesh.isSkinnedMesh);
console.log('A prop wears its own base-colour picture PASS');

// at rest it stands centred on the floor at its own size: 2 m wide, 1 m high, 4 m long
const rest = scenePropBounds(prop);
assert.ok(near(rest.min.y, 0) && near(rest.max.y, 1), 'on the floor, 1 m high');
assert.ok(near(rest.min.x, -1) && near(rest.max.x, 1) && near(rest.min.z, -2) && near(rest.max.z, 2), 'centred');
placeSceneProp(prop, {position: [1, 0.5, -2], turn: 90, size: 2});
const placed = scenePropBounds(prop);
assert.ok(near(placed.min.y, 0.5) && near(placed.max.y, 2.5), 'raised and twice the size');
assert.ok(near(placed.max.x - placed.min.x, 8) && near(placed.max.z - placed.min.z, 4), 'turned a quarter: its length lies along x');
assert.ok(near((placed.min.x + placed.max.x) / 2, 1) && near((placed.min.z + placed.max.z) / 2, -2), 'standing where it is placed');
console.log('A prop stands centred on the floor and is placed, turned and sized PASS');

// a prop without a picture, or in a script that cannot decode pictures, wears its base colour
await setScenePropFile('triceratops', await readGltf(tinyProp()), async () => null);
assert.ok(scenePropReady('triceratops') && !scenePropTextured('triceratops'));
assert.equal(createSceneProp('triceratops').meshes[0].material.map, null);
console.log('Without a decoded picture a prop wears its base colour PASS');

// scene files: props validate, keep through YAML, sit apart from a figure's carried props, and are named in the prompt
const scene = {...newScene('standing', 'angel'), props: [{model: 'triceratops', position: [2, 0, 0], turn: 30, size: 1}]};
const read = readScene(scene, () => true);
assert.deepEqual(read.props, scene.props);
assert.deepEqual(readScene(load(dump(read)), () => true).props, scene.props, 'Export then Import keeps the props');
assert.equal(read.figures[0].props, undefined, "the scene's props are not the figure's");
assert.deepEqual(newSceneProp('triceratops', [1, -2]), {model: 'triceratops', position: [1, 0, -2], turn: 0, size: 1});
const broken = change => () => readScene({...structuredClone(scene), props: [{...scene.props[0], ...change}]}, () => true);
assert.throws(broken({model: 'ruin'}), /Prop 1: model must be one of triceratops/);
assert.throws(broken({size: 9}), /size must be 0.25–4/);
assert.throws(broken({position: [9, 0, 0]}), /position/);
assert.throws(broken({turn: 'left'}), /turn/);
assert.throws(() => readScene({...structuredClone(scene), props: Array(MAX_SCENE_PROPS + 1).fill(scene.props[0])}, () => true), /at most 8/);
assert.equal(readScene({...structuredClone(scene), props: []}, () => true).props, undefined);
assert.doesNotThrow(() => checkSceneProp(scene.props[0]));
assert.equal(scenePropWords(scene), 'A fallen triceratops skeleton lying on its side.');
assert.ok(firstStepPrompt(scene, 'kneels', {character: false, pose: false}).endsWith('kneels A fallen triceratops skeleton lying on its side.'));
assert.equal(SCENE_PROPS.triceratops.file, 'models/props/triceratops.glb');
console.log('Scene files carry props, checked, apart from carried props, and prompts name them PASS');

// one scene builder for every headless tool: a built scene holds its props, and the scene's box holds them
const built = await buildScene(scene);
assert.equal(built.props.length, 1);
assert.ok(built.scene.children.includes(built.props[0].actor), 'the prop is in the scene');
assert.ok(built.bounds.max.x >= scenePropBounds(built.props[0]).max.x, 'the box holds the prop');
assert.ok(sceneBounds([], [], [built.props[0]]).max.y > 0.99, 'the scene box takes props');
console.log('One scene builder gives every tool the props PASS');
