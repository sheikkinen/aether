// Looks of a character figure: mannequin (as built), bare (clothing hidden, flat skin) and textured (bare, wearing the
// character's drawn views). The views were drawn from capture passes: the body in the capture pose seen by eight
// cameras framed to it, every 45° around it. Each skin part keeps its capture-pose position, so every pixel can
// find its place in each view; a view counts by how squarely it faces the surface and not at all where another part
// hid the point. The parts are rigid, so the picture moves with the joint. A point no view reaches takes its part's
// average colour (hair stays hair). Unlit: the drawings carry their own shading.
import * as T from './vendor/three.module.js';
import {defaultState, JOINTS} from './rig.js';
import {characterBounds} from './characters.js';

export const LOOKS = ['mannequin', 'bare', 'textured'];
export const VIEW_NAMES = ['front', 'frontLeft', 'left', 'backLeft', 'back', 'backRight', 'right', 'frontRight'];
// The views a head takes: eyes, nose and mouth all lie within 40° of straight ahead, so the front drawing paints the
// whole face; the diagonal drawings put the face a centimetre or two elsewhere and would double it (brief 947).
export const SQUARE_VIEWS = ['front', 'left', 'back', 'right'];
// The views only a head takes: seen exactly from the side, arms held out point at the camera, and drawings hang them
// down with the hand on the thigh instead, so the body below the head takes the other six views (brief 947).
export const HEAD_ONLY_VIEWS = ['left', 'right'];
const FRAME = [1024, 1536];         // every view's frame
const CAPTURE_FOV = 28;
const BUFFER_LONG = 768;           // the longer side of the depth buffer each view is tested against
const HIDDEN_BY = 0.02;             // metres behind the nearest surface at which a point counts as hidden
// A part far in front of a point hides it for a margin around its outline, since a drawing puts a hand or an arm a
// few centimetres from where the mesh has it: else the thigh behind a side view's hand wears its fingers (brief 947).
const FAR_IN_FRONT = 0.12;          // metres nearer the camera that counts as another part, not the surface's own curve
const OCCLUSION_MARGIN = 16;        // depth-buffer pixels (about 4 cm on the body) the margin reaches
const FRONT_FAVOUR = 100;           // the front view's head start on a head: it paints the face out to about 60°, so a side
                                    // drawing's eye or shadow never lands on the cheek (brief 947)
const FACING_POWER = 8;             // how strongly the view that faces a surface squarely wins: with eight views 45° apart,
                                     // a neighbour adds 6% where it faces squarely, not a third, so faces are not doubled (brief 947)

/** The capture pose as a figure: arms 45° out from the sides, palms forward, legs 10° apart, at the centre. Of the
 * poses measured (brief 947: arms 30° to 135°, legs 7° to 25°, four and eight views), it left the least visible skin
 * that only a glancing view reaches, posed as captured and standing; a T-pose leaves the tops of the arms unseen. */
export function captureFigure(character) {
  const pose = defaultState('standing');
  const joints = Object.fromEntries(JOINTS.map(([id]) => [id, pose.joints[id].slice()]));
  Object.assign(joints, {shoulderL: [0, 0, 45], shoulderR: [0, 0, -45], elbowL: [0, 0, 0], elbowR: [0, 0, 0],
    wristL: [0, 0, 0], wristR: [0, 0, 0], hipL: [0, 0, 10], hipR: [0, 0, -10]});
  return {character, preset: 'custom', name: 'Capture', look: 'bare', position: [0, pose.rootY, 0], joints};
}

/** The capture cameras of a rig posed for capture and wearing the bare look: one every 45° around the body, named
 * VIEW_NAMES (left is +x, the figure's own left), each framed to the body's height and width as it sees them. */
export function captureCameras(rig) {
  rig.actor.updateMatrixWorld(true);
  const box = characterBounds(rig), centre = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  const round = vector => vector.toArray().map(value => Math.round(value * 1e4) / 1e4);
  return Object.fromEntries(VIEW_NAMES.map((name, i) => {
    const angle = i * Math.PI / 4, direction = new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const wide = Math.abs(size.x * direction.z) + Math.abs(size.z * direction.x);   // the body's width across this view
    const reach = Math.max(size.y, wide * FRAME[1] / FRAME[0]) * 1.08 / 2;        // half the frame's height at the body
    const position = centre.clone().addScaledVector(direction, reach / Math.tan(CAPTURE_FOV * Math.PI / 360));
    return [name, {position: round(position), target: round(centre), fov: CAPTURE_FOV, size: FRAME}];
  }));
}

