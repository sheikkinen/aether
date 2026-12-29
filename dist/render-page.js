// The render page (B-24): render.html#yaml=<scene> solves and draws the scene with the CPU renderer render.mjs uses
// (no WebGL needed), shows the colour, depth and pose pictures side by side with a Download PNG link each, and writes
// the report and any error with its hint as plain text, for an agent that reads the page instead of the pictures.
// B-27: each named close-up follows the main pictures, seen from its own camera; #closeup=<name>& draws only that one.
// B-38: #balls& (the page's "Show the ball body" box) adds the figures as their collision balls, both and each alone.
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
import {solveWorld} from './constraints/solve.js';
import {showBalls} from './ball-view.js';
import {overLimit} from './constraints/skin-report.js';

const $ = id => document.getElementById(id);
const PASSES = [['rgb', 'Colour'], ['depth', 'Depth'], ['pose', 'Pose'], ['balls', 'Ball body']];
const passName = id => PASSES.find(([pass]) => pass === id)?.[1] ?? `Ball body, ${id.slice('balls-'.length)} alone`;
const pause = () => new Promise(done => setTimeout(done, 0));   // let the page show its text between pictures

/** Say on the status line what the page is doing now, and let the page show it before the next long step. */
async function doing(words) {
  $('status').textContent = `Status: ${words}…`;
  await pause();
}

/** Add a line of text to the report. */
function say(line) {
  $('report').textContent += line + '\n';
}

/** The three pictures of a built, staged scene seen through a scene camera entry: [[id, pixels]]. */
function passesThrough(state, built, bounds, entry) {
  const [w, h] = state.resolution, camera = sceneCamera(entry, w, h), view = softwareView(w, h);
  return [['rgb', colourPass(view, built.scene, camera)], ['depth', depthPass(view, built.scene, camera, bounds)], ['pose', posePass(built.rigs, camera, w, h)]];
}

/** The ball body pictures through the scene camera: both figures, then each alone when there are two or more; and
 * the line saying how many balls go where (ball-view.js). */
function ballPictures(state, built) {
  const [w, h] = state.resolution, camera = sceneCamera(state.camera, w, h), view = softwareView(w, h), world = solveWorld(state, built);
  const drawn = (only, id) => {
    const shown = showBalls(world, built.scene, only), pixels = colourPass(view, built.scene, camera);
    shown.restore();
    return [[id, pixels], shown.line];
  };
  const [both, line] = drawn(null, 'balls');
  const alone = state.figures.length > 1 ? state.figures.map((figure, i) => drawn(i, `balls-${figure.name}`)[0]) : [];
  return {pictures: [both, ...alone], line};
}

/** The clipping a drawn scene has, in words for the status line, or null: in a solved scene any part over the one
 * 0.5 cm limit into a skin (the skin: lines, what --strict fails on), else a body over 3 cm inside another. */
function clippingOf(lines, past, overlap) {
  if (past === null || past === undefined) return overlap > 3 ? `a body ${overlap.toFixed(1)} cm inside another (see the overlap lines)` : null;
  if (!overLimit(past)) return null;   // 978-R1-06: any depth over the limit is shown
  const faults = lines.filter(line => line.startsWith('skin:')).flatMap(line => line.replace(/^skin: [^:]*: /, '').replace(/^skin: /, '').split('; '))
    .filter(fault => / into /.test(fault));
  const count = faults.reduce((sum, fault) => sum + 1 + Number(/\(\+(\d+) more\)$/.exec(fault)?.[1] ?? 0), 0);
  return `${faults[0]?.replace(/ \(\+\d+ more\)$/, '') ?? 'a part in a skin'}${count > 1 ? ` and ${count - 1} more` : ''} (over the 0.5 cm limit; see the skin lines)`;
}

/** A named close-up's camera as a scene camera entry (render.mjs --closeup's): its own place, aim and roll. */
function closeupEntry(state, closeup) {
  const {shot, roll, ...camera} = state.camera;
  return {...camera, ...structuredClone(closeup.camera), fov: Math.max(15, closeup.camera.fov), projection: 'perspective'};
}

