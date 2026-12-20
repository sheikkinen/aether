// Looks of a character figure: mannequin (as built), bare (clothing hidden, flat skin) and textured (bare, wearing the
// character's drawn views). The views were drawn from capture passes: the body in the capture pose seen by cameras
// framed to it from the front, back, left and right. Each skin part keeps its capture-pose position, so every pixel can
// find its place in each view; a view counts by how squarely it faces the surface and not at all where another part
// hid the point. The parts are rigid, so the picture moves with the joint. A point no view reaches takes its part's
// average colour (hair stays hair). Unlit: the drawings carry their own shading.
import * as T from './vendor/three.module.js';
import {defaultState, JOINTS} from './rig.js';
import {characterBounds} from './characters.js';

export const LOOKS = ['mannequin', 'bare', 'textured'];
export const VIEW_NAMES = ['front', 'back', 'left', 'right'];
export const CAPTURE_SIZE = [1024, 1536];
const CAPTURE_FOV = 28;
const BUFFER_SIZE = [512, 768];     // the depth buffer each view is tested against
const HIDDEN_BY = 0.02;             // metres behind the nearest surface at which a point counts as hidden
const FACING_POWER = 2;             // how strongly the view that faces a surface squarely wins over a glancing one

/** The capture pose as a figure: standing, shoulders 14° out, elbows straight, at the centre. */
export function captureFigure(character) {
  const pose = defaultState('standing');
  const joints = Object.fromEntries(JOINTS.map(([id]) => [id, pose.joints[id].slice()]));
  Object.assign(joints, {shoulderL: [0, 0, 14], shoulderR: [0, 0, -14], elbowL: [0, 0, 0], elbowR: [0, 0, 0]});
  return {character, preset: 'custom', name: 'Capture', look: 'bare', position: [0, pose.rootY, 0], joints};
}

/** The capture cameras of a rig posed for capture and wearing the bare look, framed to its body: the front, the back,
 * and its left (+x) and right sides. */
export function captureCameras(rig) {
  const box = characterBounds(rig), centre = box.getCenter(new T.Vector3()), tall = box.max.y - box.min.y;
  const distance = (tall * 1.08 / 2) / Math.tan(CAPTURE_FOV * Math.PI / 360);
  const round = vector => vector.toArray().map(value => Math.round(value * 1e4) / 1e4);
  const from = (x, z) => ({position: round(centre.clone().add(new T.Vector3(x, 0, z))), target: round(centre), fov: CAPTURE_FOV});
  return {front: from(0, distance), back: from(0, -distance), left: from(distance, 0), right: from(-distance, 0)};
}

/** A three.js camera for a stored capture camera. */
export function viewCamera({position, target, fov}) {
  const camera = new T.PerspectiveCamera(fov, CAPTURE_SIZE[0] / CAPTURE_SIZE[1], 0.01, 100);
  camera.position.set(...position); camera.lookAt(new T.Vector3(...target)); camera.updateMatrixWorld(true);
  return camera;
}

/** The skin parts of a character rig (its visible meshes that are not clothing), found once. */
function skinParts(rig) {
  if (!rig.skinParts) {
    rig.skinParts = []; rig.clothing = [];
    rig.actor.traverse(node => { if (node.isMesh && node.visible) (node.material.userData.clothing ? rig.clothing : rig.skinParts).push(node); });
    for (const part of rig.skinParts) part.userData.ownMaterial = part.material;
  }
  return rig.skinParts;
}

function nearestDepths(parts, camera) {
  const [w, h] = BUFFER_SIZE, buffer = new Float32Array(w * h).fill(Infinity), point = new T.Vector3(), corner = [];
  for (const part of parts) {
    const position = part.geometry.attributes.position, index = part.geometry.index, count = index ? index.count : position.count;
    const screen = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld);
      const depth = -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
      point.project(camera);
      screen.set([(point.x + 1) * w / 2, (1 - point.y) * h / 2, depth], i * 3);
    }
    for (let k = 0; k < count; k += 3) {
      for (let c = 0; c < 3; c++) corner[c] = (index ? index.getX(k + c) : k + c) * 3;
      fillTriangle(buffer, w, h, corner.map(at => [screen[at], screen[at + 1], screen[at + 2]]));
    }
  }
  return buffer;
}

function fillTriangle(buffer, w, h, [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + .5, py = y + .5;
    const t = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, s = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, r = 1 - t - s;
    if (t < 0 || s < 0 || r < 0) continue;
    const depth = t * az + s * bz + r * cz, i = y * w + x;
    if (depth < buffer[i]) buffer[i] = depth;
  }
}

const POINT = new T.Vector4();
/** Where a capture-pose point falls in one view and how much that view counts there (0 when it faces away or is
 * hidden behind another part); `at` receives [u, v, weight]. */
