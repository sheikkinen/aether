// Close-ups kept in place in a scene (node/closeups.mjs, dist/scene.js readCloseups; backlog B-15): the scene format
// keeps and checks them, and a close-up's colour lands on the surfaces its camera sees and nowhere else.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {MAX_CLOSEUPS, newScene, readCloseups, readScene} from '../dist/scene.js';
import {closeupViews, depthBuffer, layCloseups} from '../node/closeups.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const anySize = () => true;
const face = {name: 'face', file: 'closeups/face.png', camera: {position: [0, 1.6, 0.6], target: [0, 1.6, 0], fov: 30}};

const scene = {...newScene('guardian'), closeups: [face]};
const again = readScene(load(dump(readScene(scene, anySize))), anySize);
assert.deepEqual(again.closeups, [face]);
assert.equal(readScene(newScene('guardian'), anySize).closeups, undefined, 'a scene without close-ups has none');
console.log('A scene with close-ups round-trips PASS');

const bad = changes => () => readCloseups([{...face, ...changes}]);
assert.throws(bad({name: ''}), /name/);
assert.throws(bad({file: 7}), /file/);
assert.deepEqual(readCloseups([{name: 'hand', camera: face.camera}]), [{name: 'hand', camera: face.camera}], 'a place saved before its picture');
assert.throws(bad({camera: {...face.camera, fov: 2}}), /fov/);
assert.throws(bad({camera: {...face.camera, target: face.camera.position}}), /overlap/);
assert.throws(() => readCloseups([face, face]), /unique/);
assert.throws(() => readCloseups(Array.from({length: MAX_CLOSEUPS + 1}, (_, k) => ({...face, name: 'c' + k}))), /at most/);
console.log('Bad close-ups are refused PASS');

// A 1 m box at the origin. The scene camera looks at its front (+z); the close-up camera at its right side (+x), so
// the close-up sees only the right face, which the scene camera does not see.
const world = new T.Scene();
world.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({color: 0x808080})));
const W = 64, H = 64, red = {width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).map((_, i) => [255, 0, 0, 255][i % 4])};
const view = (position, fov = 50) => {
  const camera = new T.PerspectiveCamera(fov, 1, .01, 100);
  camera.position.set(...position); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  return camera;
};
const front = view([0, 0, 3]);
const base = new Uint8ClampedArray(W * H * 4).fill(100);
const lay = closeup => layCloseups({camera: front, zbuf: depthBuffer(world, front, W, H), w: W, h: H, base, views: closeupViews(world, [closeup])});

const side = lay({camera: {position: [3, 0, 0], target: [0, 0, 0], fov: 50}, picture: red});
assert.equal(side.mask.filter(m => m > 0).length, 0, 'the scene camera sees only the front face, which the side close-up does not see');
const ahead = lay({camera: {position: [0.4, 0.3, 2], target: [0, 0, 0], fov: 60}, picture: red});
const middle = (H / 2) * W + W / 2;
assert.equal(ahead.mask[middle], 255, 'the front face, seen by a close-up from the front, takes it in full');
assert.deepEqual([...ahead.rgba.slice(middle * 4, middle * 4 + 3)], [255, 0, 0]);
assert.equal(ahead.mask[0], 0, 'the background keeps the render');
assert.deepEqual([...ahead.rgba.slice(0, 3)], [100, 100, 100]);
const clear = lay({camera: {position: [0.4, 0.3, 2], target: [0, 0, 0], fov: 60}, picture: {...red, data: red.data.map((v, i) => i % 4 === 3 ? 0 : v)}});
assert.equal(clear.mask.filter(m => m > 0).length, 0, 'a transparent close-up lays nothing');
console.log('A close-up lands only on the surfaces its camera sees PASS');
