// Bake a skinned character's drawn views into one texture in its UV map (brief 947, 2026-12-20): the body is posed
// in the capture pose, each view's drawing is projected onto it from that view's camera, and each texel takes the
// views that see its point (a depth test against the posed body) by how squarely they face it. The side views paint
// only the head (texture.js HEAD_ONLY_VIEWS). A close-up drawing face.png, drawn from the camera in face.camera.json
// ({position, target, fov}), paints the front of the face: in the whole-body views the face is too small in the depth
// picture for the drawing to follow it. Close-ups of the head, headBack.png (and headLeft, headRight), each with its
// <name>.camera.json, paint the head in place of the whole-body views; what no close-up sees takes its neighbours' colour. Done once; the looks then use the texture as it is.
// With a base skin (the model's own colour baked into the same UV map, human_body.py's human-base.png), the body takes
// the base and only the head the drawings, blended over the neck by the head bone's weight; the base is matched to the
// drawings' skin tone. The drawings invent their own anatomy; the base has every feature in its place.
// Usage: node texturing/bake-skin.mjs <character> <folder with <view>.png> <out.png> [size] [base.png]
import * as T from '../dist/vendor/three.module.js';
import {readFile, writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import path from 'node:path';
import {createCharacterRig} from '../dist/characters.js';
import {placeFigure} from '../dist/scene.js';
import {captureCameras, captureFigure, HEAD_ONLY_VIEWS, VIEW_NAMES} from '../dist/texture.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {loadModelsFromDisk} from '../node/models-node.mjs';
import {readPng} from '../node/png-read.mjs';
import {reliefAt, reliefPicture} from './relief.mjs';
import {headMeasures, headParts, mainPart, ownedShare, PART_COLOURS, sideGains} from './head-parts.mjs';

const SHARPNESS = 40;        // a view's weight falls by e^(-40 x how much less squarely than the best view it faces the point)
const GREY = 14;             // a pixel whose channels differ by less than this is the grey backdrop or its shadow
const SHADE_REACH = 0.02;    // light and shade broader than this share of a picture's height is the drawing's lighting:
                             // divided out, so the skin carries no baked-in shadows; smaller things (nipples, navel, eyes) stay
const FACE_SHADE_REACH = 0.06;   // the same for the close-up face, whose features are three times larger
const HAIR_EDGE = 6;         // pixels next to hair (within this many) are its soft edge and count as hair too
const HAIR_DARK = 70;        // off the head, a pixel darker than this (the brightest channel) is hair hanging down
const BOLD = process.env.DRAWN_BOLD === '1';   // drawn with bold lines: the body keeps its ink (skipping it leaves each line's grey fringe as thin double lines)
const FACE_INK_FACING = 0.5;   // below this the face drawing gives skin only, not its ink (its outline lands on the cheek)
const FACE_PART_FACING = 0.1;   // drawn by parts: how slanted a face-part point the face drawing still paints, outside the eyes
const EYES = {behind: 0.06, below: [0.105, 0.14]};   // the eyes' box (metres behind the nose tip, below the top), which keep the usual cut-off
const inEyes = point => { const m = headParts.measures; return m.front - point.z < EYES.behind && m.top - point.y > EYES.below[0] && m.top - point.y < EYES.below[1]; };
const PARTS_MAP = process.env.PARTS_MAP === '1';   // write the head parts as flat colours instead of a skin
const DRAWN = process.env.BAKE_DRAWN === '1';   // a drawn (inked) look: the drawings' own shading is kept and edge-on ink is not taken
const BACKDROP_NEAR = 36;    // drawn close-ups: a pixel this close (summed channels) to the corners' colour is backdrop
const INK_DARK = 60;
const INK_KEPT = ['handLeft', 'handRight', 'footLeft', 'footRight'];   // drawn close-ups whose ink (nail and knuckle outlines) lies on the model's own fingers and toes         // drawn mode: a body pixel darker than this (the brightest channel) is ink outline, not skin
const MIN_FACING = DRAWN ? +(process.env.DRAWN_FACING || 0.35) : 0.08;     // a view seeing a surface more edge-on than this is not taken
const HEAD_MIN_FACING = 0.3;   // the same for a head close-up: its edge-on pixels (jaw underside, ear rims) smear
const HIDDEN_BY = 0.015;     // metres behind the nearest surface at which a point counts as hidden
const NEAR = 0.01;           // metres: a triangle with a corner nearer the camera than this is not drawn into its depth
const MARGIN = 3;            // depth-buffer pixels a nearer surface hides around its outline (a drawn edge is not exact)
const FACE_FRONT = 0.6;      // a head point this far forward (0 back of the head, 1 the nose tip) and facing forward by at least
const FACE_FACING = 0.3;  // this much takes one drawing only (the close-up, else the front): drawings place a face each a little
                             // differently, and two blended show two faces; the cheek behind the eyes is left to the side close-ups
const LOW_HEAD = 0.35;       // below this share of the head's height (jaw, earlobes) dark hair in a drawing is not taken
const HEAD_WEIGHT = 0.15;     // a point counts as the head when the head bone and the bones under it weigh this much
const BODY_CLOSE_UPS = ['chest', 'handLeft', 'handRight', 'footLeft', 'footRight', 'kneeLeft', 'kneeRight', 'elbowLeft', 'elbowRight'];   // body close-ups, each with its camera
const CLOSE_UPS = ['face', 'headBack', 'headLeft', 'headRight', ...BODY_CLOSE_UPS];   // close-up drawings, each with its camera
const HEAD_CLOSE_UPS = ['face', 'headBack', 'headLeft', 'headRight'];
const CLOSE_UP_LEAD = 60;    // a body close-up outweighs the whole-body views this many times where it sees the point,
const CLOSE_UP_FADE = 0.25;  // fading out over this share of its frame toward the frame's edge
const FACE_BONUS = 0.5, FACE_FROM = 0.3, FACE_TO = 0.75;   // with head close-ups: the face drawing counts as
                             // facing this much more squarely where the surface faces forward (normal z from FACE_FROM, all from FACE_TO)
const EAR_SIDE = 0.072, EAR_BELOW_TOP = [0.12, 0.175], EAR_BEHIND_NOSE = [0.1, 0.15];   // with a base skin: head points farther than
                             // EAR_SIDE (metres) to the side of the head's middle, in this band below its top and behind its nose tip (the Human's
                             // ears, measured 2026-12-20; the scan's ribbon lies outside the band), are
                             // the ears, which keep the model's own skin: drawn ears speckle where hair lies behind them
const RELIEF_VIEWS = ['torsoFront', 'torsoBack'];   // with a base skin: drawings whose light and shade only (relief.mjs) model the body
const RELIEF_STRENGTH = {torsoFront: 1.2, torsoBack: 1.6};   // how much of each drawing's relief is laid on (1: all of it);
                             // the drawings model the ribs and shoulder blades faintly
const EVEN_ROUNDS = 100;   // rounds of neighbour averaging that set how broad a lightness difference evenBase removes
const NECK_LOW = HEAD_WEIGHT, NECK_HIGH = 0.8;   // with a base skin: the head bone's weight where the drawings start and where they take over

/** The posed body's points and smooth normals in the world, and which points are the head (`headBones`: the head
 * bone's index and its descendants'). */
function posedBody(mesh, headBones) {
  const geo = mesh.geometry, n = geo.attributes.position.count, points = new Float32Array(n * 3), normals = new Float32Array(n * 3), v = new T.Vector3();
  for (let i = 0; i < n; i++) mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(points, i * 3);
  const index = geo.index.array, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let k = 0; k < index.length; k += 3) {
    a.fromArray(points, index[k] * 3); b.fromArray(points, index[k + 1] * 3); c.fromArray(points, index[k + 2] * 3);
    const face = b.sub(a).cross(c.sub(a));
    for (const i of [index[k], index[k + 1], index[k + 2]]) for (let d = 0; d < 3; d++) normals[i * 3 + d] += face.getComponent(d);
  }
  // a point split at a UV seam is one point per UV: its copies share one normal, or the chosen view jumps at the seam
  const place = new Map(), rest = geo.attributes.position.array, same = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${rest[i * 3].toFixed(5)},${rest[i * 3 + 1].toFixed(5)},${rest[i * 3 + 2].toFixed(5)}`;
    if (!place.has(key)) place.set(key, i);
    same[i] = place.get(key);
    if (same[i] !== i) for (let d = 0; d < 3; d++) normals[same[i] * 3 + d] += normals[i * 3 + d];
  }
  for (let i = 0; i < n; i++) v.fromArray(normals, same[i] * 3).normalize().toArray(normals, i * 3);
  const bones = geo.attributes.skinIndex.array, weights = geo.attributes.skinWeight.array, head = new Uint8Array(n), headShare = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) if (headBones.has(bones[i * 4 + k])) weight += weights[i * 4 + k];
    head[i] = weight >= HEAD_WEIGHT ? 1 : 0; headShare[i] = weight;
  }
  return {points, normals, head, headShare, index, same};
}

/** The figure's pixels of a picture: not the grey backdrop. */
function figureMask({width: w, height: h, data}) {
  const mask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    mask[i] = Math.max(r, g, b) - Math.min(r, g, b) >= GREY ? 1 : 0;
  }
  return mask;
}

/** A box blur of `values` (w x h) with radius `reach`, done twice, each value weighed by `mask`. */
function maskedBlur(values, mask, w, h, reach) {
  let top = values.map((v, i) => v * mask[i]), bottom = mask.slice();
  const pass = (grid, along) => {
    const out = new Float32Array(w * h), [lines, length, step, stride] = along ? [h, w, 1, w] : [w, h, w, 1];
    for (let line = 0; line < lines; line++) {
      const start = line * stride;
      let sum = 0;
      for (let k = 0; k < Math.min(reach, length); k++) sum += grid[start + k * step];
      for (let k = 0; k < length; k++) {
        if (k + reach < length) sum += grid[start + (k + reach) * step];
        if (k - reach - 1 >= 0) sum -= grid[start + (k - reach - 1) * step];
        out[start + k * step] = sum;
      }
    }
    return out;
  };
  for (let round = 0; round < 2; round++) for (const along of [true, false]) { top = pass(top, along); bottom = pass(bottom, along); }
  return top.map((v, i) => bottom[i] > 1e-6 ? v / bottom[i] : 0);
}

/** Dark masses of a picture (hair): pixels where most of the (2r+1)² square around them is dark; ink lines are too thin. */
function darkMass({width: w, height: h, data}, r = 6) {
  const sum = new Float64Array((w + 1) * (h + 1)), mass = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dark = Math.max(data[(y * w + x) * 4], data[(y * w + x) * 4 + 1], data[(y * w + x) * 4 + 2]) < HAIR_DARK ? 1 : 0;
    sum[(y + 1) * (w + 1) + x + 1] = dark + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    const dark = sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0];
    mass[y * w + x] = dark > 0.6 * (x1 - x0) * (y1 - y0) ? 1 : 0;
  }
  return mass;
}

/** The picture with its broad light and shade divided out and its mean skin colour set to `target` (RGB), and that
 * mean before the change. */
function evenSkin(picture, target, reach = SHADE_REACH) {
  const {width: w, height: h, data} = picture, mask = figureMask(picture);
  const light = new Float32Array(w * h).map((_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3);
  const broad = maskedBlur(light, mask, w, h, Math.round(reach * h));
  const hair = new Uint8Array(w * h);   // hair and its soft edge
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (Math.max(data[(y * w + x) * 4], data[(y * w + x) * 4 + 1], data[(y * w + x) * 4 + 2]) >= HAIR_DARK) continue;
    for (let yy = Math.max(0, y - HAIR_EDGE); yy <= Math.min(h - 1, y + HAIR_EDGE); yy++)
      hair.fill(1, yy * w + Math.max(0, x - HAIR_EDGE), yy * w + Math.min(w, x + HAIR_EDGE + 1));
  }
  const mean = [0, 0, 0]; let count = 0;
  for (let i = 0; i < w * h; i++) if (mask[i] && light[i] >= HAIR_DARK) { for (let c = 0; c < 3; c++) mean[c] += data[i * 4 + c]; count++; }
  for (let c = 0; c < 3; c++) mean[c] /= count || 1;
  const level = (mean[0] + mean[1] + mean[2]) / 3, out = new Uint8ClampedArray(data);
  for (let i = 0; i < w * h; i++) {
    if (DRAWN || !mask[i] || broad[i] < HAIR_DARK || light[i] < HAIR_DARK) continue;   // hair stays as drawn: evening it speckles it
    for (let c = 0; c < 3; c++) out[i * 4 + c] = data[i * 4 + c] * (level / broad[i]) * ((target ?? mean)[c] / mean[c]);
  }
  if (DRAWN) for (let i = 0; i < w * h; i++) if (mask[i] && light[i] >= HAIR_DARK)   // drawn: the drawing's shading kept, only its colour matched
    for (let c = 0; c < 3; c++) out[i * 4 + c] = matchChannel(data[i * 4 + c], mean[c], (target ?? mean)[c]);
  return {picture: {width: w, height: h, data: out, hair}, mean};
}

/** One channel moved so `from` becomes `to`: darkened by scaling, lightened by scaling the distance to white,
 * so pale parts (nails, highlights) stay below white. */
function matchChannel(value, from, to) {
  return to <= from ? value * to / from : 255 - (255 - value) * (255 - to) / Math.max(1, 255 - from);
}

/** A view's camera, its picture and the body's nearest depth in its frame, grown by MARGIN. */
function viewOf(name, spec, picture, body) {
  const {width: w, height: h} = picture, camera = new T.PerspectiveCamera(spec.fov, w / h, 0.01, 100);
  camera.position.set(...spec.position); camera.lookAt(new T.Vector3(...spec.target)); camera.updateMatrixWorld(true);
  const pv = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), n = body.points.length / 3;
  const screen = new Float32Array(n * 3), p = new T.Vector4();
  for (let i = 0; i < n; i++) {
    p.set(body.points[i * 3], body.points[i * 3 + 1], body.points[i * 3 + 2], 1).applyMatrix4(pv);
    screen[i * 3] = (p.x / p.w + 1) * w / 2; screen[i * 3 + 1] = (1 - p.y / p.w) * h / 2; screen[i * 3 + 2] = p.w;
  }
  const depth = new Float32Array(w * h).fill(Infinity);
  triangles(body.index, screen, w, h, (x, y, s, t, r, A, B, C) => {
    if (screen[A + 2] <= NEAR || screen[B + 2] <= NEAR || screen[C + 2] <= NEAR) return;   // behind a close-up camera: mirrored into the frame
    const z = s * screen[A + 2] + t * screen[B + 2] + r * screen[C + 2], i = y * w + x;
    if (z < depth[i]) depth[i] = z;
  });
  const grown = depth.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let low = depth[y * w + x];
    for (let dy = -MARGIN; dy <= MARGIN; dy++) for (let dx = -MARGIN; dx <= MARGIN; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < h && xx >= 0 && xx < w && depth[yy * w + xx] < low) low = depth[yy * w + xx];
    }
    grown[y * w + x] = low;
  }
  return {name, pv, eye: camera.position.clone(), picture, depth: grown, headOnly: HEAD_ONLY_VIEWS.includes(name) || HEAD_CLOSE_UPS.includes(name), bodyOnly: BODY_CLOSE_UPS.includes(name)};
}

/** Call `each(x, y, s, t, r, A, B, C)` for every pixel inside every triangle, given 2D corners at stride 3 or 2. */
function triangles(index, corners, w, h, each, stride = 3) {
  for (let k = 0; k < index.length; k += 3) {
    const A = index[k] * stride, B = index[k + 1] * stride, C = index[k + 2] * stride;
    const ax = corners[A], ay = corners[A + 1], bx = corners[B], by = corners[B + 1], cx = corners[C], cy = corners[C + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const s = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, t = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, r = 1 - s - t;
      if (s >= -1e-6 && t >= -1e-6 && r >= -1e-6) each(x, y, s, t, r, A / stride * 3, B / stride * 3, C / stride * 3);
    }
  }
}

/** The pixel of `view` that shows `point` with how squarely the view faces it, or null when the view does not see
 * the point or (off the head) shows the backdrop or hair. `where` is 'face', 'head' or 'body'. */
function sample(view, point, normal, where, p, toEye, faceView) {
  const onHead = where !== 'body';
  if (view.headOnly && !onHead || view.bodyOnly && onHead) return null;
  if (where === 'face' ? view.name !== faceView : view.name === 'face' && !view.withHead) return null;   // with head close-ups, all drawn on the head's own depth, the face blends with them
  if ((where === 'head' || where === 'low') && view.headClosed) return null;
  let facing = normal.dot(toEye.copy(view.eye).sub(point).normalize());
  if (facing < (DRAWN && headParts.measures && view.name === 'face' && !inEyes(point) ? FACE_PART_FACING : HEAD_CLOSE_UPS.includes(view.name) ? HEAD_MIN_FACING : MIN_FACING)) return null;   // drawn by parts: the face drawing paints its whole part
  if (view.withHead) { const k = Math.min(1, Math.max(0, (normal.z - FACE_FROM) / (FACE_TO - FACE_FROM))); facing += FACE_BONUS * k * k * (3 - 2 * k); }
  p.set(point.x, point.y, point.z, 1).applyMatrix4(view.pv);
  const {width: w, height: h, data} = view.picture, x = Math.floor((p.x / p.w + 1) * w / 2), y = Math.floor((1 - p.y / p.w) * h / 2);
  if (x < 0 || y < 0 || x >= w || y >= h || p.w > view.depth[y * w + x] + HIDDEN_BY) return null;
  const i = (y * w + x) * 4, [r, g, b] = [data[i], data[i + 1], data[i + 2]];
  const grey = Math.max(r, g, b) - Math.min(r, g, b) < GREY && Math.max(r, g, b) >= HAIR_DARK;   // the backdrop, not black hair
  if (where === 'low' && !HEAD_CLOSE_UPS.includes(view.name) && Math.max(r, g, b) < HAIR_DARK) return null;
  if (DRAWN && !BOLD && where === 'body' && !INK_KEPT.includes(view.name) && Math.max(r, g, b) < INK_DARK) return null;
  if (DRAWN && view.name === 'face' && normal.dot(toEye.copy(view.eye).sub(point).normalize()) < FACE_INK_FACING && where !== 'body' && !inEyes(point) && Math.max(r, g, b) < INK_DARK) return null;   // the face drawing's outline, seen edge-on, is not the cheek
  if (BOLD && process.env.DRAWN_MASS === '1' && where === 'body' && !view.bodyOnly && (view.mass ??= darkMass(view.picture))[y * w + x]) return null;   // bold: hair masses left out, the lines kept   // drawn ink off the head: the outline is the renderer's, and drawn toes and fingers sit a little off the model's   // hair hanging down in a whole-body view; the close-ups tie it up
  if (DRAWN && view.bodyOnly) {   // a drawn close-up: only its own backdrop colour is backdrop; pale nails and creases are low in colour too
    view.backdrop ??= backdropOf(view.picture);
    if (Math.abs(r - view.backdrop[0]) + Math.abs(g - view.backdrop[1]) + Math.abs(b - view.backdrop[2]) < BACKDROP_NEAR) return null;
  } else if (grey || (!onHead && (Math.max(r, g, b) - Math.min(r, g, b) < GREY || !DRAWN && view.picture.hair[y * w + x]))) return null;   // drawn: dark ink is skipped above, its neighbours kept
  const edge = Math.min(x, y, w - 1 - x, h - 1 - y) / (CLOSE_UP_FADE * h);
  return {facing, r, g, b, lead: view.bodyOnly ? CLOSE_UP_LEAD * Math.min(1, edge) + 1e-6 : 1};   // nothing at the frame's edge
}

/** The mean colour of a picture's four corners: its plain backdrop. */
function backdropOf({width: w, height: h, data}) {
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map(i => i * 4);
  return [0, 1, 2].map(c => corners.reduce((sum, i) => sum + data[i + c], 0) / 4);
}

/** The colour the views give a point with normal `normal` (into `out`, 0-255), led by the view facing it most
 * squarely so neighbouring drawings do not double a feature; false when no view sees it. */
function colourAt(views, point, normal, where, out) {
  const p = new T.Vector4(), toEye = new T.Vector3();
  const faceView = views.some(view => view.name === 'face') ? 'face' : 'front';
  const headCloseUps = views.some(other => other.name.startsWith('head'));
  for (const view of views) { view.headClosed ??= !HEAD_CLOSE_UPS.includes(view.name) && headCloseUps; view.withHead ??= view.name === 'face' && headCloseUps; }
  let seen = views.map(view => ({...sample(view, point, normal, where, p, toEye, faceView), name: view.name})).filter(one => one.facing !== undefined);
  if (DRAWN && headParts.measures && where !== 'body') {   // drawn: each head part only from its own drawing (head-parts.mjs)
    const parts = headParts(point, headParts.measures);
    const owned = seen.map(one => ({...one, lead: one.lead * ownedShare(one.name, parts, Math.max(one.r, one.g, one.b) < HAIR_DARK)})).filter(one => one.lead > 0);
    seen = owned.length ? owned : mainPart(parts) === 'scalp' ? [] : parts.nearHair ? seen.filter(one => Math.max(one.r, one.g, one.b) >= HAIR_DARK) : seen;   // hair no drawing shows: its hair neighbours' colour
  }
  if (!seen.length) return false;
  const best = Math.max(...seen.map(one => one.facing));
  let sum = 0; out[0] = out[1] = out[2] = 0;
  for (const one of seen) {
    const weight = one.lead * Math.exp(-SHARPNESS * (best - one.facing));
    out[0] += one.r * weight; out[1] += one.g * weight; out[2] += one.b * weight; sum += weight;
  }
  out[0] /= sum; out[1] /= sum; out[2] /= sum;
  return true;
}

/** Each point's colour from the views, and for a point no view sees, the mean of its seen neighbours on the body,
 * spread over the mesh until every point has one (Float32 RGB a point). */
function pointColours(body, regionOf, views) {
  const {points, normals, index} = body, n = points.length / 3, colours = new Float32Array(n * 3), known = new Uint8Array(n);
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    point.fromArray(points, i * 3); normal.fromArray(normals, i * 3);
    if (colourAt(views, point, normal, regionOf(i, point, normal), colour)) { colours.set(colour, i * 3); known[i] = 1; }
  }
  const near = Array.from({length: n}, () => []);
  for (let k = 0; k < index.length; k += 3) for (let c = 0; c < 3; c++) near[index[k + c]].push(index[k + (c + 1) % 3], index[k + (c + 2) % 3]);
  for (let changed = true; changed;) {
    changed = false;
    const now = known.slice();
    for (let i = 0; i < n; i++) {
      if (known[i]) continue;
      const seen = near[i].filter(j => known[j]);
      if (!seen.length) continue;
      for (let d = 0; d < 3; d++) colours[i * 3 + d] = seen.reduce((sum, j) => sum + colours[j * 3 + d], 0) / seen.length;
      now[i] = 1; changed = true;
    }
    known.set(now);
  }
  return colours;
}

/** Spread filled texels into their empty neighbours, so seams in the UV map do not show the background. */
function grow(pixels, filled, size, rounds) {
  for (let round = 0; round < rounds; round++) {
    const next = filled.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x; if (filled[i]) continue;
      let r = 0, g = 0, b = 0, count = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy, j = yy * size + xx;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size || !filled[j]) continue;
        r += pixels[j * 4]; g += pixels[j * 4 + 1]; b += pixels[j * 4 + 2]; count++;
      }
      if (count) { pixels[i * 4] = r / count; pixels[i * 4 + 1] = g / count; pixels[i * 4 + 2] = b / count; next[i] = 1; }
    }
    filled.set(next);
  }
}

/** An RGBA PNG file's bytes. */
function png(rgba, w, h) {
  const table = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = bytes => { let c = 0xffffffff; for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(type, 4); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), body]))); return Buffer.concat([head, body, tail]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(w); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** The base skin read for blending: its pixels and per-channel factors that bring its mean skin to `tone`. */
async function baseSkin(file, tone, size) {
  const picture = await readPng(file);
  if (picture.width !== size || picture.height !== size) throw Error(`${file} is not ${size} x ${size}`);
  const mean = [0, 0, 0]; let count = 0;
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = picture.data.subarray(i * 4, i * 4 + 3);
    if (r + g + b > 90) { mean[0] += r; mean[1] += g; mean[2] += b; count++; }
  }
  return {data: picture.data, factor: mean.map((m, c) => tone ? tone[c] / (m / count) : 1)};
}

/** How much of a texel the drawings paint over the base: none below NECK_LOW head weight (the body's own region,
 * where the whole-body drawings would paint), all at NECK_HIGH. */
function drawnShare(weight) {
  const k = Math.min(1, Math.max(0, (weight - NECK_LOW) / (NECK_HIGH - NECK_LOW)));
  return k * k * (3 - 2 * k);
}

/** Lay the drawn texels over the base skin by their `share`, the base first matched to the drawn skin where the two
 * meet (all drawn skin, hair left out), so the jaw shows no step in tone. */
/** Per point and channel, the factor that brings the base skin's broad colour to its mean: the base's colour at each point,
^ * spread over the mesh (EVEN_ROUNDS rounds of neighbour averaging, across UV seams) so features smaller than a hand
 * (nipples, navel, the pubic hair) keep their tone and only broad differences (the scan's back lighter than its front)
 * go. */
function evenBase(body, base, texels, size) {
  const {index, same} = body, n = same.length, near = Array.from({length: n}, () => new Set());
  const colour = new Float32Array(n * 3), copies = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = Math.min(size - 1, Math.max(0, Math.floor(texels[i * 2]))), y = Math.min(size - 1, Math.max(0, Math.floor(texels[i * 2 + 1]))), j = (y * size + x) * 4;
    for (let d = 0; d < 3; d++) colour[same[i] * 3 + d] += base.data[j + d];
    copies[same[i]]++;
  }
  for (let k = 0; k < index.length; k += 3) for (let c = 0; c < 3; c++) {
    const a = same[index[k + c]], b = same[index[k + (c + 1) % 3]];
    near[a].add(b); near[b].add(a);
  }
  const roots = [...new Set(same)], links = roots.map(r => [...near[r]]), mean = [0, 0, 0];
  for (const r of roots) for (let d = 0; d < 3; d++) { colour[r * 3 + d] /= copies[r]; mean[d] += colour[r * 3 + d] / roots.length; }
  let level = colour;
  for (let round = 0; round < EVEN_ROUNDS; round++) {
    const next = level.slice();
    roots.forEach((r, k) => {
      if (!links[k].length) return;
      for (let d = 0; d < 3; d++) next[r * 3 + d] = 0.5 * level[r * 3 + d] + 0.5 * links[k].reduce((sum, q) => sum + level[q * 3 + d], 0) / links[k].length;
    });
    level = next;
  }
  return Float32Array.from({length: n * 3}, (_, k) => mean[k % 3] / Math.max(1, level[same[Math.floor(k / 3)] * 3 + k % 3]));
}

function overBase(pixels, share, base, filled) {
  const drawn = [0, 0, 0], under = [0, 0, 0];
  for (let i = 0; i < share.length; i++) {
    if (!filled[i] || share[i] <= 0 || Math.max(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]) < HAIR_DARK * 1.5) continue;   // skin only: the nape's hair is not the neck's tone
    for (let d = 0; d < 3; d++) { drawn[d] += pixels[i * 4 + d]; under[d] += base.data[i * 4 + d] * base.factor[d] * base.even[i * 3 + d] * base.relief[i]; }
  }
  const match = drawn.map((sum, d) => under[d] ? sum / under[d] : 1);
  for (let i = 0; i < share.length; i++) {
    if (!filled[i]) continue;
    for (let d = 0; d < 3; d++) pixels[i * 4 + d] = share[i] * pixels[i * 4 + d] + (1 - share[i]) * base.data[i * 4 + d] * base.factor[d] * base.even[i * 3 + d] * base.relief[i] * match[d];
  }
  console.log('base matched to the drawn neck by', match.map(m => m.toFixed(3)).join(' '));
}

/** Bake the views in `folder` into a `size` x `size` texture at `out`, over the base skin `basePath` if given. */
async function bake(id, folder, out, size, basePath) {
  await loadPosesFromDisk(); await loadModelsFromDisk();
  const rig = createCharacterRig(id);
  placeFigure(rig, captureFigure(id), false); rig.actor.updateMatrixWorld(true);
  const mesh = rig.actor.getObjectByName('Skin');
  if (!mesh?.geometry.attributes.uv) throw Error(`${id} has no skinned body with a UV map`);
  const bones = mesh.skeleton.bones, headBones = new Set(bones.flatMap((bone, i) => { for (let b = bone; b?.isBone; b = b.parent) if (b.name === 'Head') return [i]; return []; }));
  const body = posedBody(mesh, headBones);
  const specs = captureCameras(rig), views = [];
  let skinTone = null;   // the front drawing's mean skin colour, which every drawing is matched to
  for (const name of VIEW_NAMES) {
    const drawn = await readPng(path.join(folder, name + '.png')).catch(() => null), even = drawn && evenSkin(drawn, skinTone);
    skinTone ??= even?.mean;
    const picture = even?.picture;
    if (picture) views.push(viewOf(name, specs[name], picture, body)); else console.log('no', name, 'drawing: left out');
  }
  for (const name of CLOSE_UPS) {
    const drawn = await readPng(path.join(folder, name + '.png')).catch(() => null);
    if (!drawn) continue;
    const camera = JSON.parse(await readFile(path.join(folder, name + '.camera.json'), 'utf8')), view = viewOf(name, camera, drawn, body);
    view.picture = evenSkin(drawn, skinTone, FACE_SHADE_REACH).picture;
    views.push(view);
  }
  const uv = mesh.geometry.attributes.uv.array, texels = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i += 2) { texels[i] = uv[i] * size; texels[i + 1] = (1 - uv[i + 1]) * size; }
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255), filled = new Uint8Array(size * size), share = new Float32Array(size * size);
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0], {points, normals, head, headShare} = body;
  const base = basePath && await baseSkin(basePath, skinTone, size);
  const evenAt = base && evenBase(body, base, texels, size);
  if (base) { base.even = new Float32Array(size * size * 3).fill(1); base.relief = new Float32Array(size * size).fill(1); }
  const reliefViews = [];
  for (const name of base ? RELIEF_VIEWS : []) {
    const drawn = await readPng(path.join(folder, name + '.png')).catch(() => null);
    if (!drawn) continue;
    const view = viewOf(name, JSON.parse(await readFile(path.join(folder, name + '.camera.json'), 'utf8')), drawn, body);
    view.relief = reliefPicture(drawn).map(f => 1 + RELIEF_STRENGTH[name] * (f - 1)); reliefViews.push(view);
  }
  const headZ = points.filter((_, k) => k % 3 === 2 && head[(k - 2) / 3]), headBack = Math.min(...headZ), headFront = Math.max(...headZ);
  const headX = points.filter((_, k) => k % 3 === 0 && head[k / 3]), headMiddle = (Math.min(...headX) + Math.max(...headX)) / 2;
  const headY = points.filter((_, k) => k % 3 === 1 && head[(k - 1) / 3]), headLow = Math.min(...headY), headHigh = Math.max(...headY);
  const faceFacing = views.some(view => view.name.startsWith('head')) ? Infinity : FACE_FACING;   // close-ups drawn on the head's own depth blend (FACE_BONUS)
  const region = (onHead, at, facing) => !onHead ? 'body' : facing.z > faceFacing && (at.z - headBack) / (headFront - headBack) > FACE_FRONT ? 'face'
    : (at.y - headLow) / (headHigh - headLow) < LOW_HEAD ? 'low' : 'head';
  const measures = headMeasures(points, head);
  headParts.measures = measures;
  const hair = {sum: [0, 0, 0], count: 0, unseen: []};
  if (DRAWN) {   // the side drawings' skin brought to the face drawing's along their border, so the face does not change colour
    const at = new T.Vector3(), facing = new T.Vector3(), p = new T.Vector4(), toEye = new T.Vector3();
    for (const view of views) { view.headClosed ??= !HEAD_CLOSE_UPS.includes(view.name); view.withHead ??= view.name === 'face'; }
    const colourOf = (view, i) => { at.fromArray(points, i * 3); facing.fromArray(normals, i * 3); const one = sample(view, at, facing, 'head', p, toEye, 'face'); return one && [one.r, one.g, one.b]; };
    for (const [name, gain] of sideGains(views, points, normals, head, measures, colourOf, HAIR_DARK)) {
      const {data} = views.find(view => view.name === name).picture;
      for (let k = 0; k < data.length; k += 4) for (let d = 0; d < 3; d++) data[k + d] = Math.min(255, data[k + d] * gain[d]);
      console.log('side match', name, gain.map(g => g.toFixed(3)).join(' '));
    }
  }
  const fallback = pointColours(body, (i, at, facing) => region(head[i], at, facing), views);
  triangles(body.index, texels, size, size, (x, y, s, t, r, A, B, C) => {
    for (let d = 0; d < 3; d++) {
      point.setComponent(d, s * points[A + d] + t * points[B + d] + r * points[C + d]);
      normal.setComponent(d, s * normals[A + d] + t * normals[B + d] + r * normals[C + d]);
    }
    const onHead = head[A / 3] && head[B / 3] && head[C / 3];
    const i = y * size + x, seen = colourAt(views, point, normal.normalize(), region(onHead, point, normal), colour);
    const near = !seen && base && Math.max(s * fallback[A] + t * fallback[B] + r * fallback[C], s * fallback[A + 1] + t * fallback[B + 1] + r * fallback[C + 1]) < HAIR_DARK * 1.5;
    const filledIn = !seen && (!base || (onHead && near) || (DRAWN && !onHead));   // unseen among hair, or drawn body: its corners' drawn colour; elsewhere: the model's own skin
    if (filledIn) for (let d = 0; d < 3; d++) colour[d] = s * fallback[A + d] + t * fallback[B + d] + r * fallback[C + d];
    const ear = onHead && Math.abs(point.x - headMiddle) > EAR_SIDE && headHigh - point.y > EAR_BELOW_TOP[0] && headHigh - point.y < EAR_BELOW_TOP[1]
      && headFront - point.z > EAR_BEHIND_NOSE[0] && headFront - point.z < EAR_BEHIND_NOSE[1];
    if (reliefViews.length && !onHead) base.relief[i] = reliefAt(reliefViews, point, normal);
    if (base) for (let d = 0; d < 3; d++) base.even[i * 3 + d] = s * evenAt[A + d] + t * evenAt[B + d] + r * evenAt[C + d];
    share[i] = !base ? 1 : DRAWN ? (seen || filledIn ? 1 : 0) : (seen || filledIn) && !ear ? drawnShare(s * headShare[A / 3] + t * headShare[B / 3] + r * headShare[C / 3]) : 0;
    if (DRAWN && onHead && mainPart(headParts(point, measures)) === 'scalp') {   // hair: mean the drawings' hair; fill what none shows
      if (seen) { hair.sum[0] += colour[0]; hair.sum[1] += colour[1]; hair.sum[2] += colour[2]; hair.count++; } else hair.unseen.push(i);
    }
    if (PARTS_MAP) { colour.splice(0, 3, ...PART_COLOURS[onHead ? mainPart(headParts(point, measures)) : 'body']); share[i] = 1; }
    pixels[i * 4] = colour[0]; pixels[i * 4 + 1] = colour[1]; pixels[i * 4 + 2] = colour[2]; filled[i] = 1;
  }, 2);
  for (const i of hair.unseen) { for (let d = 0; d < 3; d++) pixels[i * 4 + d] = hair.sum[d] / hair.count; share[i] = 1; }
  if (base) overBase(pixels, share, base, filled);
  const seen = filled.reduce((sum, f) => sum + f, 0);
  grow(pixels, filled, size, 64);
  await writeFile(out, png(pixels, size, size));
  console.log('baked', out, size, 'texels seen', seen, 'views', views.map(view => view.name).join(' '));
}

const [id, folder, out, size = '2048', basePath] = process.argv.slice(2);
if (!out) { console.log('Usage: node texturing/bake-skin.mjs <character> <folder with <view>.png> <out.png> [size]'); process.exit(2); }
await bake(id, folder, out, +size, basePath);
