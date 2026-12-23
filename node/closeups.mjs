// Close-ups kept in place in a scene (backlog B-15, 2026-12-22; operator: "storing closeups in position in scene -
// allowing construction using detail images"). A close-up is a picture and the perspective camera it was seen from.
// Laying it in: every pixel of the full render that shows a surface (a figure, the floor, a prop) is taken back to its point in the world (from the
// renderer's depth buffer), looked at from the close-up's camera, and given the close-up picture's colour there when
// that camera sees the same point (its own depth there agrees). Points the close-up does not see keep the render; the
// close-up fades out toward its frame's edge, on surfaces it sees edge-on, and where its picture is transparent (a
// cut-out's backdrop). Model pixels through masks only (D-428); nothing is drawn by code.
import {rollCamera} from '../dist/camera/roll.js';
import * as T from '../dist/vendor/three.module.js';
import {SoftwareRenderer} from '../dist/software.js';

const SAME_POINT = 0.02;     // metres: the close-up sees the point when its nearest surface there is no nearer than this
const EDGE_FADE = 0.08;      // share of the close-up's frame over which it fades out toward each edge
const FACING = [0.03, 0.15];   // a surface the close-up sees more edge-on than the first (cosine) is not taken, fully from the second
const FEATHER = 0.003;       // share of the frame's height over which a close-up fades into the render on the figure,
                             // and over which surface directions are smoothed
const DEPTH_WIDTH = 1024;    // the close-up's depth buffer is this wide, whatever the picture's size (sampled at its own)

/** The perspective camera of a close-up, for a picture of w x h. */
export function closeupCamera({camera}, w, h) {
  const cam = new T.PerspectiveCamera(camera.fov, w / h, .01, 100);
  cam.position.set(...camera.position);
  cam.lookAt(new T.Vector3(...camera.target));
  rollCamera(cam, camera.roll);   // B-19: a close-up kept from a Dutch view keeps its roll
  cam.updateMatrixWorld(true);
  return cam;
}

/** The scene's clip depth per pixel seen through a camera at w x h (Infinity where nothing is). */
export function depthBuffer(scene, camera, w, h) {
  const canvas = {width: w, height: h, getContext: () => ({createImageData: (iw, ih) => ({width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4)}), putImageData() {}})};
  const renderer = new SoftwareRenderer(canvas);
  renderer.render(scene, camera);
  return renderer.zbuf;
}

/** The world point under pixel (x, y) of a w x h frame at clip depth z. */
function worldPoint(camera, x, y, z, w, h) {
  return new T.Vector3((x + .5) / w * 2 - 1, 1 - (y + .5) / h * 2, z).unproject(camera);
}

/** How far a world point lies in front of a camera. */
const ahead = (camera, point) => -point.clone().applyMatrix4(camera.matrixWorldInverse).z;

/** The nearest surface distance in front of the camera in the 3 x 3 depth pixels around (i, j). */
function nearestAround(view, i, j) {
  let best = Infinity;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const x = i + di, y = j + dj;
    if (x < 0 || y < 0 || x >= view.w || y >= view.h) continue;
    const z = view.zbuf[y * view.w + x];
    if (z !== Infinity) best = Math.min(best, ahead(view.camera, worldPoint(view.camera, x, y, z, view.w, view.h)));
  }
  return best;
}

