// Render a scene headless: node render.mjs <scene.yaml|a pose in dist/poses/> [output-directory]
// Writes the colour, depth, ink, mask and OpenPose pictures, each figure's keypoints and the resolved scene; with a
// background picture in the scene, the colour picture over it too; with AETHER_FLAT=1, the unlit skin and the skin
// coordinate of each pixel (texturing/patch-skin.mjs writes a repainted flat picture back into the skin); with close-ups
// that have pictures, the close-ups laid onto the figures; with --closeup <name>, every pass from that close-up's camera;
// with --beats, every beat of the scene into its own folder and beats.json (B-23); with --solve-only, the solved scene,
// keypoints and report alone, no pictures (B-25). Errors print as one line and a hint
// (node/hints.mjs); --debug adds the stack.
import * as T from './dist/vendor/three.module.js';
import {load, dump} from './dist/vendor/js-yaml.mjs';
import {PRESETS} from './dist/rig.js';
import {newScene, readScene} from './dist/scene.js';
import {sceneForFile} from './dist/scene-defaults.js';
import {renderSize, studioSize, studioSizesText} from './dist/resolutions.js';
import {buildScene, sceneCamera} from './dist/build-scene.js';
import {texturesFor} from './node/textures-node.mjs';
import {loadPosesFromDisk} from './node/poses.mjs';
import {loadModelsForScene, loadModelsFromDisk} from './node/models-node.mjs';
import {loadLocalFiles} from './node/local-node.mjs';
import {readPng} from './node/png-read.mjs';
import {pngBytes} from './node/png-write.mjs';
import {backgroundPass, colourPass, depthPass, flatPass, inkPass, keypoints, maskPass, posePass, softwareView} from './dist/passes.js';
import {closeupViews, layCloseups} from './node/closeups.mjs';
import {reportError} from './node/hints.mjs';
import {beatScene} from './dist/beats.js';
import {stageScene} from './dist/stage.js';
import {STRICT_DEPTH} from './dist/constraints/overlap.js';
import {solveWorld} from './dist/constraints/solve.js';
import {showBalls} from './dist/ball-view.js';
import {pickWords, runPick} from './node/pick-cli.mjs';
import {revisionOf} from './dist/pick.js';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {overLimit} from './dist/constraints/skin-report.js';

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

/** Look through the named close-up's camera instead of the scene's. */
function useCloseupCamera(state, name) {
  const closeup = (state.closeups || []).find(c => c.name === name);
  ensure(closeup, 'No close-up named ' + name);
  const {shot, roll, ...camera} = state.camera;   // the close-up's own camera, its own roll or none (B-19)
  state.camera = {...camera, ...structuredClone(closeup.camera), fov: Math.max(15, closeup.camera.fov), projection: 'perspective'};   // a copy: no YAML anchors   // the scene camera's floor
}

/** The scene's close-ups that have pictures, laid onto shown (node/closeups.mjs): the picture and where they were used. */
async function closeupPass(state, input, scene, camera, zbuf, shown, w, h) {
  const drawn = state.closeups.filter(c => c.file);   // a close-up with no picture yet is only a place
  const pictures = await Promise.all(drawn.map(c => readPng(path.resolve(path.dirname(input), c.file))));
  const laid = layCloseups({camera, zbuf, w, h, base: shown, views: closeupViews(scene, drawn.map((c, k) => ({...c, picture: pictures[k]})))});
  const grey = new Uint8ClampedArray(w * h * 4);
  laid.mask.forEach((m, i) => grey.set([m, m, m, 255], i * 4));
  return {rgba: laid.rgba, mask: grey};
}

/** Warn when the size is one the studio cannot open; with --strict refuse it. */
function checkStudioSize([w, h]) {
  if (studioSize([w, h])) return;
  const message = `resolution ${w}x${h} will not open in the studio (it offers ${studioSizesText()})`;
  ensure(!strict, message);
  console.error(`warning: ${message}`);
}

/** Render one scene or preset into the output folder (from the named close-up's camera when closeupName is given). */
async function render(input, out, closeupName) {
  const preset = Object.hasOwn(PRESETS, input);
  const raw = preset ? null : load(await readFile(input, 'utf8'));
  await (preset ? loadModelsFromDisk() : loadModelsForScene(raw));   // only what the scene names: skins are slow to decode
  const state = preset ? newScene(input) : readScene(raw, renderSize);
  if (!preset) await loadLocalFiles(state, [path.dirname(input)]);   // B-22: local: characters and props, beside the scene or in dist/models/
  if (beatsWanted) return renderBeats(state, input, out);
  return (await renderState(state, {input, preset, out, closeupName})).solved;
}

/** Render every beat of a read scene into out/<beat>/ and write out/beats.json: each beat's name, shot, narration
 * flag, pass files and constraint misses. Returns the misses of all beats together. */
