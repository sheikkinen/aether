// Render a scene headless: node render.mjs <scene.yaml|a pose in dist/poses/> [output-directory]
// Writes the colour, depth, ink, mask and OpenPose pictures, each figure's keypoints and the resolved scene; with a
// background picture in the scene, the colour picture over it too; with AETHER_FLAT=1, the unlit skin and the skin
// coordinate of each pixel (texturing/patch-skin.mjs writes a repainted flat picture back into the skin).
import * as T from './dist/vendor/three.module.js';
import {load, dump} from './dist/vendor/js-yaml.mjs';
import {PRESETS} from './dist/rig.js';
import {newScene, readScene} from './dist/scene.js';
import {buildScene, sceneCamera} from './dist/build-scene.js';
import {texturesFor} from './node/textures-node.mjs';
import {loadPosesFromDisk} from './node/poses.mjs';
import {loadModelsFromDisk} from './node/models-node.mjs';
import {readPng} from './node/png-read.mjs';
import {pngBytes} from './node/png-write.mjs';
import {backgroundPass, colourPass, depthPass, flatPass, inkPass, keypoints, maskPass, posePass, softwareView} from './node/passes.mjs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

/** Throw the message unless ok. */
function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

const isVector = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite);

/** A preset's camera: framed on the figure's box from the front right and above (the Reclining preset from its head). */
function presetCamera(state, preset, bounds) {
  const [w, h] = state.resolution, center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
  const distance = Math.max(size.x / (w / h), size.y, size.z) * 1.45;
  state.camera.position = center.clone().add(new T.Vector3(distance * .72, distance * .42, distance * .82)).toArray();
  state.camera.target = center.toArray();
  if (preset === 'reclining') {
    state.camera.position = [0, 1.05, bounds.min.z - 2.0];
    state.camera.target = [0, .48, center.z];
  }
}

/** Check a scene's camera entry before it is used. */
function checkCamera(entry) {
  ensure(entry && isVector(entry.position, 3) && isVector(entry.target, 3) && ['perspective', 'orthographic'].includes(entry.projection), 'Invalid camera');
  ensure(new T.Vector3(...entry.position).distanceTo(new T.Vector3(...entry.target)) > .1, 'Camera position and target overlap');
  ensure(Number.isFinite(entry.fov) && entry.fov >= 15 && entry.fov <= 95 && Number.isFinite(entry.orthoScale) && entry.orthoScale > 0, 'Invalid camera scale');
}

/** Render one scene or preset into the output folder. */
async function render(input, out) {
  const preset = Object.hasOwn(PRESETS, input);
  const state = preset ? newScene(input) : readScene(load(await readFile(input, 'utf8')), size => size.every(n => Number.isInteger(n) && n >= 64 && n <= 4096));
  const [w, h] = state.resolution;
  const {scene, rigs, bounds} = await buildScene(state, {texturesFor});
  if (preset) presetCamera(state, input, bounds);
  checkCamera(state.camera);
  const camera = sceneCamera(state.camera, w, h), view = softwareView(w, h), write = (name, pixels) => writeFile(path.join(out, name), pngBytes(pixels, w, h));
  await mkdir(out, {recursive: true});
  const colour = colourPass(view, scene, camera);
  await write('aether-rgb.png', colour);
  if (process.env.AETHER_FLAT === '1') {
    const flat = flatPass(view, scene, camera);
    await write('aether-flat.png', flat.rgba);
    await writeFile(path.join(out, 'aether-uv.bin'), Buffer.from(flat.uv.buffer));
  }
  const depth = depthPass(view, scene, camera, bounds);
  await write('aether-depth.png', depth);
  await write('aether-ink.png', inkPass(colour, depth, w, h));
  const mask = maskPass(depth, w, h);
  await write('aether-mask.png', mask);
  if (state.background && !preset) await write('aether-scene.png', backgroundPass(colour, mask, await readPng(path.resolve(path.dirname(input), state.background.file)), w, h));
  await write('aether-pose.png', posePass(rigs, camera, w, h));   // a human skeleton per figure; animals have none
  await writeFile(path.join(out, 'keypoints.json'), JSON.stringify(keypoints(rigs, camera, w, h)));
  await writeFile(path.join(out, 'scene.yaml'), dump(state));
  console.log(JSON.stringify({output: path.resolve(out), resolution: [w, h], passes: ['rgb', 'depth', 'ink', 'pose'], renderer: 'cpu'}, null, 2));
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.length === 0) console.log('Usage: node render.mjs <scene.yaml|a pose in dist/poses/> [output-directory]');
else {
  await loadPosesFromDisk();
  await loadModelsFromDisk();
  await render(args[0], args[1] || 'output');
}
