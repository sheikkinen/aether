// The render page (B-24): render.html#yaml=<scene> solves and draws the scene with the CPU renderer render.mjs uses
// (no WebGL needed), shows the colour, depth and pose pictures side by side with a Download PNG link each, and writes
// the report and any error with its hint as plain text, for an agent that reads the page instead of the pictures.
import {load} from './vendor/js-yaml.mjs';
import {readScene} from './scene.js';
import {renderSize} from './resolutions.js';
import {buildScene, sceneCamera} from './build-scene.js';
import {beatScene} from './beats.js';
import {stageScene} from './stage.js';
import {colourPass, depthPass, posePass, softwareView} from './passes.js';
import {errorLines, sceneFromHash} from './render-link.js';
import {loadForScene, loadServedLocals, texturesFor} from './page-files.js';

const $ = id => document.getElementById(id);
const PASSES = [['rgb', 'Colour'], ['depth', 'Depth'], ['pose', 'Pose']];
const pause = () => new Promise(done => setTimeout(done, 0));   // let the page show its text between pictures

/** Add a line of text to the report. */
function say(line) {
  $('report').textContent += line + '\n';
}

/** Draw one read scene's three pictures: {lines, missed, pictures: [[id, pixels]], size}. */
async function drawScene(state) {
  const built = await buildScene(state, {texturesFor});
  const {solved, bounds, lines} = stageScene(state, built);
  const [w, h] = state.resolution, camera = sceneCamera(state.camera, w, h), view = softwareView(w, h);
  const pictures = [['rgb', colourPass(view, built.scene, camera)]];
  pictures.push(['depth', depthPass(view, built.scene, camera, bounds)], ['pose', posePass(built.rigs, camera, w, h)]);
  return {lines, missed: solved?.missed ?? 0, pictures, size: [w, h]};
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

/** Show one drawn scene as a row of its pictures under a heading, and its report lines. */
function showDrawn(drawn, heading, prefix) {
  const row = Object.assign(document.createElement('section'), {className: 'row'});
  if (heading) row.append(Object.assign(document.createElement('h2'), {textContent: heading}));
  row.append(...drawn.pictures.map(picture => pictureFigure(picture, drawn.size, prefix)));
  $('pictures').append(row);
  if (heading) say(heading + ':');
  drawn.lines.forEach(say);
  if (!drawn.lines.length) say('(no constraints)');
}

/** Read the link, load what the scene names, draw it (or each beat) and say how it went. */
async function renderFromLink() {
  const {yaml, beats} = await sceneFromHash(location.hash);
  $('scene').textContent = yaml;
  await loadForScene(yaml);
  const state = readScene(load(yaml), renderSize);
  await loadServedLocals(state);
  const shown = beats ? beatsOf(state) : [[null, state]];
  let missed = 0;
  for (const [name, scene] of shown) {
    await pause();
    const drawn = await drawScene(scene);
    missed += drawn.missed;
    showDrawn(drawn, name && `beat ${name} (${scene.camera.shot ? shotWords(scene) : 'camera'})`, name ? name + '-' : '');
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

window.addEventListener('hashchange', () => location.reload());
main();