async function renderBeats(state, input, out) {
  ensure(state.beats?.length, 'the scene has no beats: add beats: [{name, shot}, ...] or render without --beats');
  const done = [];
  for (const beat of state.beats) {
    const shown = readScene(beatScene(state, beat), renderSize);
    console.error(`beat ${beat.name}:`);
    const {solved, files} = await renderState(shown, {input, preset: false, out: path.join(out, beat.name), quiet: true});
    done.push({name: beat.name, shot: beat.shot, narration: beat.narration ?? false, passes: files.map(file => `${beat.name}/${file}`),
      missed: solved?.missed ?? 0, report: solved?.report ?? []});
  }
  await writeFile(path.join(out, 'beats.json'), JSON.stringify({beats: done}, null, 2));
  console.log(JSON.stringify({output: path.resolve(out), beats: done.map(({name, missed}) => ({name, missed}))}, null, 2));
  return {missed: done.reduce((sum, beat) => sum + beat.missed, 0)};
}

/** Render a read scene into the output folder; quiet leaves out the summary. Returns the solve and the files written. */
async function renderState(state, {input, preset, out, closeupName, quiet}) {
  checkStudioSize(state.resolution);
  const built = await buildScene(state, {texturesFor});
  const {solved, bounds, lines} = solveAndFrame(state, built, {input, preset, closeupName});
  if (picking.pick || picking.inspect) return {solved, files: await writePick(state, built, out)};   // brief 954
  const files = solveOnly ? await writeSolved(state, built, lines, out) : await writePasses(state, built, bounds, {input, preset, out, closeupName});
  if (!quiet) console.log(JSON.stringify({output: path.resolve(out), resolution: state.resolution, passes: ['rgb', 'depth', 'ink', 'pose'], renderer: 'cpu',
    ...(solved ? {constraints: {missed: solved.missed}} : {}), ...(solveOnly ? {passes: [], files} : {})}, null, 2));   // B-27: the report prints once, above
  return {solved, files};
}

/** Solve a built scene's constraints and set its camera: the shot, a preset's framing or a close-up's; prints the report. */
function solveAndFrame(state, built, {input, preset, closeupName}) {
  const {solved, bounds, lines, overlap, past} = stageScene(state, built);
  for (const line of lines) console.error(line);
  if (strict && overLimit(past)) overlapFailed = `a part is ${(past * 10).toFixed(1)} mm past the one 0.5 cm limit on the real skin (skin: lines)`;   // B-37; 978-R1-06: any depth over the limit fails
  else if (strict && past === null && overlap > STRICT_DEPTH) overlapFailed = `a body is ${overlap.toFixed(1)} cm inside another (over ${STRICT_DEPTH} cm)`;
  if (preset) presetCamera(state, input, bounds);
  if (closeupName) useCloseupCamera(state, closeupName);
  checkCamera(state.camera);
  return {solved, bounds, lines};
}

/** Answer --pick or --inspect on a solved, framed scene (brief 954): pick.json and pick-crop.png, or inspect.json. */
async function writePick(state, built, out) {
  const [w, h] = state.resolution, camera = sceneCamera(state.camera, w, h);
  await mkdir(out, {recursive: true});
  const answer = await runPick(picking, {state, rigs: built.rigs, camera, size: [w, h], sceneText: dump(sceneForFile(state)), out,
    colourOf: () => colourPass(softwareView(w, h), built.scene, camera)});
  console.log(JSON.stringify(answer, null, 2));
  return picking.pick ? ['pick.json', 'pick-crop.png'] : ['inspect.json'];
}

/** The solved scene as a file to draw again unchanged (978-R1-07): the same figures, joints and camera with no
 * constraints, so nothing is solved again, and no report (drawing it writes its own). */
const posedForFile = state => { const {constraints, constraint_report: report, ...posed} = sceneForFile(state); return posed; };

/** Write a solved, framed scene with no pictures (--solve-only, B-25): scene.yaml, posed.yaml, keypoints.json and report.txt. */
async function writeSolved(state, built, lines, out) {
  const [w, h] = state.resolution;
  await mkdir(out, {recursive: true});
  await writeFile(path.join(out, 'scene.yaml'), dump(sceneForFile(state)));
  await writeFile(path.join(out, 'posed.yaml'), dump(posedForFile(state)));
  await writeFile(path.join(out, 'keypoints.json'), JSON.stringify(keypoints(built.rigs, sceneCamera(state.camera, w, h), w, h)));
  await writeFile(path.join(out, 'report.txt'), lines.map(line => line + '\n').join(''));
  return ['scene.yaml', 'posed.yaml', 'keypoints.json', 'report.txt'];
}

