// The outside-code handle in Node (B-34 phase 2): dist/api.js with models, poses, local files and textured looks
// loaded from disk, as render.mjs loads them. A scene's local files are looked for in `folder` (default: here).
//
//   import {aetherNode} from './node/api-node.mjs';
//   const aether = await aetherNode({folder: 'examples'});
//   await aether.read(await readFile('examples/all-features.yaml', 'utf8'));
//   const {pictures} = await aether.render({passes: ['rgb']});
import {createAether} from '../dist/api.js';
import {texturesFor} from './textures-node.mjs';
import {loadPosesFromDisk} from './poses.mjs';
import {loadModelsForScene} from './models-node.mjs';
import {loadLocalFiles} from './local-node.mjs';

let posesLoaded = null;

/** A handle that loads what each scene names from disk; folder is where a scene's local: files are looked for. */
export async function aetherNode({folder = '.'} = {}) {
  await (posesLoaded ??= loadPosesFromDisk());
  return createAether({
    prepare: raw => loadModelsForScene(raw),
    after: state => loadLocalFiles(state, [folder]),
    texturesFor,
  });
}