export function viewWeight(view, point, normal, at) {
  POINT.set(point.x, point.y, point.z, 1).applyMatrix4(view.pv);
  const u = (POINT.x / POINT.w + 1) / 2, v = (1 - POINT.y / POINT.w) / 2;
  at[0] = u; at[1] = v; at[2] = 0;
  const toEye = view.eye.x - point.x, toEyeY = view.eye.y - point.y, toEyeZ = view.eye.z - point.z, length = Math.hypot(toEye, toEyeY, toEyeZ);
  const facing = (normal.x * toEye + normal.y * toEyeY + normal.z * toEyeZ) / length;
  if (facing <= 0 || u < 0 || u > 1 || v < 0 || v > 1) return at;
  const [w, h] = BUFFER_SIZE, cell = Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w));
  if (POINT.w <= view.nearest[cell] + HIDDEN_BY) at[2] = facing ** FACING_POWER;
  return at;
}

/** Read one view's colour at (u, v), nearest pixel; pictures are {width, height, data} with rows from the top. */
function sample(picture, u, v, at) {
  const x = Math.min(picture.width - 1, Math.max(0, Math.floor(u * picture.width)));
  const y = Math.min(picture.height - 1, Math.max(0, Math.floor(v * picture.height)));
  const i = (y * picture.width + x) * 4;
  at[0] = picture.data[i]; at[1] = picture.data[i + 1]; at[2] = picture.data[i + 2];
}

/** The colour the views give a capture-pose point (0–255, into `colour`), or false when no view reaches it. */
function blendViews(views, point, normal, colour, seen = [0, 0, 0], one = [0, 0, 0]) {
  let sum = 0; colour[0] = colour[1] = colour[2] = 0;
  for (const view of views) {
    const weight = viewWeight(view, point, normal, seen)[2];
    if (!weight) continue;
    sample(view.picture, seen[0], seen[1], one);
    for (let k = 0; k < 3; k++) colour[k] += one[k] * weight;
    sum += weight;
  }
  if (sum <= 1e-4) return false;
  for (let k = 0; k < 3; k++) colour[k] /= sum;
  return true;
}

/** Pose the rig for capture and give every skin part its capture position, normal and average colour (attributes
 * `capturePos`, `captureNormal`, `fallbackColour`; the parts are rigid, so they hold for any pose). The first rig of a
 * character also sets its views' cameras and nearest-surface depths. The caller poses the rig again afterwards. */
export function captureRig(rig, textures, place) {
  const parts = skinParts(rig);
  place(rig, captureFigure(rig.character));
  rig.actor.updateMatrixWorld(true);
  for (const view of textures.views) if (!view.pv) {
    const camera = viewCamera(view.camera);
    Object.assign(view, {pv: new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), eye: camera.position.clone(), nearest: nearestDepths(parts, camera)});
  }
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0];
  for (const part of parts) {
    if (part.geometry.userData.owner !== part) { part.geometry = part.geometry.clone(); part.geometry.userData.owner = part; }
    const geometry = part.geometry, normalMatrix = new T.Matrix3().getNormalMatrix(part.matrixWorld);
    const spots = geometry.attributes.position.clone().applyMatrix4(part.matrixWorld), normals = geometry.attributes.normal.clone().applyNormalMatrix(normalMatrix);
    const mean = [0, 0, 0]; let reached = 0;
    for (let i = 0; i < spots.count; i++) {
      if (!blendViews(textures.views, point.fromBufferAttribute(spots, i), normal.fromBufferAttribute(normals, i).normalize(), colour)) continue;
      for (let k = 0; k < 3; k++) mean[k] += colour[k];
      reached++;
    }
    const own = reached ? mean.map(value => value / reached / 255) : textures.skin.map(value => value / 255);
    geometry.setAttribute('capturePos', spots);
    geometry.setAttribute('captureNormal', normals);
    geometry.setAttribute('fallbackColour', new T.BufferAttribute(new Float32Array(spots.count * 3).map((_, i) => own[i % 3]), 3));
  }
  rig.projected = true;
}