/** The depth buffer size for a frame: its shape, the longer side BUFFER_LONG. */
function bufferSize([width, height]) {
  const scale = BUFFER_LONG / Math.max(width, height);
  return [Math.round(width * scale), Math.round(height * scale)];
}

/** A three.js camera for a stored capture camera. */
export function viewCamera({position, target, fov, size = FRAME}) {
  const camera = new T.PerspectiveCamera(fov, size[0] / size[1], 0.01, 100);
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

function nearestDepths(parts, camera, [w, h]) {
  const buffer = new Float32Array(w * h).fill(Infinity), point = new T.Vector3(), corner = [];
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
  return withMargin(buffer, w, h);
}

/** The depth buffer with each part's margin: a point counts as hidden when it is HIDDEN_BY behind the nearest surface
 * at its pixel, or FAR_IN_FRONT behind the nearest surface within OCCLUSION_MARGIN pixels (a running minimum). */
function withMargin(buffer, w, h) {
  const rows = new Float32Array(w * h), near = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let least = Infinity;
    for (let k = Math.max(0, x - OCCLUSION_MARGIN); k <= Math.min(w - 1, x + OCCLUSION_MARGIN); k++) least = Math.min(least, buffer[y * w + k]);
    rows[y * w + x] = least;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let least = Infinity;
    for (let k = Math.max(0, y - OCCLUSION_MARGIN); k <= Math.min(h - 1, y + OCCLUSION_MARGIN); k++) least = Math.min(least, rows[k * w + x]);
    near[y * w + x] = Math.min(buffer[y * w + x], least + FAR_IN_FRONT - HIDDEN_BY);
  }
  return near;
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
  const [w, h] = view.buffer, cell = Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w));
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

/** The colour the views give a capture-pose point (0–255, into `colour`), or false when no view reaches it; a head's
 * point (`squareOnly`) takes only the SQUARE_VIEWS, any other point all views but the HEAD_ONLY_VIEWS. */
function blendViews(views, point, normal, colour, seen = [0, 0, 0], one = [0, 0, 0], squareOnly = false) {
  let sum = 0; colour[0] = colour[1] = colour[2] = 0;
  for (const view of views) {
    if (squareOnly ? !SQUARE_VIEWS.includes(view.name) : HEAD_ONLY_VIEWS.includes(view.name)) continue;
    const weight = viewWeight(view, point, normal, seen)[2] * (squareOnly && view.name === 'front' ? FRONT_FAVOUR : 1);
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
    const buffer = bufferSize(view.camera.size || FRAME);
    Object.assign(view, {buffer, pv: new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), eye: camera.position.clone(), nearest: nearestDepths(parts, camera, buffer)});
  }
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0];
  for (const part of parts) {
    const squareOnly = part.parent === rig.joints.head;
    if (part.geometry.userData.owner !== part) { part.geometry = part.geometry.clone(); part.geometry.userData.owner = part; }
    const geometry = part.geometry, normalMatrix = new T.Matrix3().getNormalMatrix(part.matrixWorld);
    const spots = geometry.attributes.position.clone().applyMatrix4(part.matrixWorld), normals = geometry.attributes.normal.clone().applyNormalMatrix(normalMatrix);
    const mean = [0, 0, 0]; let reached = 0;
    for (let i = 0; i < spots.count; i++) {
      if (!blendViews(textures.views, point.fromBufferAttribute(spots, i), normal.fromBufferAttribute(normals, i).normalize(), colour, undefined, undefined, squareOnly)) continue;
      for (let k = 0; k < 3; k++) mean[k] += colour[k];
      reached++;
    }
    const own = reached ? mean.map(value => value / reached / 255) : textures.skin.map(value => value / 255);
    geometry.setAttribute('capturePos', spots);
    geometry.setAttribute('captureNormal', normals);
    geometry.setAttribute('fallbackColour', new T.BufferAttribute(new Float32Array(spots.count * 3).map((_, i) => own[i % 3]), 3));
    geometry.setAttribute('squareOnly', new T.BufferAttribute(new Float32Array(spots.count).fill(squareOnly ? 1 : 0), 1));
  }
  rig.projected = true;
}

