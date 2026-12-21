// Relief for a baked skin (brief 947, 2026-12-21): the light and shade a drawing shows at the scale of the navel, the
// ribs, the groove of the spine and the shoulder blades, as a factor around 1 that bake-skin.mjs multiplies into the
// base skin. The drawing's broad light is divided out (a masked blur RELIEF_REACH of its height wide), and its colour is
// not used, so only the body's modelling carries over. The drawings are drawn on the body's own depth and placed from
// their cameras like the other views.
import * as T from '../dist/vendor/three.module.js';

const RELIEF_REACH = 0.035;      // light and shade broader than this share of the picture's height is lighting, not relief
const RELIEF_RANGE = [0.7, 1.25];   // the factor is held inside this range, so no drawn shadow turns into a dark patch
const RELIEF_FACING = 0.25;      // a relief view seeing a surface more edge-on than this is not taken
const RELIEF_HIDDEN_BY = 0.015;  // metres behind the nearest surface at which a point counts as hidden
const RELIEF_FADE = 0.15;        // the relief fades out over this share of the frame toward its edge
const GREY_BACKDROP = 14;        // a pixel whose channels differ by less than this is the backdrop
const MIDDLE_SEARCH = [0.4, 0.6], MIDDLE_ROWS = [0.3, 0.6];   // where middleLine looks for the body's centre groove (shares of width, height)

/** A box blur of `values` over the pixels in `mask` only, `reach` pixels each way (rows, then columns). */
function maskedBox(values, mask, w, h, reach) {
  const pass = (source, along) => {
    const out = new Float32Array(w * h), lines = along ? h : w, length = along ? w : h;
    for (let line = 0; line < lines; line++) {
      const at = k => along ? line * w + k : k * w + line;
      let sum = 0, count = 0;
      for (let k = 0; k < Math.min(length, reach); k++) if (mask[at(k)]) { sum += source[at(k)]; count++; }
      for (let k = 0; k < length; k++) {
        const add = k + reach, drop = k - reach - 1;
        if (add < length && mask[at(add)]) { sum += source[at(add)]; count++; }
        if (drop >= 0 && mask[at(drop)]) { sum -= source[at(drop)]; count--; }
        out[at(k)] = count ? sum / count : source[at(k)];
      }
    }
    return out;
  };
  return pass(pass(values, true), false);
}

/** The body's middle line in a relief picture: the darkest column near the frame's centre over the middle rows (the
 * groove of the spine, or the breastbone and navel), so the mirror lands the drawn groove on itself. */
function middleLine(factor, w, h) {
  let best = w / 2, low = Infinity;
  for (let x = Math.floor(w * MIDDLE_SEARCH[0]); x < w * MIDDLE_SEARCH[1]; x++) {
    let sum = 0;
    for (let y = Math.floor(h * MIDDLE_ROWS[0]); y < h * MIDDLE_ROWS[1]; y++) sum += factor[y * w + x];
    if (sum < low) { low = sum; best = x; }
  }
  return best;
}

/** The drawing's relief: per pixel, its lightness over its broad lightness, held in RELIEF_RANGE (1 on the backdrop),
 * averaged with its own mirror image about the body's middle line, so the two sides match: a drawing models one
 * shoulder blade more than the other. */
export function reliefPicture({width: w, height: h, data}) {
  const light = new Float32Array(w * h), mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    light[i] = (r + g + b) / 3;
    mask[i] = Math.max(r, g, b) - Math.min(r, g, b) >= GREY_BACKDROP ? 1 : 0;
  }
  const broad = maskedBox(light, mask, w, h, Math.round(RELIEF_REACH * h)), factor = new Float32Array(w * h).fill(1);
  for (let i = 0; i < w * h; i++) if (mask[i] && broad[i] > 0) factor[i] = Math.min(RELIEF_RANGE[1], Math.max(RELIEF_RANGE[0], light[i] / broad[i]));
  const axis = middleLine(factor, w, h), even = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const twin = Math.round(2 * axis - x);
    even[y * w + x] = twin >= 0 && twin < w ? (factor[y * w + x] + factor[y * w + twin]) / 2 : factor[y * w + x];
  }
  return even;
}

/** The relief factor the views (each {pv, eye, depth, relief, picture}) give a point with normal `normal`: their
 * factors weighted by how squarely each faces the point and by the distance from its frame's edge; 1 where none sees it. */
export function reliefAt(views, point, normal) {
  const p = new T.Vector4(), toEye = new T.Vector3();
  let sum = 0, weight = 0;
  for (const view of views) {
    const facing = normal.dot(toEye.copy(view.eye).sub(point).normalize());
    if (facing < RELIEF_FACING) continue;
    p.set(point.x, point.y, point.z, 1).applyMatrix4(view.pv);
    const {width: w, height: h} = view.picture, x = Math.floor((p.x / p.w + 1) * w / 2), y = Math.floor((1 - p.y / p.w) * h / 2);
    if (x < 0 || y < 0 || x >= w || y >= h || p.w > view.depth[y * w + x] + RELIEF_HIDDEN_BY) continue;
    const share = facing ** 4 * Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / (RELIEF_FADE * h));
    sum += share * view.relief[y * w + x]; weight += share;
  }
  return weight > 0 ? (sum + Math.max(0, 1 - weight)) / Math.max(1, weight) : 1;   // a faint view leans toward 1
}