const VERTEX = `attribute vec3 capturePos; attribute vec3 captureNormal; attribute vec3 fallbackColour;
varying vec3 vPos; varying vec3 vNormal; varying vec3 vFallback;
void main(){ vPos = capturePos; vNormal = captureNormal; vFallback = fallbackColour; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The fragment shader for `count` views: the same sum as blendViews. */
function fragmentShader(count) {
  const each = index => `  { vec4 c = pv${index} * vec4(vPos, 1.0); vec2 uv = vec2(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    float facing = dot(n, normalize(eye${index} - vPos));
    if (facing > 0.0 && uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 && c.w <= texture2D(nearest${index}, uv).r + ${HIDDEN_BY.toFixed(3)}) {
      float w = pow(facing, ${FACING_POWER.toFixed(1)}); colour += texture2D(picture${index}, uv).rgb * w; sum += w; } }`;
  const indices = [...Array(count).keys()];
  return `${indices.map(i => `uniform sampler2D picture${i}; uniform sampler2D nearest${i}; uniform mat4 pv${i}; uniform vec3 eye${i};`).join('\n')}
varying vec3 vPos; varying vec3 vNormal; varying vec3 vFallback;
void main(){ vec3 n = normalize(vNormal); vec3 colour = vec3(0.0); float sum = 0.0;
${indices.map(each).join('\n')}
  gl_FragColor = vec4(sum > 0.0001 ? colour / sum : vFallback, 1.0); }`;
}

/** The textured material of a character whose views are set: GPU shader, plus the same sum for the CPU renderer. */
function texturedMaterial({views}) {
  const texture = picture => { const map = new T.DataTexture(picture.data, picture.width, picture.height, T.RGBAFormat); map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true; return map; };
  const depths = view => { const map = new T.DataTexture(view.nearest, BUFFER_SIZE[0], BUFFER_SIZE[1], T.RedFormat, T.FloatType); map.needsUpdate = true; return map; };
  const uniforms = {};
  views.forEach((view, i) => Object.assign(uniforms, {[`picture${i}`]: {value: texture(view.picture)}, [`nearest${i}`]: {value: depths(view)}, [`pv${i}`]: {value: view.pv}, [`eye${i}`]: {value: view.eye}}));
  const material = new T.ShaderMaterial({vertexShader: VERTEX, fragmentShader: fragmentShader(views.length), uniforms});
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0], seen = [0, 0, 0], one = [0, 0, 0];
  /** The CPU renderer's paint, given the triangle's corner indices and perspective-correct corner weights. */
  material.userData.paint = (geometry, corners, weights, pixels, j) => {
    const at = geometry.attributes.capturePos.array, normals = geometry.attributes.captureNormal.array, fallback = geometry.attributes.fallbackColour.array;
    point.set(0, 0, 0); normal.set(0, 0, 0);
    corners.forEach((corner, c) => { point.x += at[corner * 3] * weights[c]; point.y += at[corner * 3 + 1] * weights[c]; point.z += at[corner * 3 + 2] * weights[c];
      normal.x += normals[corner * 3] * weights[c]; normal.y += normals[corner * 3 + 1] * weights[c]; normal.z += normals[corner * 3 + 2] * weights[c]; });
    if (!blendViews(views, point, normal.normalize(), colour, seen, one)) for (let k = 0; k < 3; k++) colour[k] = fallback[corners[0] * 3 + k] * 255;
    for (let k = 0; k < 3; k++) pixels[j + k] = Math.round(colour[k]);
  };
  return material;
}

/** Dress a character rig in a look; `textures` (from characterTextures) is needed for textured, else it shows bare. */
export function setLook(rig, look, textures, place) {
  const parts = skinParts(rig), bare = look === 'bare' || look === 'textured';
  for (const piece of rig.clothing) piece.visible = !bare;
  const wear = look === 'textured' && textures;
  if (wear && !rig.projected) captureRig(rig, textures, place);
  if (wear && !textures.material) textures.material = texturedMaterial(textures);
  for (const part of parts) part.material = wear ? textures.material : part.userData.ownMaterial;
  rig.look = look;
}

const GREY_LIMIT = 24, BRIGHT_LIMIT = 120;
/** A copy of a drawn view whose plain backdrop (light grey, reached from the border) takes the colour of the nearest
 * body pixel, so a body edge that the drawing misses by a little shows skin, not backdrop. */
export function padBackdrop(picture) {
  const {width: w, height: h} = picture, data = Uint8ClampedArray.from(picture.data), backdrop = new Uint8Array(w * h);
  const plain = i => { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; return Math.max(r, g, b) - Math.min(r, g, b) <= GREY_LIMIT && (r + g + b) / 3 >= BRIGHT_LIMIT; };
  const queue = new Int32Array(w * h); let head = 0, tail = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!backdrop[i] && plain(i)) { backdrop[i] = 1; queue[tail++] = i; } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!backdrop[i] && plain(i)) { backdrop[i] = 1; queue[tail++] = i; } }
  const neighbours = i => [i % w ? i - 1 : -1, (i + 1) % w ? i + 1 : -1, i - w, i + w].filter(n => n >= 0 && n < w * h);
  while (head < tail) for (const n of neighbours(queue[head++])) if (!backdrop[n] && plain(n)) { backdrop[n] = 1; queue[tail++] = n; }
  head = tail = 0;
  for (let i = 0; i < w * h; i++) if (!backdrop[i] && neighbours(i).some(n => backdrop[n])) queue[tail++] = i;
  while (head < tail) {
    const from = queue[head++];
    for (const n of neighbours(from)) if (backdrop[n]) { backdrop[n] = 0; data.copyWithin(n * 4, from * 4, from * 4 + 3); queue[tail++] = n; }
  }
  return {width: w, height: h, data};
}

/** What a character's textured look needs: its file's `texture` entry (views: {name: {picture, camera}}, skin) and
 * the views' pictures by name, backdrops padded; a view without a picture is left out. */
export function characterTextures(entry, pictures) {
  const views = VIEW_NAMES.filter(name => entry.views[name] && pictures[name]).map(name => ({name, camera: entry.views[name].camera, picture: padBackdrop(pictures[name])}));
  return {skin: entry.skin, views, material: null};
}
