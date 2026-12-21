// Capture scenes for a character's textured look: the bare body in the capture pose, framed by front, back, left and
// right cameras. Writes <view>.yaml for each (render or draw them with render.mjs / draw.mjs) and prints the cameras
// for the character file's texture entry.
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {dump} from '../dist/vendor/js-yaml.mjs';
import {CHARACTERS, createCharacterRig} from '../dist/characters.js';
import {newScene, placeFigure} from '../dist/scene.js';
import {captureCameras, captureFigure, setLook, VIEW_NAMES} from '../dist/texture.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {loadModelsFromDisk} from '../node/models-node.mjs';

const [id, out] = process.argv.slice(2);
if (!id || !out || !CHARACTERS[id]?.build) { console.log('Usage: node texturing/capture.mjs <character with a body> <output-directory>'); process.exit(2); }
await loadPosesFromDisk();
await loadModelsFromDisk();
const figure = captureFigure(id), rig = createCharacterRig(id);
setLook(rig, 'bare'); placeFigure(rig, figure, false);
const cameras = captureCameras(rig);
await mkdir(out, {recursive: true});
for (const view of VIEW_NAMES) {
  const scene = {...newScene(), figures: [figure], active: 0, halo: false, floor: false, resolution: cameras[view].size,
    camera: {...cameras[view], projection: 'perspective', orthoScale: 3.6}};
  await writeFile(path.join(out, view + '.yaml'), dump(scene));
}
console.log(JSON.stringify({cameras}, null, 1));
