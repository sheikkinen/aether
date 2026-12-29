// The render page (B-24): render.html#yaml=<scene> solves and draws the scene with the CPU renderer render.mjs uses
// (no WebGL needed), shows the colour, depth and pose pictures side by side with a Download PNG link each, and writes
// the report and any error with its hint as plain text, for an agent that reads the page instead of the pictures.
// B-27: each named close-up follows the main pictures, seen from its own camera; #closeup=<name>& draws only that one.
import {load} from './vendor/js-yaml.mjs';
import {readScene} from './scene.js';
import {renderSize} from './resolutions.js';
import {buildScene, sceneCamera} from './build-scene.js';
import {beatScene} from './beats.js';
import {stageScene} from './stage.js';
import {colourPass, depthPass, posePass, softwareView} from './passes.js';
import {errorLines, sceneFromHash} from './render-link.js';
import {loadForScene, loadServedLocals, texturesFor} from './page-files.js';
import {pageAether} from './api-page.js';
import {painted, solvedWords, solvingWords} from './solving-status.js';

const $ = id => document.getElementById(id);
const PASSES = [['rgb', 'Colour'], ['depth', 'Depth'], ['pose', 'Pose']];
const pause = () => new Promise(done => setTimeout(done, 0));   // let the page show its text between pictures

/** Add a line of text to the report. */
function say(line) {
  $('report').textContent += line + '\n';
}

/** The three pictures of a built, staged scene seen through a scene camera entry: [[id, pixels]]. */
function passesThrough(state, built, bounds, entry) {
  const [w, h] = state.resolution, camera = sceneCamera(entry, w, h), view = softwareView(w, h);
  return [['rgb', colourPass(view, built.scene, camera)], ['depth', depthPass(view, built.scene, camera, bounds)], ['pose', posePass(built.rigs, camera, w, h)]];
}

/** A named close-up's camera as a scene camera entry (render.mjs --closeup's): its own place, aim and roll. */
function closeupEntry(state, closeup) {
  const {shot, roll, ...camera} = state.camera;
  return {...camera, ...structuredClone(closeup.camera), fov: Math.max(15, closeup.camera.fov), projection: 'perspective'};
}

/** Draw one read scene: {lines, missed, pictures: [[id, pixels]], size, closeups: [[name, pictures]]}; with `only`,
 * the pictures are that close-up's alone (an error when the scene has no close-up of that name). */
async function drawScene(state, only = null) {
  const built = await buildScene(state, {texturesFor});
  const {solved, bounds, lines} = stageScene(state, built), closeups = state.closeups ?? [];
  if (only && !closeups.some(c => c.name === only)) throw Error(`No close-up named ${only}: the scene's are ${closeups.map(c => c.name).join(', ') || 'none'}`);
  const shown = only ? [] : closeups;
  const pictures = only ? passesThrough(state, built, bounds, closeupEntry(state, closeups.find(c => c.name === only))) : passesThrough(state, built, bounds, state.camera);
  return {lines, missed: solved?.missed ?? 0, pictures, size: state.resolution, closeups: shown.map(c => [c.name, passesThrough(state, built, bounds, closeupEntry(state, c))])};
}

/** A canvas showing RGBA pixels, and a Download PNG link for it named aether-<pass>.png (prefixed by the beat). */
function pictureFigure([id, pixels], [w, h], prefix) {
  const canvas = Object.assign(document.createElement('canvas'), {width: w, height: h});
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  const link = Object.assign(document.createElement('a'), {textContent: 'Download PNG', download: `${prefix}aether-${id}.png`, href: '#'});
  canvas.toBlob(blob => { link.href = URL.createObjectURL(blob); });
  const caption = document.createElement('figcaption');
  caption.append(`${PASSES.find(([pass]) => pass === id)[1]} · `, link);
  const figure = document.createElement('figure');
  figure.append(canvas, caption);
  return figure;
}

/** A row of pictures under a heading (none: no heading). */
function showRow(pictures, size, heading, prefix) {
  const row = Object.assign(document.createElement('section'), {className: 'row'});
  if (heading) row.append(Object.assign(document.createElement('h2'), {textContent: heading}));
  row.append(...pictures.map(picture => pictureFigure(picture, size, prefix)));
  $('pictures').append(row);
}

/** Show one drawn scene as a row of its pictures under a heading, a row per close-up, and its report lines. */
function showDrawn(drawn, heading, prefix) {
  showRow(drawn.pictures, drawn.size, heading, prefix);
  for (const [name, pictures] of drawn.closeups) showRow(pictures, drawn.size, `close-up ${name}`, `${prefix}closeup-${name}-`);
  if (heading) say(heading + ':');
  drawn.lines.forEach(say);
  if (!drawn.lines.length) say('(no constraints)');
}

/** Read the link, load what the scene names, draw it (or each beat) and say how it went. */
async function renderFromLink() {
  const {yaml, beats, closeup} = await sceneFromHash(location.hash);
  $('scene').textContent = yaml;
  await loadForScene(yaml);
  const state = readScene(load(yaml), renderSize);
  await loadServedLocals(state);
  const shown = beats ? beatsOf(state) : [[null, state]];
  let missed = 0;
  for (const [name, scene] of shown) {
    const started = new Date();
    $('status').textContent = 'Status: ' + solvingWords(started, name ? `solving beat ${name}` : 'solving');   // B-35
    await pause();
    await painted();
    const drawn = await drawScene(scene, closeup);
    $('solved').textContent += (name ? `beat ${name}: ` : 'Solve: ') + solvedWords(started, new Date(), 'solved and drawn') + '\n';
    missed += drawn.missed;
    const heading = closeup ? `close-up ${closeup}` : name && `beat ${name} (${scene.camera.shot ? shotWords(scene) : 'camera'})`;
    showDrawn(drawn, name && closeup ? `beat ${name}, ${heading}` : heading, (name ? name + '-' : '') + (closeup ? `closeup-${closeup}-` : ''));
  }
  return missed;
}

/** Each beat of a read scene as [name, its read scene]; an error when it has none. */
function beatsOf(state) {
  if (!state.beats?.length) throw Error('the scene has no beats: add beats: [{name, shot}, ...] or open the link without beats&');
  return state.beats.map(beat => [beat.name, readScene(beatScene(state, beat), renderSize)]);
}

/** A read shot in short words, for a beat's heading. */
const shotWords = scene => [scene.camera.shot.size, scene.camera.shot.angle, scene.camera.shot.side].join(', ');

/** Show the version line, render, and end with a status line an agent can wait for. */
async function main() {
  const version = await fetch('version.txt').then(answer => answer.ok ? answer.text() : 'local build', () => 'local build');
  $('version').textContent = `Aether ${version.trim()} · CPU renderer (no WebGL needed)`;
  try {
    const missed = await renderFromLink();
    $('status').textContent = missed ? `Status: done, ${missed} constraint${missed === 1 ? '' : 's'} missed (see the report)` : 'Status: done, nothing missed';
  } catch (error) {
    errorLines(error).forEach(say);
    $('status').textContent = 'Status: error (see the report)';
  }
  document.title = 'Aether render: ' + $('status').textContent.replace('Status: ', '');
}

window.aether = pageAether();   // B-34: the handle for outside code (dist/api.js)
window.addEventListener('hashchange', () => location.reload());
main();
