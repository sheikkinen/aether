// Pixel picking (brief 954): which figure and where on its surface a pixel of a render shows, as an anchor ready to save
// (mesh, topology, triangle, weights), with its nearest vertex, world point, normal and nearest joint; and the revision
// of a solved, framed scene, so a pick from an older render is refused. Shared by render.mjs (--pick, --inspect) and,
// later, the studio. Raycasts the posed meshes with three.js; no picture is drawn here.
import * as T from './vendor/three.module.js';
import {JOINTS} from './rig.js';
import {anchorMesh, anchorPoint, anchorsOf, figureMeshes, fingerprint, posedVertex} from './constraints/anchors.js';
import {jointPoint} from './constraints/points.js';

const round = (value, places = 4) => Number(value.toFixed(places));
const vector = (v, places = 4) => v.toArray().map(n => round(n, places));

/** A 32-bit FNV-1a hash of a text, as eight hex digits. */
function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash.toString(16).padStart(8, '0');
}

/** The revision of a solved, framed scene: its file as written (sceneText), the camera, the size and every figure's mesh
 * fingerprints. The same scene, solve and camera give the same revision on every machine. */
export function revisionOf(sceneText, camera, [w, h], rigs) {
  const meshes = rigs.map(rig => [...figureMeshes(rig)].map(([id, mesh]) => `${id}:${fingerprint(mesh)}`).join(','));
  const view = [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov ?? 0, camera.zoom ?? 1].map(n => n.toFixed(5)).join(',');
  return 'r' + hashText([sceneText, view, w, h, ...meshes].join('|'));
}

/** The joint nearest a world point on a figure. */
function nearestJoint(rig, at) {
  return JOINTS.map(([id]) => [id, jointPoint(rig, id).distanceTo(at)]).sort((a, b) => a[1] - b[1])[0][0];
}

/** The ray through a pixel's centre (zero-based, from the top left) of a w×h render. */
function rayThrough(camera, [x, y], [w, h]) {
  const ray = new T.Raycaster();
  camera.updateMatrixWorld(true);
  ray.setFromCamera(new T.Vector2((x + 0.5) / w * 2 - 1, 1 - (y + 0.5) / h * 2), camera);
  return ray;
}

/** What the pixel shows: the nearest visible figure surface, or with `only` (a figure's index) that figure's surface
 * alone, seen through anything in front. {hit: false, pixel} for the background. */
export function pickPixel(state, rigs, camera, pixel, size, {only = null} = {}) {
  const owners = new Map();
  rigs.forEach((rig, index) => {
    if (only !== null && index !== only) return;
    rig.actor.updateMatrixWorld(true);
    for (const [id, mesh] of figureMeshes(rig)) {
      if (mesh.isSkinnedMesh) mesh.computeBoundingSphere();   // as posed, so the ray finds a bent limb
      owners.set(mesh, {index, id});
    }
  });
  const hit = rayThrough(camera, pixel, size).intersectObjects([...owners.keys()], false).find(each => each.face);
  if (!hit) return {hit: false, pixel, isolated: only !== null};
  const {index, id} = owners.get(hit.object), mesh = hit.object, corners = [hit.face.a, hit.face.b, hit.face.c];
  const triangle = new T.Triangle(...corners.map(i => posedVertex(mesh, i))), weights = triangle.getBarycoord(hit.point, new T.Vector3()).toArray();
  const sum = weights[0] + weights[1] + weights[2], even = weights.map(w => Math.max(0, w) / sum).map(w => round(w, 5));
  even[2] = round(1 - even[0] - even[1], 5);   // three weights that sum to one exactly as written
  const nearest = corners[even.indexOf(Math.max(...even))], name = state.figures[index].name;
  return {hit: true, pixel, isolated: only !== null, figure: name, mesh: id, topology: fingerprint(mesh), triangle: corners, weights: even,
    vertex: nearest, world: vector(hit.point), normal: vector(triangle.getNormal(new T.Vector3()), 3), nearest_joint: nearestJoint(rigs[index], hit.point),
    anchor: {mesh: id, topology: fingerprint(mesh), triangle: corners, weights: even}};
}

/** Where a figure's named anchor is in a solved, framed scene: world, normal, pixel, and whether a ray to it is blocked. */
export function inspectAnchor(state, rigs, camera, size, figureIndex, name) {
  const anchor = anchorsOf(state, figureIndex)[name], who = `${state.figures[figureIndex].name}.${name}`;
  if (!anchor) throw Error(`${who}: no such anchor; the scene's anchors on ${state.figures[figureIndex].name} are ${Object.keys(anchorsOf(state, figureIndex)).join(', ') || 'none'}`);
  const rig = rigs[figureIndex], {at, normal} = anchorPoint(rig, anchor, who), screen = at.clone().project(camera), [w, h] = size;
  const pixel = [Math.floor((screen.x + 1) / 2 * w), Math.floor((1 - screen.y) / 2 * h)];
  const onScreen = screen.z < 1 && pixel[0] >= 0 && pixel[1] >= 0 && pixel[0] < w && pixel[1] < h;
  const seen = onScreen ? pickPixel(state, rigs, camera, pixel, size) : {hit: false};
  const own = seen.hit && seen.figure === state.figures[figureIndex].name && seen.mesh === anchor.mesh;
  anchorMesh(rig, anchor, who);
  return {figure: state.figures[figureIndex].name, anchor: name, world: vector(at), normal: normal ? vector(normal, 3) : 'unavailable', pixel,
    on_screen: onScreen, visible: own && Math.hypot(...seen.world.map((n, k) => n - at.getComponent(k))) < 0.01, nearest_joint: nearestJoint(rig, at)};
}
