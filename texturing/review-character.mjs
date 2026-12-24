// Review scenes for a character's look (brief 947, 2026-12-20): every pose Aether offers seen from four angles, and
// close-ups of the parts a skin is checked on, each close-up once in the look and once bare (where the body's own
// features are). Writes <folder>/<pose>-<angle>.yaml and <folder>/part-<part>-<look|bare>.yaml, then renders each
// into <folder>/out/<name>/ with render.mjs. A reviewer reads the pictures; tools/aether/review_sheets.py (game-engine)
// lays them out as sheets.
// Usage: node texturing/review-character.mjs <character> <folder> [look, default textured] [skin, default the first]
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {CHARACTERS, characterBounds, createCharacterRig} from '../dist/characters.js';
import {newScene, placeFigure} from '../dist/scene.js';
import {captureFigure} from '../dist/texture.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {loadModelsFromDisk} from '../node/models-node.mjs';

const ANGLES = {front: 0, threeQuarter: 45, side: 90, back: 180};   // degrees round the figure from its front
const FOV = 28, SIZE = [768, 768], MARGIN = 1.15;
// [part, camera position, target], metres, the figure in the capture pose (arms out, feet apart) facing +Z
const PARTS = [
  ['face', [0, 1.56, 0.7], [0, 1.56, 0.05]], ['head-left', [0.7, 1.56, 0.03], [0, 1.56, 0.03]],
  ['head-right', [-0.7, 1.56, 0.03], [0, 1.56, 0.03]], ['head-back', [0, 1.56, -0.7], [0, 1.56, 0.03]],
  ['chest', [0, 1.22, 1.3], [0, 1.22, 0]], ['belly', [0, 1.0, 0.9], [0, 1.0, 0]], ['groin', [0, 0.85, 0.8], [0, 0.85, 0]],
  ['spine', [0, 1.2, -1.1], [0, 1.2, 0]], ['buttocks', [0, 0.9, -0.9], [0, 0.9, 0]], ['side-torso', [1.1, 1.1, 0.05], [0, 1.1, 0.05]],
];

/** A camera looking at the posed figure from `degrees` round it, far enough back for the whole body. */
function cameraAround(rig, degrees) {
  rig.actor.updateMatrixWorld(true);
  const box = characterBounds(rig), centre = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  const radius = size.length() / 2 * MARGIN, distance = radius / Math.sin(FOV / 2 * Math.PI / 180), turn = degrees * Math.PI / 180;
  const position = centre.clone().add(new T.Vector3(Math.sin(turn), 0.15, Math.cos(turn)).normalize().multiplyScalar(distance));
  const round = v => v.toArray().map(x => Math.round(x * 1e4) / 1e4);
  return {position: round(position), target: round(centre), fov: FOV, projection: 'perspective', orthoScale: 3.6};
}

/** Write one scene file of `figure` seen by `camera`. */
async function writeScene(file, figure, camera) {
  await writeFile(file, dump({...newScene(), figures: [figure], active: 0, halo: false, floor: false, resolution: SIZE, camera}));
}

/** Write and render the review scenes of character `id` in `look` into `folder`. */
async function review(id, folder, look, skin) {
  const worn = skin ? {skin} : {};
  await loadPosesFromDisk(); await loadModelsFromDisk();
  await mkdir(path.join(folder, 'out'), {recursive: true});
  const poses = load(await readFile(new URL('../dist/poses/index.yaml', import.meta.url), 'utf8')).map(file => file.replace(/\.yaml$/, ''));
  const names = [];
  for (const pose of poses) {
    const figure = {...newScene(pose, id).figures[0], look, ...worn}, rig = createCharacterRig(id);
    placeFigure(rig, figure, false);
    for (const [angle, degrees] of Object.entries(ANGLES)) {
      await writeScene(path.join(folder, `${pose}-${angle}.yaml`), figure, cameraAround(rig, degrees)); names.push(`${pose}-${angle}`);
    }
  }
  for (const [part, position, target] of PARTS) for (const shown of [look, 'bare']) {
    const camera = {position, target, fov: FOV, projection: 'perspective', orthoScale: 3.6};
    const name = `part-${part}-${shown === 'bare' ? 'bare' : 'look'}`;
    await writeScene(path.join(folder, name + '.yaml'), {...captureFigure(id), look: shown, ...(shown === 'bare' ? {} : worn)}, camera); names.push(name);
  }
  for (const name of names)
    execFileSync(process.execPath, [new URL('../render.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), path.join(folder, name + '.yaml'), path.join(folder, 'out', name)], {stdio: 'ignore'});
  console.log('rendered', names.length, 'pictures into', path.join(folder, 'out'), '- poses:', poses.join(' '));
}

const [id, folder, look = 'textured', skin] = process.argv.slice(2);
if (!folder || !CHARACTERS[id]?.build) { console.log('Usage: node texturing/review-character.mjs <character with a body> <folder> [look]'); process.exit(2); }
await review(id, folder, look, skin);
