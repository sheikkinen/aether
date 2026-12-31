// The pictures render.mjs writes, one function each (brief 948, addendum 12): colour, flat (unlit skin and its skin
// coordinates), depth, ink, mask, the scene over its background picture, the OpenPose skeletons and their keypoints.
// Each takes and gives plain RGBA pixel arrays, width by height.
import * as T from './vendor/three.module.js';
import {posePoints, POSE_EDGES} from './rig.js';
import {SoftwareRenderer} from './software.js';

// OpenPose's colours for its 18 points and the bones that end at them
const POSE_COLOURS = ['ff0000', 'ff5500', 'ffaa00', 'ffff00', 'aaff00', '55ff00', '00ff00', '00ff55', '00ffaa', '00ffff',
  '00aaff', '0055ff', '0000ff', '5500ff', 'aa00ff', 'ff00ff', 'ff00aa', 'ff0055'];
const INK_STEP = 18;   // a depth jump (of 255) above which one part lies over another

/** The software renderer drawing into memory: draw(scene, camera) gives the picture's RGBA pixels. */
export function softwareView(width, height) {
  let image;
  const canvas = {width, height, getContext() {
    return {createImageData: (w, h) => ({width: w, height: h, data: new Uint8ClampedArray(w * h * 4)}), putImageData(drawn) { image = drawn; }};
  }};
  const renderer = new SoftwareRenderer(canvas);
  return {renderer, draw(scene, camera) {
    renderer.render(scene, camera);
    return image.data;
  }};
}

/** The colour picture on the studio's dark blue. */
export function colourPass(view, scene, camera) {
  view.renderer.setClearColor(0x161e29);
  return view.draw(scene, camera).slice();
}

/** The skin unlit, as baked, and the skin coordinate each pixel shows (float32 u, v per pixel, -1 off the body). */
export function flatPass(view, scene, camera) {
  const {renderer} = view;
  renderer.unlit = true;
  renderer.texels = true;
  const rgba = view.draw(scene, camera).slice(), uv = renderer.uv;
  renderer.unlit = false;
  renderer.texels = false;
  return {rgba, uv};
}

/** Depth, near white and far dark on black, spread over the scene box's depth range as the camera sees it. */
export function depthPass(view, scene, camera, bounds) {
  let low = Infinity, high = -Infinity;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const distance = -new T.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
    low = Math.min(low, distance);
    high = Math.max(high, distance);
  }
  scene.overrideMaterial = {uniforms: {low: {value: Math.max(.01, low - .05)}, high: {value: Math.max(low + .1, high + .1)}}};
  view.renderer.setClearColor(0);
  const depth = view.draw(scene, camera).slice();
  scene.overrideMaterial = null;
  return depth;
}

/** A comic ink line on the colour picture where the depth jumps: bold against the background, thin where one part
 * lies over another. An outline belongs to the view, so it is drawn here, never baked into a skin. */
export function inkPass(colour, depth, width, height) {
  const ink = colour.slice(), bold = Math.max(1, Math.round(height / 700)), at = (x, y) => depth[(y * width + x) * 4];
  const paint = (x, y, r) => {
    for (let j = y - r + 1; j <= y + r; j++) for (let i = x - r + 1; i <= x + r; i++) if (i >= 0 && j >= 0 && i < width && j < height) ink.set([12, 10, 10, 255], (j * width + i) * 4);
  };
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const d = at(x, y), right = at(x + 1, y), down = at(x, y + 1);
    if (!d !== !right || !d !== !down) paint(x, y, bold);
    else if (d && (Math.abs(d - right) > INK_STEP || Math.abs(d - down) > INK_STEP)) paint(x, y, 1);
  }
  return ink;
}

/** White wherever anything is drawn in the depth picture, black elsewhere. */
export function maskPass(depth, width, height) {
  const mask = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const on = depth[i * 4] + depth[i * 4 + 1] + depth[i * 4 + 2] > 0 ? 255 : 0;
    mask.set([on, on, on, 255], i * 4);
  }
  return mask;
}

/** The colour picture with a background picture (RGBA, any size, stretched) wherever the mask is black. */
export function backgroundPass(colour, mask, background, width, height) {
  const both = colour.slice();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (mask[i]) continue;
    const j = (Math.min(background.height - 1, Math.floor(y * background.height / height)) * background.width
      + Math.min(background.width - 1, Math.floor(x * background.width / width))) * 4;
    both.set([background.data[j], background.data[j + 1], background.data[j + 2], 255], i);
  }
  return both;
}

/** Each rig's OpenPose points as [x, y, z] in pixels (z the projected depth, off the picture beyond ±1). */
function projectedPoints(rig, camera, width, height) {
  return posePoints(rig).map((point, i) => {
    const q = point.project(camera);
    return [(q.x + 1) * width / 2, (1 - q.y) * height / 2, rig.poseHidden?.has(i) ? 2 : q.z];   // a point the body hides (B-39) is off the picture
  });
}

/** The OpenPose skeletons of the rigs on black: each bone a line of dots in its colour, each point a larger dot. */
export function posePass(rigs, camera, width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const dot = (x, y, r, hex) => {
    const value = parseInt(hex, 16);
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(height - 1, Math.ceil(y + r)); j++)
      for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(width - 1, Math.ceil(x + r)); i++) {
        if ((i - x) ** 2 + (j - y) ** 2 > r * r) continue;
        const at = (j * width + i) * 4;
        data[at] = value >> 16;
        data[at + 1] = (value >> 8) & 255;
        data[at + 2] = value & 255;
      }
  };
  const radius = Math.max(1.5, Math.min(width, height) * .0045);
  for (const rig of rigs) {
    const points = projectedPoints(rig, camera, width, height);
    POSE_EDGES.forEach(([a, b], i) => {
      const [x, y, z] = points[a], [xx, yy, zz] = points[b];
      if (Math.abs(z) > 1 || Math.abs(zz) > 1) return;
      const steps = Math.min(10000, Math.max(1, Math.ceil(Math.hypot(xx - x, yy - y))));
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        dot(x + (xx - x) * t, y + (yy - y) * t, radius, POSE_COLOURS[i]);
      }
    });
    points.forEach(([x, y, z], i) => { if (Math.abs(z) <= 1) dot(x, y, Math.max(2, Math.min(width, height) * .006), POSE_COLOURS[i]); });
  }
  return data;
}

/** Each rig's OpenPose points in whole pixels (null when off the picture), for tools that crop around a head or hand. */
export function keypoints(rigs, camera, width, height) {
  return rigs.map(rig => posePoints(rig).map((point, i) => {
    const q = point.clone().project(camera);
    return Math.abs(q.z) <= 1 && !rig.poseHidden?.has(i) ? [Math.round((q.x + 1) * width / 2), Math.round((1 - q.y) * height / 2)] : null;
  }));
}