/** The picture's colour and opacity (0..255) at (u, v) in 0..1, bilinear. */
function sample({width, height, data}, u, v) {
  const x = Math.min(width - 1, Math.max(0, u * width - .5)), y = Math.min(height - 1, Math.max(0, v * height - .5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const at = (i, j, c) => data[(j * width + i) * 4 + c];
  return [0, 1, 2, 3].map(c => (at(x0, y0, c) * (1 - fx) + at(x1, y0, c) * fx) * (1 - fy) + (at(x0, y1, c) * (1 - fx) + at(x1, y1, c) * fx) * fy);
}

/** How much of the close-up is kept at (u, v): all inside, easing to nothing at the frame's edge. */
function edgeWeight(u, v) {
  const t = Math.min(1, Math.max(0, Math.min(u, 1 - u, v, 1 - v) / EDGE_FADE));
  return t * t * (3 - 2 * t);
}

/** The surface's outward direction at pixel (x, y) from its neighbours' world points (null at an outline). */
function surfaceNormal(camera, zbuf, x, y, w, h, point) {
  const side = x + 1 < w && zbuf[y * w + x + 1] !== Infinity ? 1 : -1, down = y + 1 < h && zbuf[(y + 1) * w + x] !== Infinity ? 1 : -1;
  const zx = zbuf[y * w + x + side], zy = zbuf[(y + down) * w + x];
  if (zx === undefined || zy === undefined || zx === Infinity || zy === Infinity) return null;
  const across = worldPoint(camera, x + side, y, zx, w, h).sub(point).multiplyScalar(side);
  const along = worldPoint(camera, x, y + down, zy, w, h).sub(point).multiplyScalar(down);
  const normal = across.cross(along).normalize();
  return normal.dot(camera.position.clone().sub(point)) < 0 ? normal.negate() : normal;   // facing the scene camera
}

/** How much a close-up is kept on a surface by how squarely its camera sees it: nothing edge-on, all from FACING[1]. */
function facingWeight(normal, point, camera) {
  if (!normal) return 0;
  const facing = normal.dot(camera.position.clone().sub(point).normalize());   // below 0: the surface faces away
  const t = Math.min(1, Math.max(0, (facing - FACING[0]) / (FACING[1] - FACING[0])));
  return t * t * (3 - 2 * t);
}

/** Each close-up ({camera, picture}) seen from its own camera: its depth buffer, sized from its picture. */
export function closeupViews(scene, closeups) {
  return closeups.map(closeup => {
    const {width, height} = closeup.picture, w = DEPTH_WIDTH, h = Math.max(1, Math.round(w * height / width));
    const camera = closeupCamera(closeup, width, height);
    return {camera, picture: closeup.picture, w, h, zbuf: depthBuffer(scene, camera, w, h)};
  });
}

/** The close-ups' colour (already weighted) and share at one world point seen with surface direction normal. */
function closeupColour(views, point, normal) {
  let kept = 0, colour = [0, 0, 0];
  for (const view of views) {
    const q = point.clone().project(view.camera);
    if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || Math.abs(q.z) > 1) continue;
    const u = (q.x + 1) / 2, v = (1 - q.y) / 2;
    const near = nearestAround(view, Math.floor(u * view.w), Math.floor(v * view.h));
    if (near === Infinity || ahead(view.camera, point) > near + SAME_POINT) continue;   // not seen, or something nearer hides it
    const seen = sample(view.picture, u, v);   // a cut-out's transparent backdrop is never laid on
    const weight = edgeWeight(u, v) * facingWeight(normal, point, view.camera) * (seen[3] / 255) * (1 - kept);
    if (weight <= 0) continue;
    colour = colour.map((c, k) => c + seen[k] * weight);   // (the first three: red, green, blue)
    kept += weight;
  }
  return {kept, colour};
}

/** The surface direction of every figure pixel, each the mean over its figure neighbours within radius, so a small
 * depth seam (an eyelid, a triangle's edge) does not read as a surface seen edge-on. */
function smoothNormals(camera, zbuf, w, h, radius) {
  const raw = new Float32Array(w * h * 3), smooth = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (zbuf[i] === Infinity) continue;
    const normal = surfaceNormal(camera, zbuf, x, y, w, h, worldPoint(camera, x, y, zbuf[i], w, h));
    if (normal) raw.set(normal.toArray(), i * 3);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (zbuf[i] === Infinity) continue;
    const sum = new T.Vector3();
    for (let j = Math.max(0, y - radius); j <= Math.min(h - 1, y + radius); j++)
      for (let k = Math.max(0, x - radius); k <= Math.min(w - 1, x + radius); k++) sum.x += raw[(j * w + k) * 3], sum.y += raw[(j * w + k) * 3 + 1], sum.z += raw[(j * w + k) * 3 + 2];
    if (sum.lengthSq() > 0) smooth.set(sum.normalize().toArray(), i * 3);
  }
  return smooth;
}

/** Soften the shares inward where a close-up gives way to the render on the figure (a hidden cheek, a frame edge):
 * each share becomes at most the mean of its figure neighbours within radius, so the close-up fades over a few pixels
 * there; the figure's outline against the background keeps its full share (background pixels are not counted). */
function featherShares(shares, zbuf, w, h, radius) {
  const soft = new Float32Array(shares.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!shares[i]) continue;
    let sum = 0, count = 0;
    for (let j = Math.max(0, y - radius); j <= Math.min(h - 1, y + radius); j++)
      for (let k = Math.max(0, x - radius); k <= Math.min(w - 1, x + radius); k++)
        if (zbuf[j * w + k] !== Infinity) { sum += shares[j * w + k]; count++; }
    soft[i] = Math.min(shares[i], sum / count);
  }
  return soft;
}

/** Lay the close-up views onto a w x h RGBA picture of the scene seen through camera, whose depth buffer is zbuf:
 * returns the picture with the close-ups in and a grey mask (255 where a close-up was taken in full). */
export function layCloseups({camera, zbuf, w, h, base, views}) {
  const rgba = base.slice(), mask = new Uint8ClampedArray(w * h), shares = new Float32Array(w * h), colours = new Float32Array(w * h * 3);
  const radius = Math.max(1, Math.round(h * FEATHER)), normals = smoothNormals(camera, zbuf, w, h, radius);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, z = zbuf[i];
    if (z === Infinity) continue;
    const normal = new T.Vector3().fromArray(normals, i * 3);
    const {kept, colour} = closeupColour(views, worldPoint(camera, x, y, z, w, h), normal.lengthSq() > 0 ? normal : null);
    if (!kept) continue;
    shares[i] = kept;
    colours.set(colour.map(c => c / kept), i * 3);   // the close-ups' own colour, before any share
  }
  const soft = featherShares(shares, zbuf, w, h, radius);
  for (let i = 0; i < w * h; i++) {
    if (!soft[i]) continue;
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.round(rgba[i * 4 + k] * (1 - soft[i]) + colours[i * 3 + k] * soft[i]);
    mask[i] = Math.round(255 * soft[i]);
  }
  return {rgba, mask};
}
