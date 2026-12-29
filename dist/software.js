import * as T from './vendor/three.module.js';
import {lightOn, shading} from './lights.js';
// Deterministic opaque triangle rasterizer. Three.js supplies scene graph, matrices,
// geometry and camera projection; the fallback performs z-buffered CPU rendering.

const UNLIT = Object.freeze([1, 1, 1]);
const EDGE = .00001;   // how far outside a triangle a pixel centre may lie and still count as inside

/** A skinned mesh's points as posed now, in the mesh's own frame. */
function skinnedPoints(mesh) {
  const n = mesh.geometry.attributes.position.count, out = new Float32Array(n * 3), v = new T.Vector3();
  for (let i = 0; i < n; i++) mesh.getVertexPosition(i, v).toArray(out, i * 3);
  return new T.BufferAttribute(out, 3);
}

/** Each point on screen: x and y in pixels, z in clip depth (-1..1) and the distance in front of the camera, four
 * numbers a point. */
function screenPoints(mesh, points, view, projectedView, w, h) {
  const modelView = new T.Matrix4().multiplyMatrices(view, mesh.matrixWorld);
  const modelViewProjection = new T.Matrix4().multiplyMatrices(projectedView, mesh.matrixWorld);
  const p = new T.Vector4(), q = new T.Vector4(), coords = new Float32Array(points.count * 4);
  for (let i = 0; i < points.count; i++) {
    p.set(points.getX(i), points.getY(i), points.getZ(i), 1);
    q.copy(p).applyMatrix4(modelView);
    p.applyMatrix4(modelViewProjection);
    const j = i * 4;
    coords[j] = (p.x / p.w + 1) * w / 2;
    coords[j + 1] = (1 - p.y / p.w) * h / 2;
    coords[j + 2] = p.z / p.w;
    coords[j + 3] = -q.z;
  }
  return coords;
}

export class SoftwareRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha: false});
    if (!this.ctx) throw Error('Canvas 2D unavailable');
    this.clear = 0x161e29;
  }

  setPixelRatio() {}

  setClearColor(colour) {
    this.clear = colour;
  }

  setSize(w, h) {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** Draw the scene's visible meshes and grid lines through the camera, nearest surface wins. */
  render(scene, camera) {
    const w = this.canvas.width, h = this.canvas.height, image = this.ctx.createImageData(w, h);
    const frame = {w, h, camera, pixels: image.data, zbuf: new Float32Array(w * h), depth: scene.overrideMaterial?.uniforms, unlit: this.unlit,
      uv: this.texels ? new Float32Array(w * h * 2).fill(-1) : null};
    this.uv = frame.uv;
    frame.zbuf.fill(Infinity);
    this.zbuf = frame.zbuf;   // kept after the render: each pixel's clip depth (Infinity where nothing), for node/closeups.mjs
    const background = this.clear, {pixels} = frame;
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = (background >> 16) & 255;
      pixels[i + 1] = (background >> 8) & 255;
      pixels[i + 2] = background & 255;
      pixels[i + 3] = 255;
    }
    frame.shade = shading(scene.userData.lights);   // B-34: the scene's lights, or exactly the old ones
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const view = camera.matrixWorldInverse, projectedView = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, view);
    const lines = [];
    scene.traverseVisible(object => {
      if (!object.isMesh && !object.isLineSegments) return;
      const points = object.isSkinnedMesh ? skinnedPoints(object) : object.geometry.attributes.position;
      if (!points) return;
      const coords = screenPoints(object, points, view, projectedView, w, h);
      if (object.isLineSegments) {
        if (!frame.depth) lines.push(coords);
        return;
      }
      if (object.isMesh) drawMesh(object, points, coords, frame);
    });
    for (const coords of lines) drawLines(coords, frame);
    this.ctx.putImageData(image, 0, 0);
  }
}