const VERTEX = `attribute vec3 capturePos; attribute vec3 captureNormal; attribute vec3 fallbackColour; attribute float squareOnly;
varying vec3 vPos; varying vec3 vNormal; varying vec3 vFallback; varying float vSquare;
void main(){ vPos = capturePos; vNormal = captureNormal; vFallback = fallbackColour; vSquare = squareOnly; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The fragment shader for `views`: the same sum as blendViews. */
function fragmentShader(views) {
  const count = views.length;
  const each = index => `  ${HEAD_ONLY_VIEWS.includes(views[index].name) ? 'if (vSquare > 0.5) ' : SQUARE_VIEWS.includes(views[index].name) ? '' : 'if (vSquare < 0.5) '}{ vec4 c = pv${index} * vec4(vPos, 1.0); vec2 uv = vec2(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    float facing = dot(n, normalize(eye${index} - vPos));
    if (facing > 0.0 && uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 && c.w <= texture2D(nearest, cell${index}.xy + min(uv, 0.9999) * cell${index}.zw).r + ${HIDDEN_BY.toFixed(3)}) {
      float w = pow(facing, ${FACING_POWER.toFixed(1)})${views[index].name === 'front' ? ` * mix(1.0, ${FRONT_FAVOUR.toFixed(1)}, step(0.5, vSquare))` : ''}; colour += texture2D(picture${index}, uv).rgb * w; sum += w; } }`;
  const indices = [...Array(count).keys()];
  return `uniform sampler2D nearest;
${indices.map(i => `uniform sampler2D picture${i}; uniform vec4 cell${i}; uniform mat4 pv${i}; uniform vec3 eye${i};`).join('\n')}
varying vec3 vPos; varying vec3 vNormal; varying vec3 vFallback; varying float vSquare;
void main(){ vec3 n = normalize(vNormal); vec3 colour = vec3(0.0); float sum = 0.0;
${indices.map(each).join('\n')}
  gl_FragColor = vec4(sum > 0.0001 ? colour / sum : vFallback, 1.0); }`;
}

const ATLAS_COLUMNS = 4;
/** All views' depth buffers in one float texture (a picture and a buffer each would pass WebGL's 16 texture units at
 * eight views), with each view's cell in it as (u, v offset, u, v size). */
function depthAtlas(views) {
  const [cw, ch] = [Math.max(...views.map(v => v.buffer[0])), Math.max(...views.map(v => v.buffer[1]))];
  const columns = Math.min(ATLAS_COLUMNS, views.length), rows = Math.ceil(views.length / columns), width = columns * cw, height = rows * ch;
  const data = new Float32Array(width * height).fill(1e9);
  const cells = views.map((view, i) => {
    const [x0, y0] = [(i % columns) * cw, Math.floor(i / columns) * ch], [w, h] = view.buffer;
    for (let y = 0; y < h; y++) data.set(view.nearest.subarray(y * w, (y + 1) * w), (y0 + y) * width + x0);
    return new T.Vector4(x0 / width, y0 / height, w / width, h / height);
  });
  const map = new T.DataTexture(data, width, height, T.RedFormat, T.FloatType); map.needsUpdate = true;
  return {map, cells};
}

/** The textured material of a character whose views are set: GPU shader, plus the same sum for the CPU renderer. */
function texturedMaterial({views}) {
  const texture = picture => { const map = new T.DataTexture(picture.data, picture.width, picture.height, T.RGBAFormat); map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true; return map; };
  const {map, cells} = depthAtlas(views), uniforms = {nearest: {value: map}};
  views.forEach((view, i) => Object.assign(uniforms, {[`picture${i}`]: {value: texture(view.picture)}, [`cell${i}`]: {value: cells[i]}, [`pv${i}`]: {value: view.pv}, [`eye${i}`]: {value: view.eye}}));
  const material = new T.ShaderMaterial({vertexShader: VERTEX, fragmentShader: fragmentShader(views), uniforms});
  const point = new T.Vector3(), normal = new T.Vector3(), colour = [0, 0, 0], seen = [0, 0, 0], one = [0, 0, 0];
  /** The CPU renderer's paint, given the triangle's corner indices and perspective-correct corner weights. */
  material.userData.paint = (geometry, corners, weights, pixels, j) => {
    const at = geometry.attributes.capturePos.array, normals = geometry.attributes.captureNormal.array, fallback = geometry.attributes.fallbackColour.array;
    const squareOnly = geometry.attributes.squareOnly.array[corners[0]] > 0.5;
    point.set(0, 0, 0); normal.set(0, 0, 0);
    corners.forEach((corner, c) => { point.x += at[corner * 3] * weights[c]; point.y += at[corner * 3 + 1] * weights[c]; point.z += at[corner * 3 + 2] * weights[c];
      normal.x += normals[corner * 3] * weights[c]; normal.y += normals[corner * 3 + 1] * weights[c]; normal.z += normals[corner * 3 + 2] * weights[c]; });
    if (!blendViews(views, point, normal.normalize(), colour, seen, one, squareOnly)) for (let k = 0; k < 3; k++) colour[k] = fallback[corners[0] * 3 + k] * 255;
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
