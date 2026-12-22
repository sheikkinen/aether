// The figures', animals' and props' shadow on the floor (2026-12-21; animals and props 2026-12-22): every visible mesh of each, posed
// (skinned bodies included), cast along one light direction onto the floor (y = 0) and seen by the scene's camera. A layer tool reads it to darken
// the ground under the figures, so a standing figure does not float.
//   node tools/shadow-pass.mjs <scene.yaml> <output-directory> [--light x,y,z]
// The light is the direction light travels in; without --light it comes from behind the figures as the camera sees
// them, 50 degrees above the floor, so the shadows fall towards the camera. Writes aether-shadow.png: white where the
// floor is in shadow, black elsewhere, at the scene's resolution; and aether-contact.png: the parts of the bodies
// within CONTACT metres of the floor, dropped straight down onto it, where a contact shadow is darkest (a foot's sole,
// a knee or a hand on the ground).
import * as T from '../dist/vendor/three.module.js';
import {load} from '../dist/vendor/js-yaml.mjs';
import {readScene} from '../dist/scene.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {pngBytes} from '../node/png-write.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {loadModelsFromDisk} from '../node/models-node.mjs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

/** The world positions of a mesh's vertices as posed: skinned by its bones when it is a skinned mesh. */
export function posedVertices(mesh) {
  const positions = mesh.geometry.attributes.position, out = new Float32Array(positions.count * 3);
  const point = new T.Vector3(), sum = new T.Vector3(), part = new T.Vector3(), skin = new T.Matrix4();
  const skinned = mesh.isSkinnedMesh, bones = skinned ? mesh.skeleton.bones : null;
  const boneMatrices = skinned ? bones.map((bone, i) => new T.Matrix4().multiplyMatrices(bone.matrixWorld, mesh.skeleton.boneInverses[i])) : null;
  const index = skinned ? mesh.geometry.attributes.skinIndex : null, weight = skinned ? mesh.geometry.attributes.skinWeight : null;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    if (skinned) {
      point.applyMatrix4(mesh.bindMatrix);
      sum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = weight.getComponent(i, k);
        if (w) sum.addScaledVector(part.copy(point).applyMatrix4(skin.copy(boneMatrices[index.getComponent(i, k)])), w);
      }
      point.copy(sum).applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
    } else point.applyMatrix4(mesh.matrixWorld);
    point.toArray(out, i * 3);
  }
  return out;
}

export const CONTACT = 0.04;   // metres above the floor a body part still darkens it as a contact shadow

/** Fill one screen triangle (pixel corners) into the mask. */
function fillTriangle(mask, width, height, [a, b, c]) {
  const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), right = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), bottom = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (!area) return;
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const px = x + 0.5, py = y + 0.5;
    const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
    const v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
    if (u >= 0 && v >= 0 && u + v <= 1) mask[y * width + x] = 255;
  }
}

/** The shadow mask (one byte a pixel) of the figures' meshes cast along `light` onto y = 0, seen by `camera`; with
 * `below`, only the triangles wholly under that height, dropped straight down (the contact shadow). */
export function shadowMask(actors, camera, light, width, height, below = Infinity) {
  const mask = new Uint8Array(width * height), floorPoint = new T.Vector3();
  const toScreen = (x, y, z) => {
    const p = floorPoint.set(x, y, z).project(camera);
    return [(p.x + 1) * width / 2, (1 - p.y) * height / 2];
  };
  for (const actor of actors) {
    actor.updateMatrixWorld(true);
    actor.traverseVisible(node => {
      if (!node.isMesh || /halo/i.test(node.name)) return;   // a halo floats and casts nothing
      const posed = posedVertices(node), index = node.geometry.index;
      const cast = i => {
        const x = posed[i * 3], y = Math.max(0, posed[i * 3 + 1]), z = posed[i * 3 + 2], t = y / -light.y;
        return toScreen(x + light.x * t, 0, z + light.z * t);
      };
      const count = index ? index.count : posed.length / 3;
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
        if (Math.max(posed[a * 3 + 1], posed[b * 3 + 1], posed[c * 3 + 1]) > below) continue;
        fillTriangle(mask, width, height, [cast(a), cast(b), cast(c)]);
      }
    });
  }
  return mask;
}

/** The default light: from behind the figures as the camera sees them, 50 degrees above the floor. */
function lightFromBehind(camera, target) {
  const toCamera = camera.position.clone().sub(target).setY(0).normalize();
  return toCamera.multiplyScalar(Math.cos(50 * Math.PI / 180)).setY(-Math.sin(50 * Math.PI / 180)).normalize();
}

async function main(args) {
  if (args.length < 2) { console.log('Usage: node tools/shadow-pass.mjs <scene.yaml> <output-directory> [--light x,y,z]'); return; }
  await loadPosesFromDisk();
  await loadModelsFromDisk();
  const [input, out] = args, at = args.indexOf('--light');
  const state = readScene(load(await readFile(input, 'utf8')), size => size.every(n => Number.isInteger(n) && n >= 64 && n <= 4096));
  const [width, height] = state.resolution, cs = state.camera;
  const {rigs, animals, props} = await buildScene(state, {halo: false});   // shapes only: no drawn skins, no halo
  const actors = [...rigs, ...animals, ...props].map(body => body.actor);
  const camera = sceneCamera(cs, width, height);
  const light = at >= 0 ? new T.Vector3(...args[at + 1].split(',').map(Number)).normalize() : lightFromBehind(camera, new T.Vector3(...cs.target));
  if (light.y >= -0.05) throw new Error('the light must fall downwards (its y below -0.05)');
  await mkdir(out, {recursive: true});
  await writeFile(path.join(out, 'aether-shadow.png'), pngBytes(shadowMask(actors, camera, light, width, height), width, height, 1));
  const down = new T.Vector3(0, -1, 0);
  await writeFile(path.join(out, 'aether-contact.png'), pngBytes(shadowMask(actors, camera, down, width, height, CONTACT), width, height, 1));
  console.log(JSON.stringify({output: path.resolve(out), light: light.toArray().map(v => +v.toFixed(3))}));
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('shadow-pass.mjs')) await main(process.argv.slice(2));