/** Draw every pass of a solved, framed scene into the output folder; returns the file names written. */
async function writePasses(state, built, bounds, {input, preset, out, closeupName}) {
  const {scene, rigs} = built;
  const [w, h] = state.resolution;
  const files = [], camera = sceneCamera(state.camera, w, h), view = softwareView(w, h);
  const write = (name, pixels) => { files.push(name); return writeFile(path.join(out, name), pngBytes(pixels, w, h)); };
  await mkdir(out, {recursive: true});
  const colour = colourPass(view, scene, camera);
  const zbuf = view.renderer.zbuf.slice();   // each pixel's depth in the colour pass, for the close-ups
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
  let shown = colour;
  if (state.background && !preset) await write('aether-scene.png', shown = backgroundPass(colour, mask, await readPng(path.resolve(path.dirname(input), state.background.file)), w, h));
  if (state.closeups?.some(c => c.file) && !preset && !closeupName) {
    const laid = await closeupPass(state, input, scene, camera, zbuf, shown, w, h);
    await write('aether-closeups.png', laid.rgba);
    await write('aether-closeups-mask.png', laid.mask);
  }
  if (ballsWanted) {   // B-38: the figures as their ball bodies, overlaps in red; then each figure's balls alone
    const world = solveWorld(state, built), shown = showBalls(world, scene);
    await write('aether-balls.png', colourPass(view, scene, camera));
    shown.restore();
    console.error(shown.line);
    if (state.figures.length > 1) for (const [i, figure] of state.figures.entries()) {
      const alone = showBalls(world, scene, i);
      await write(`aether-balls-${figure.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, colourPass(view, scene, camera));
      alone.restore();
    }
  }
  await write('aether-pose.png', posePass(rigs, camera, w, h));   // a human skeleton per figure; animals have none
  await writeFile(path.join(out, 'keypoints.json'), JSON.stringify(keypoints(rigs, camera, w, h)));
  const text = dump(sceneForFile(state));
  await writeFile(path.join(out, 'scene.yaml'), text);
  await writeFile(path.join(out, 'posed.yaml'), dump(posedForFile(state)));   // 978-R1-07: draw this to get the same picture again
  await writeFile(path.join(out, 'revision.txt'), revisionOf(text, camera, [w, h], rigs) + '\n');   // brief 954: --pick --revision checks it
  files.push('keypoints.json', 'scene.yaml', 'posed.yaml', 'revision.txt');
  return files;
}

const OPTIONS = ['--strict', '--debug', '--beats', '--solve-only', '--balls'];
const ballsWanted = process.argv.includes('--balls');   // B-38
/** B-36: each character's ball body is fitted once and kept here between runs (a cache: delete it to fit again). */
const BALLS = path.join(os.tmpdir(), 'aether-balls');
globalThis.aetherBallStore = {
  get: key => { try { return JSON.parse(fs.readFileSync(path.join(BALLS, `${key}.json`), 'utf8')); } catch { return null; } },
  set: (key, value) => { fs.mkdirSync(BALLS, {recursive: true}); fs.writeFileSync(path.join(BALLS, `${key}.json`), JSON.stringify(value)); },
};
let overlapFailed = null;   // B-25: --strict fails on an overlap deeper than 3 cm
const solveOnly = process.argv.includes('--solve-only');   // B-25: the solved scene, keypoints and report, no pictures
const strict = process.argv.includes('--strict'), debug = process.argv.includes('--debug'), beatsWanted = process.argv.includes('--beats');
let picking = {pick: null, inspect: null, rest: process.argv.slice(2)};   // brief 954: --pick, --only, --inspect, --revision
try { picking = pickWords(process.argv.slice(2)); } catch (error) { reportError(error, false); process.exit(1); }
const argv = picking.rest.filter(arg => !OPTIONS.includes(arg));
const flag = argv.indexOf('--closeup'), closeupName = flag >= 0 ? argv[flag + 1] : null;
const args = flag >= 0 ? argv.filter((_, i) => i !== flag && i !== flag + 1) : argv;
if (args.includes('--help') || args.length === 0) console.log('Usage: node render.mjs <scene.yaml|a pose in dist/poses/> [output-directory] [--strict: refuse a size the studio cannot open; exit 1 when a constraint is missed or, in a solved scene, any part is over 0.5 cm into a skin (the skin: lines); else a body over 3 cm inside another] [--beats: every beat into <output>/<beat>/ and beats.json] [--closeup <name>: every pass from that close-up\'s camera] [--solve-only: only scene.yaml, keypoints.json and report.txt, no pictures] [--balls: also aether-balls.png, each figure as its collision balls, a ball in another body red (the second figure\'s magenta), a forearm or hand ball in its own trunk orange, and aether-balls-<figure>.png with one figure\'s balls alone] [--pick x,y [--only <figure>]: what that pixel shows, as an anchor to save, into pick.json and pick-crop.png] [--inspect <figure>.<anchor>: where an anchor is now, into inspect.json] [--revision <r>: refuse a pick if the scene is no longer the render\'s revision.txt] [--debug: the stack with an error]');
else {
  try {
    ensure(flag < 0 || (closeupName && !closeupName.startsWith('--')), '--closeup needs a close-up name');
    await loadPosesFromDisk();
    const solved = await render(args[0], args[1] || 'output', closeupName);
    if (strict && solved?.missed) {
      console.error(`${solved.missed} constraint(s) missed`);
      process.exitCode = 1;
    }
    if (overlapFailed) {
      console.error(overlapFailed);
      process.exitCode = 1;
    }
  } catch (error) {
    reportError(error, debug);
    process.exitCode = 1;
  }
}
