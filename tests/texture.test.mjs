// The textured look (dist/texture.js), with synthetic pictures: the drawn views are not part of the repository.
// The front "drawing" is the bare front render itself, so projecting it back must give the same picture.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createCharacterRig} from '../dist/characters.js';
import {placeFigure} from '../dist/scene.js';
import {SoftwareRenderer} from '../dist/software.js';
import {captureCameras, captureFigure, characterTextures, padBackdrop, setLook, VIEW_NAMES, viewCamera, viewWeight} from '../dist/texture.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const [w, h] = [256, 384], BACKDROP = 0x161e29;
const place = (rig, figure) => placeFigure(rig, figure, false);

function render(rig, camera) {
  let image;
  const canvas = {width: w, height: h, getContext() { return {createImageData: (a, b) => ({width: a, height: b, data: new Uint8ClampedArray(a * b * 4)}), putImageData(i) { image = i; }}; }};
  const scene = new T.Scene(); scene.add(rig.actor);
  const renderer = new SoftwareRenderer(canvas); renderer.setClearColor(BACKDROP); renderer.render(scene, camera);
  scene.remove(rig.actor);
  return image;
}

const rig = createCharacterRig('conan');
setLook(rig, 'bare'); place(rig, captureFigure('conan'));
assert.ok(rig.clothing.length > 0 && rig.clothing.every(piece => !piece.visible), 'the bare look hides the clothing');
const cameras = captureCameras(rig), front = viewCamera(cameras.front);
const drawnFront = render(rig, front);
const blue = {width: 4, height: 6, data: new Uint8ClampedArray(4 * 6 * 4).map((_, i) => [0, 0, 255, 255][i % 4])};

const textures = characterTextures({skin: [0, 255, 0], views: {front: {camera: cameras.front}, back: {camera: cameras.back}}}, {front: drawnFront, back: blue});
setLook(rig, 'textured', textures, place);
place(rig, captureFigure('conan'));
const textured = render(rig, front);
let body = 0, close = 0, fromBack = 0;
for (let i = 0; i < w * h * 4; i += 4) {
  const backdrop = drawnFront.data[i] === 0x16 && drawnFront.data[i + 1] === 0x1e && drawnFront.data[i + 2] === 0x29;
  if (backdrop) continue;
  body++;
  const off = Math.abs(textured.data[i] - drawnFront.data[i]) + Math.abs(textured.data[i + 1] - drawnFront.data[i + 1]) + Math.abs(textured.data[i + 2] - drawnFront.data[i + 2]);
  if (off <= 24) close++;
  if (textured.data[i + 2] > 200 && textured.data[i] < 60) fromBack++;
}
assert.ok(close / body > 0.9, `the textured front gives back the drawn front (${(100 * close / body).toFixed(1)}% of body pixels within 24)`);
assert.ok(fromBack / body < 0.02, `the back view hardly shows from the front (${(100 * fromBack / body).toFixed(1)}%)`);
console.log(`Textured front matches the drawn front (${(100 * close / body).toFixed(1)}% of body pixels) PASS`);

const torso = rig.skinParts.find(part => part.geometry.type === 'LatheGeometry'), views = rig.skinParts[0].material.userData && textures.views;
const spots = torso.geometry.attributes.capturePos, normals = torso.geometry.attributes.captureNormal, point = new T.Vector3(), normal = new T.Vector3(), seen = [0, 0, 0];
let behind = 0, fromBehind = 0;
for (let i = 0; i < normals.count; i++) {
  point.fromBufferAttribute(spots, i); normal.fromBufferAttribute(normals, i).normalize();
  if (normal.z < -0.5) { behind++; assert.equal(viewWeight(views[0], point, normal, seen)[2], 0, 'a point facing away from the front camera takes nothing from the front'); if (viewWeight(views[1], point, normal, seen)[2] > 0) fromBehind++; }
}
assert.ok(behind > 50 && fromBehind / behind > 0.7, `most of the back takes the back view (${fromBehind} of ${behind}; hair hides the rest)`);
const neck = rig.skinParts.find(part => part.geometry.type === 'CylinderGeometry' && part.parent === rig.joints.neck);
const throat = new T.Vector3(0, 0, 0.1).applyMatrix4(neck.matrixWorld);   // halfway up the neck, at its front
assert.ok(viewWeight(views[0], throat, new T.Vector3(0, 0, 1), seen)[2] > 0.5, 'the throat between two hidden rings of points is seen from the front');
console.log('Points facing away take nothing from the front view; the throat is seen PASS');

{
  const probe = createCharacterRig('yasmina'); setLook(probe, 'bare'); place(probe, captureFigure('yasmina'));
  const around = captureCameras(probe), corner = new T.Vector3();
  probe.actor.updateMatrixWorld(true);
  assert.deepEqual(Object.keys(around), VIEW_NAMES);
  VIEW_NAMES.forEach((name, i) => {
    const {position, target} = around[name], heading = Math.atan2(position[0] - target[0], position[2] - target[2]) * 180 / Math.PI;
    assert.ok(Math.abs(((heading - i * 45) % 360 + 540) % 360 - 180) < 0.01, `${name} looks from ${i * 45}°`);
    const camera = viewCamera(around[name]);
    let outside = 0;
    probe.actor.traverse(node => {
      if (!node.isMesh || !node.visible) return;
      const spots = node.geometry.attributes.position;
      for (let k = 0; k < spots.count; k++) { corner.fromBufferAttribute(spots, k).applyMatrix4(node.matrixWorld).project(camera); if (Math.abs(corner.x) > 1 || Math.abs(corner.y) > 1) outside++; }
    });
    assert.equal(outside, 0, `${name} frames the whole body`);
  });
  console.log('Eight capture cameras, one every 45°, each framing the whole body PASS');
}

const padded = padBackdrop({width: 3, height: 1, data: new Uint8ClampedArray([200, 200, 200, 255, 120, 80, 60, 255, 200, 200, 200, 255])});
assert.deepEqual([...padded.data], [120, 80, 60, 255, 120, 80, 60, 255, 120, 80, 60, 255]);
console.log('The backdrop takes the nearest body colour PASS');

setLook(rig, 'mannequin', null, place);
assert.ok(rig.skinParts.every(part => part.material === part.userData.ownMaterial) && rig.clothing.every(piece => piece.visible), 'the mannequin look restores the build');
console.log('The mannequin look restores clothing and materials PASS');
