// render.mjs --pick x,y and --inspect <figure>.<anchor> (brief 954): the words they take, and what they write.
// --pick writes pick.json (the hit, ready to save as an anchor, or a miss) and pick-crop.png (the pixel's neighbourhood
// six times larger, the hit triangle's corners marked red, green and blue in triangle order and the point in white);
// --inspect writes inspect.json. Both check --revision against the scene as solved and framed now.
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {inspectAnchor, pickPixel, revisionOf} from '../dist/pick.js';
import {anchorsOf, posedVertex, figureMeshes} from '../dist/constraints/anchors.js';
import {entityNames, entityOf} from '../dist/constraints/refs.js';
import {pngBytes} from './png-write.mjs';

export const PICK_OPTIONS = ['--pick', '--only', '--inspect', '--revision'];
const CROP = 64, ZOOM = 6;   // pixels round the pick, and how much larger they are drawn
const CORNER_COLOURS = [[255, 40, 40], [40, 220, 40], [60, 120, 255]];

function demand(ok, message) { if (!ok) throw Error(message); }

/** The pick words in a command line: {pick, only, inspect, revision, rest}; `rest` is the command line without them. */
export function pickWords(argv) {
  const words = {pick: null, only: null, inspect: null, revision: null}, rest = [];
  for (let i = 0; i < argv.length; i++) {
    const key = PICK_OPTIONS.find(option => option === argv[i]);
    if (!key) { rest.push(argv[i]); continue; }
    const value = argv[++i];
    demand(value !== undefined && !value.startsWith('--'), `${key} needs a value`);
    words[key.slice(2)] = value;
  }
  if (words.pick !== null) {
    demand(/^\d+,\d+$/.test(words.pick), '--pick takes x,y: zero-based pixels from the top left of the render, such as --pick 634,287');
    words.pick = words.pick.split(',').map(Number);
  }
  demand(words.inspect === null || /^[^.]+\.[A-Za-z][A-Za-z0-9_]*$/.test(words.inspect), '--inspect takes <figure>.<anchor>, such as --inspect angel.leftCheek');
  demand(!(words.pick && words.inspect), 'give --pick or --inspect, not both');
  demand(words.only === null || words.pick, '--only goes with --pick');
  return {...words, rest};
}

/** A figure's index by name (any case), for --only and --inspect. */
function figureIndex(state, name, who) {
  const entity = entityOf(entityNames(state), name, who);
  demand(entity.kind === 'figure', `${who}: ${name} is not a figure`);
  return entity.index;
}

/** Refuse a pick from an older render: the revision given must be the scene's revision now. */
function checkRevision(given, now) {
  demand(given === null || given === now, `stale revision: the render you picked from was ${given}, the scene as solved now is ${now}; render again and pick from the new picture`);
}

/** Set one pixel of an RGBA picture. */
function dot(rgba, width, x, y, [r, g, b]) {
  if (x < 0 || y < 0 || x >= width || y >= width) return;
  const i = (y * width + x) * 4;
  rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
}

/** A line between two points of a picture, one pixel wide. */
function line(rgba, width, [x0, y0], [x1, y1], colour) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let s = 0; s <= steps; s++) dot(rgba, width, Math.round(x0 + (x1 - x0) * s / steps), Math.round(y0 + (y1 - y0) * s / steps), colour);
}

/** The pick's neighbourhood from the colour picture, ZOOM times larger, with the hit triangle and point marked. */
export function pickCrop(colour, [w, h], hit, rigs, state, camera) {
  const size = CROP * ZOOM, out = new Uint8ClampedArray(size * size * 4), [px, py] = hit.pixel, left = px - CROP / 2, top = py - CROP / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = left + Math.floor(x / ZOOM), sy = top + Math.floor(y / ZOOM), i = (y * size + x) * 4, inside = sx >= 0 && sy >= 0 && sx < w && sy < h, j = (sy * w + sx) * 4;
    out[i] = inside ? colour[j] : 0; out[i + 1] = inside ? colour[j + 1] : 0; out[i + 2] = inside ? colour[j + 2] : 0; out[i + 3] = 255;
  }
  if (!hit.hit) return out;
  const index = state.figures.findIndex(figure => figure.name === hit.figure), mesh = figureMeshes(rigs[index]).get(hit.mesh);
  const toCrop = at => { const s = at.clone().project(camera); return [((s.x + 1) / 2 * w - left) * ZOOM, ((1 - s.y) / 2 * h - top) * ZOOM]; };
  const corners = hit.triangle.map(i => toCrop(posedVertex(mesh, i)));
  for (let k = 0; k < 3; k++) line(out, size, corners[k], corners[(k + 1) % 3], [255, 230, 0]);
  corners.forEach(([x, y], k) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) dot(out, size, Math.round(x) + dx, Math.round(y) + dy, CORNER_COLOURS[k]); });
  const centre = [(0.5 + CROP / 2) * ZOOM, (0.5 + CROP / 2) * ZOOM];
  for (let d = -6; d <= 6; d++) { dot(out, size, Math.round(centre[0]) + d, Math.round(centre[1]), [255, 255, 255]); dot(out, size, Math.round(centre[0]), Math.round(centre[1]) + d, [255, 255, 255]); }
  return out;
}

/** Run --pick or --inspect on a solved, framed scene and write its files into out; returns the answer printed. */
export async function runPick(words, {state, rigs, camera, size, sceneText, out, colourOf}) {
  const revision = revisionOf(sceneText, camera, size, rigs);
  checkRevision(words.revision, revision);
  if (words.inspect) {
    const [figure, name] = words.inspect.split('.'), index = figureIndex(state, figure, '--inspect');
    const answer = {revision, ...inspectAnchor(state, rigs, camera, size, index, name)};
    await writeFile(path.join(out, 'inspect.json'), JSON.stringify(answer, null, 2));
    return answer;
  }
  demand(words.pick[0] < size[0] && words.pick[1] < size[1], `--pick ${words.pick.join(',')} is outside the ${size.join('×')} render`);
  const only = words.only === null ? null : figureIndex(state, words.only, '--only');
  const hit = pickPixel(state, rigs, camera, words.pick, size, {only});
  const answer = {revision, ...hit, ...(hit.hit ? {corner_colours: ['red', 'green', 'blue'], taken_names: Object.keys(anchorsOf(state, state.figures.findIndex(f => f.name === hit.figure)))} : {})};
  await writeFile(path.join(out, 'pick.json'), JSON.stringify(answer, null, 2));
  await writeFile(path.join(out, 'pick-crop.png'), pngBytes(pickCrop(colourOf(), size, hit, rigs, state, camera), CROP * ZOOM, CROP * ZOOM));
  return answer;
}
