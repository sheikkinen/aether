// One handle for outside code (B-34 phase 2): read a scene, solve it, render its pictures and read its report, with
// hooks at three stages. The same calls in the browser (window.aether on the render page and in the studio) and in
// Node (node/api-node.mjs), so a script a model writes runs in both and gives the same pixels.
//
//   const scene = await aether.read(yamlText);         // checked; throws with the reason
//   aether.on('built', ({scene3d}) => { ... });          // three.js scene, before the solve: add things to it
//   aether.on('drawn', ({pass, pixels}) => pixels);      // each picture; return new RGBA pixels to replace it
//   const {missed, report} = await aether.solve();
//   const {width, height, pictures} = await aether.render({passes: ['rgb', 'depth']});
//
// The environment gives what differs: loading models and local files, and the textured looks.
import {load, dump} from './vendor/js-yaml.mjs';
import {readScene} from './scene.js';
import {sceneForFile} from './scene-defaults.js';
import {renderSize} from './resolutions.js';
import {buildScene, sceneCamera} from './build-scene.js';
import {stageScene} from './stage.js';
import {colourPass, depthPass, inkPass, keypoints, maskPass, posePass, softwareView} from './passes.js';

export const STAGES = Object.freeze(['built', 'solved', 'drawn']);
export const PASS_NAMES = Object.freeze(['rgb', 'depth', 'ink', 'mask', 'pose']);

function demand(ok, message) { if (!ok) throw Error(message); }

/** A close-up's camera as a scene camera entry, as render.mjs --closeup takes it. */
function closeupCamera(state, name) {
  const closeup = (state.closeups ?? []).find(each => each.name === name);
  demand(closeup, `No close-up named ${name}: the scene's are ${(state.closeups ?? []).map(each => each.name).join(', ') || 'none'}`);
  const {shot, roll, ...camera} = state.camera;
  return {...camera, ...structuredClone(closeup.camera), fov: Math.max(15, closeup.camera.fov), projection: 'perspective'};
}

/** Every asked pass of a staged scene, in the order that lets ink and mask reuse the colour and depth pictures. */
function drawPasses(state, built, bounds, entry, wanted) {
  const [w, h] = state.resolution, camera = sceneCamera(entry, w, h), view = softwareView(w, h), drawn = {};
  const colour = () => (drawn.rgb ??= colourPass(view, built.scene, camera));
  const depth = () => (drawn.depth ??= depthPass(view, built.scene, camera, bounds));
  const makers = {rgb: colour, depth, ink: () => inkPass(colour(), depth(), w, h), mask: () => maskPass(depth(), w, h), pose: () => posePass(built.rigs, camera, w, h)};
  return {camera, pictures: Object.fromEntries(wanted.map(pass => [pass, makers[pass]()]))};
}

/** A handle on one scene at a time. env: {prepare(raw) before the scene is checked, after(state) once it is,
 * texturesFor(character)}; each optional. */
export function createAether(env = {}) {
  const hooks = Object.fromEntries(STAGES.map(stage => [stage, []]));
  let state = null, built = null, staged = null;

  const run = async (stage, event) => {
    for (const hook of hooks[stage]) {
      const answer = await hook(event);
      if (stage === 'drawn' && answer !== undefined) {
        demand(answer?.length === event.pixels.length, `a drawn hook must return RGBA pixels of ${event.width} by ${event.height} (or nothing)`);
        event.pixels = answer;
      }
    }
  };
  const needScene = () => demand(state, 'read a scene first: await aether.read(yamlText)');

  return {
    stages: STAGES,
    passes: PASS_NAMES,

    /** Read and check a scene (YAML text or a parsed object); gives the scene as it would be saved. A read that fails
     * keeps the scene before it, built and solved as it was. */
    async read(scene) {
      const raw = typeof scene === 'string' ? load(scene) : structuredClone(scene);
      await env.prepare?.(raw);
      const checked = readScene(raw, renderSize);
      await env.after?.(checked);
      state = checked;
      built = staged = null;
      return sceneForFile(structuredClone(state));
    },

    /** Build and solve the read scene: {missed, report}. The built hooks run before the solve, the solved hooks after.
     * A solve that fails leaves nothing staged, so the next render solves again. */
    async solve() {
      needScene();
      built = staged = null;
      built = await buildScene(state, {texturesFor: env.texturesFor ?? null});
      await run('built', {scene3d: built.scene, rigs: built.rigs, state});
      staged = stageScene(state, built);
      const answer = {missed: staged.solved?.missed ?? 0, report: staged.lines.slice()};
      await run('solved', {...answer, scene3d: built.scene, rigs: built.rigs, state});
      return answer;
    },

    /** Draw the asked passes (default rgb, depth, pose) through the scene's camera or a named close-up's; solves first
     * if needed. Each picture goes through the drawn hooks. {width, height, pictures: {pass: RGBA}, keypoints}. */
    async render({passes = ['rgb', 'depth', 'pose'], closeup = null} = {}) {
      needScene();
      for (const pass of passes) demand(PASS_NAMES.includes(pass), `unknown pass ${pass}; the passes are ${PASS_NAMES.join(', ')}`);
      if (!staged) await this.solve();
      const entry = closeup ? closeupCamera(state, closeup) : state.camera, [width, height] = state.resolution;
      const {camera, pictures} = drawPasses(state, built, staged.bounds, entry, passes);
      for (const pass of passes) {
        const event = {pass, pixels: pictures[pass], width, height, state};
        await run('drawn', event);
        pictures[pass] = event.pixels;
      }
      return {width, height, pictures, keypoints: keypoints(built.rigs, camera, width, height)};
    },

    /** The report of the last solve, one line each (empty before a solve). */
    report: () => (staged ? staged.lines.slice() : []),

    /** The scene as it would be saved (solved joints and camera once solved), as an object and as YAML text. */
    get scene() { return state ? sceneForFile(structuredClone(state)) : null; },
    sceneText: () => (state ? dump(sceneForFile(state)) : ''),

    /** Call fn at a stage (built, solved, drawn); gives a function that removes it. */
    on(stage, fn) {
      demand(STAGES.includes(stage), `unknown stage ${stage}; the stages are ${STAGES.join(', ')}`);
      demand(typeof fn === 'function', 'aether.on(stage, fn) needs a function');
      hooks[stage].push(fn);
      return () => { hooks[stage] = hooks[stage].filter(each => each !== fn); };
    },
  };
}
