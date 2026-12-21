// Render one pose on a floor from the front, the side and three-quarter, to check where it meets the ground.
//   node tools/pose-views.mjs <pose in dist/poses/> <output-directory> [character] [--look bare]
// Front and side are orthographic with the floor drawn as a red line at y = 0: anything below the line sinks into
// the ground. The three-quarter view stands the figure on a grey floor slab whose top is y = 0.
import * as T from '../dist/vendor/three.module.js';
import {PRESETS} from '../dist/rig.js';
import {characterBounds, createCharacterRig} from '../dist/characters.js';
import {newScene, placeFigure} from '../dist/scene.js';
import {setLook} from '../dist/texture.js';
import {SoftwareRenderer} from '../dist/software.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {mkdir, writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import path from 'node:path';

const SIZE = [640, 640];

/** Encode RGBA pixels as a PNG file's bytes. */
function encodePng(rgba, w, h) {
  const crc = bytes => { let c = 0xffffffff; for (const byte of bytes) { c ^= byte; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); } return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(type, 4); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), body]))); return Buffer.concat([head, body, tail]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(w); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** The three cameras around the figure's box: front and side orthographic, three-quarter in perspective. */
function viewCameras(box) {
  const centre = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  const half = Math.max(size.x, size.y, size.z) * 0.58 + 0.06;
  const ortho = (from) => {
    const camera = new T.OrthographicCamera(-half, half, half, -half, 0.01, 100);
    camera.position.copy(centre).add(from);
    camera.lookAt(centre);
    return camera;
  };
  const quarter = new T.PerspectiveCamera(32, 1, 0.01, 100);
  const reach = half * 3.6;
  quarter.position.set(centre.x + reach * 0.62, Math.max(0.9, centre.y + reach * 0.42), centre.z + reach * 0.66);
  quarter.lookAt(centre.x, centre.y * 0.8, centre.z);
  return {front: ortho(new T.Vector3(0, 0, 8)), side: ortho(new T.Vector3(8, 0, 0)), quarter};
}

/** Draw the floor (y = 0) as a red line across an orthographic view. */
function drawFloorLine(pixels, camera, w, h) {
  const row = Math.round((1 - new T.Vector3(camera.position.x, 0, camera.position.z).project(camera).y) * h / 2);
  for (let y = row - 1; y <= row; y++) {
    if (y < 0 || y >= h) continue;
    for (let x = 0; x < w; x++) { const at = (y * w + x) * 4; pixels[at] = 230; pixels[at + 1] = 60; pixels[at + 2] = 50; }
  }
}

/** Render the pose's views into the output directory and give the files written. */
export async function renderPoseViews(poseKey, out, character, look) {
  const figure = newScene(poseKey, character).figures[0];
  const rig = createCharacterRig(figure.character);
  if (look) setLook(rig, look, null, (r, f) => placeFigure(r, f, false));
  placeFigure(rig, figure, false);
  rig.actor.updateMatrixWorld(true);
  const box = characterBounds(rig);
  const scene = new T.Scene();
  scene.add(rig.actor);
  const slab = new T.Mesh(new T.BoxGeometry(3, 0.02, 3, 24, 1, 24), new T.MeshStandardMaterial({color: 0x3a3f46}));
  slab.position.set(box.getCenter(new T.Vector3()).x, -0.01, box.getCenter(new T.Vector3()).z);
  const [w, h] = SIZE;
  let image;
  const canvas = {width: w, height: h, getContext: () => ({createImageData: (iw, ih) => ({width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4)}), putImageData: img => { image = img; }})};
  const renderer = new SoftwareRenderer(canvas);
  await mkdir(out, {recursive: true});
  const written = [];
  for (const [view, camera] of Object.entries(viewCameras(box))) {
    if (view === 'quarter') scene.add(slab); else slab.removeFromParent();
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (view !== 'quarter') drawFloorLine(image.data, camera, w, h);
    const file = path.join(out, `${poseKey}-${view}.png`);
    await writeFile(file, encodePng(image.data, w, h));
    written.push(file);
  }
  return written;
}

if (process.argv[1]?.endsWith('pose-views.mjs')) {
  await loadPosesFromDisk();
  const args = process.argv.slice(2);
  const lookAt = args.indexOf('--look');
  const look = lookAt >= 0 ? args.splice(lookAt, 2)[1] : undefined;
  const [poseKey, out = 'output', character] = args;
  if (!Object.hasOwn(PRESETS, poseKey ?? '')) {
    console.log('Usage: node tools/pose-views.mjs <pose> <output-directory> [character] [--look bare]');
    process.exit(poseKey ? 1 : 0);
  }
  console.log((await renderPoseViews(poseKey, out, character, look)).join('\n'));
}