/** Draw one read scene: {lines, missed, pictures: [[id, pixels]], size, closeups: [[name, pictures]]}; with `only`,
 * the pictures are that close-up's alone (an error when the scene has no close-up of that name). */
async function drawScene(state, only = null, balls = false) {
  await doing('building the figures');
  const built = await buildScene(state, {texturesFor});
  await doing('solving the constraints');
  const {solved, bounds, lines, overlap, past} = stageScene(state, built), closeups = state.closeups ?? [];
  if (only && !closeups.some(c => c.name === only)) throw Error(`No close-up named ${only}: the scene's are ${closeups.map(c => c.name).join(', ') || 'none'}`);
  const shown = only ? [] : closeups;
  await doing('drawing the pictures');
  const pictures = only ? passesThrough(state, built, bounds, closeupEntry(state, closeups.find(c => c.name === only))) : passesThrough(state, built, bounds, state.camera);
  if (balls && !only) {
    await doing('fitting and drawing the ball body (the first fit of a character takes about half a minute)');
    const seen = ballPictures(state, built);
    pictures.push(...seen.pictures);
    lines.push(seen.line);
  }
  if (shown.length) await doing('drawing the close-ups');
  return {lines, missed: solved?.missed ?? 0, clipping: clippingOf(lines, past, overlap), pictures, size: state.resolution, closeups: shown.map(c => [c.name, passesThrough(state, built, bounds, closeupEntry(state, c))])};
}

/** A canvas showing RGBA pixels, and a Download PNG link for it named aether-<pass>.png (prefixed by the beat). */
function pictureFigure([id, pixels], [w, h], prefix) {
  const canvas = Object.assign(document.createElement('canvas'), {width: w, height: h});
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  const link = Object.assign(document.createElement('a'), {textContent: 'Download PNG', download: `${prefix}aether-${id}.png`, href: '#'});
  canvas.toBlob(blob => { link.href = URL.createObjectURL(blob); });
  const caption = document.createElement('figcaption');
  caption.append(`${passName(id)} · `, link);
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
  const {yaml, beats, closeup, balls} = await sceneFromHash(location.hash);
  $('balls').checked = Boolean(balls);
  $('scene').textContent = yaml;
  await loadForScene(yaml);
  const state = readScene(load(yaml), renderSize);
  await loadServedLocals(state);
  const shown = beats ? beatsOf(state) : [[null, state]];
  let missed = 0;
  const clipping = [];
  for (const [name, scene] of shown) {
    await pause();
    const drawn = await drawScene(scene, closeup, balls);
    missed += drawn.missed;
    if (drawn.clipping) clipping.push(name ? `beat ${name}: ${drawn.clipping}` : drawn.clipping);
    const heading = closeup ? `close-up ${closeup}` : name && `beat ${name} (${scene.camera.shot ? shotWords(scene) : 'camera'})`;
    showDrawn(drawn, name && closeup ? `beat ${name}, ${heading}` : heading, (name ? name + '-' : '') + (closeup ? `closeup-${closeup}-` : ''));
  }
  return {missed, clipping};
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
    const {missed, clipping} = await renderFromLink();
    const met = missed ? `${missed} constraint${missed === 1 ? '' : 's'} missed (see the report)` : 'nothing missed';
    $('status').textContent = `Status: done, ${met}${clipping.length ? `; CLIPPING: ${clipping.join('; ')}` : '; no clipping'}`;
    $('status').classList.toggle('warn', clipping.length > 0 || missed > 0);
  } catch (error) {
    errorLines(error).forEach(say);
    $('status').textContent = 'Status: error (see the report)';
  }
  document.title = 'Aether render: ' + $('status').textContent.replace('Status: ', '');
}

window.aether = pageAether();   // B-34: the handle for outside code (dist/api.js)
window.addEventListener('hashchange', () => location.reload());
$('balls').addEventListener('change', event => {   // B-38: the ball body on or off, as the link's balls& flag
  const hash = location.hash.replace(/^#/, '').replace(/(^|&)balls(?=&)/, '').replace(/^&/, '');
  location.hash = event.target.checked ? 'balls&' + hash : hash;
});
main();