/** Fill a mesh's triangles: lit flat colour, the depth grey, or the material's own paint function. */
function drawMesh(mesh, points, coords, frame) {
  const geometry = mesh.geometry, index = geometry.index, n = index ? index.count : points.count;
  const material = mesh.material, colour = material.color || new T.Color(0xffffff);
  const rgb = colour.clone().convertLinearToSRGB(), metal = material.metalness || 0;
  const normalMatrix = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const normal = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3();
  for (let k = 0; k < n; k += 3) {
    const corners = index ? [index.getX(k), index.getX(k + 1), index.getX(k + 2)] : [k, k + 1, k + 2];
    const [A, B, C] = corners.map(corner => corner * 4);
    if (coords[A + 3] <= 0 || coords[B + 3] <= 0 || coords[C + 3] <= 0) continue;   // behind the camera
    a.fromBufferAttribute(points, corners[0]);
    b.fromBufferAttribute(points, corners[1]);
    c.fromBufferAttribute(points, corners[2]);
    normal.crossVectors(u.subVectors(b, a), v.subVectors(c, a)).applyMatrix3(normalMatrix).normalize();
    const light = material.isMeshBasicMaterial || frame.unlit ? UNLIT : lightOn(normal, frame.shade);   // one number a channel
    const flat = [Math.min(255, rgb.r * 255 * light[0] + metal * 18), Math.min(255, rgb.g * 255 * light[1] + metal * 18),
      Math.min(255, rgb.b * 255 * light[2] + metal * 18)];
    fillTriangle(coords, [A, B, C], frame, (j, t, s, r) => {
      const paint = material.userData?.paint;
      if (frame.uv && !frame.depth) skinTexel(geometry, corners, cornerWeights(coords, [A, B, C], frame.camera, t, s, r), frame.uv, j / 4);
      if (frame.depth) depthGrey(coords, [A, B, C], frame, j, t, s, r);
      else if (paint) paint(geometry, corners, cornerWeights(coords, [A, B, C], frame.camera, t, s, r), frame.pixels, j, mesh, frame.camera, light);
      else {
        frame.pixels[j] = flat[0];
        frame.pixels[j + 1] = flat[1];
        frame.pixels[j + 2] = flat[2];
      }
    });
  }
}

/** Visit every pixel the triangle covers in front of what is drawn there; shade(j, t, s, r) colours pixel byte j at
 * barycentric weights t, s, r of the corners. */
function fillTriangle(coords, [A, B, C], {w, h, zbuf}, shade) {
  const ax = coords[A], ay = coords[A + 1], bx = coords[B], by = coords[B + 1], cx = coords[C], cy = coords[C + 1];
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < .00001) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
  if (x1 < x0 || y1 < y0) return;
  const inverse = 1 / area;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + .5, py = y + .5;
    const t = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inverse;
    const s = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inverse;
    const r = 1 - t - s;
    if (t < -EDGE || s < -EDGE || r < -EDGE) continue;
    const z = t * coords[A + 2] + s * coords[B + 2] + r * coords[C + 2], i = y * w + x;
    if (z < -1 || z > 1 || z >= zbuf[i]) continue;
    zbuf[i] = z;
    shade(i * 4, t, s, r);
  }
}

/** The depth pass: grey by distance between the depth material's low and high, white nearest. */
function depthGrey(coords, [A, B, C], {camera, depth, pixels}, j, t, s, r) {
  const distance = camera.isPerspectiveCamera
    ? 1 / (t / coords[A + 3] + s / coords[B + 3] + r / coords[C + 3])
    : t * coords[A + 3] + s * coords[B + 3] + r * coords[C + 3];
  const grey = Math.round(255 * T.MathUtils.clamp(1 - (distance - depth.low.value) / (depth.high.value - depth.low.value), 0, 1));
  pixels[j] = pixels[j + 1] = pixels[j + 2] = grey;
}

/** The corners' weights at a pixel, corrected for perspective. */
function cornerWeights(coords, [A, B, C], camera, t, s, r) {
  if (!camera.isPerspectiveCamera) return [t, s, r];
  const pa = t / coords[A + 3], pb = s / coords[B + 3], pc = r / coords[C + 3], all = pa + pb + pc;
  return [pa / all, pb / all, pc / all];
}

/** Record at pixel i the skin texture coordinate (u, v) the pixel shows; -1 where no skinned surface is drawn. */
function skinTexel(geometry, corners, weights, uv, i) {
  const coordinates = geometry.attributes.uv;
  if (!coordinates) { uv[i * 2] = uv[i * 2 + 1] = -1; return; }
  uv[i * 2] = weights.reduce((sum, w, k) => sum + w * coordinates.getX(corners[k]), 0);
  uv[i * 2 + 1] = weights.reduce((sum, w, k) => sum + w * coordinates.getY(corners[k]), 0);
}

/** Grid segments, depth-tested against the opaque geometry. */
function drawLines(coords, {w, h, zbuf, pixels}) {
  for (let i = 0; i < coords.length; i += 8) {
    if (coords[i + 3] <= 0 || coords[i + 7] <= 0) continue;
    const dx = coords[i + 4] - coords[i], dy = coords[i + 5] - coords[i + 1];
    const steps = Math.min(3000, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    for (let j = 0; j <= steps; j++) {
      const t = steps ? j / steps : 0, x = Math.round(coords[i] + dx * t), y = Math.round(coords[i + 1] + dy * t);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const z = coords[i + 2] * (1 - t) + coords[i + 6] * t, at = y * w + x;
      if (z >= zbuf[at] || z < -1 || z > 1) continue;
      pixels[at * 4] = 47;
      pixels[at * 4 + 1] = 59;
      pixels[at * 4 + 2] = 76;
    }
  }
}
