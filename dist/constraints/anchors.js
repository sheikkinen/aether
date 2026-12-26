// Surface anchors (brief 954, docs: AGENTS.md "Pick a point on a body"): a named point on a figure's own surface, picked
// from a render and kept in the scene's `anchors:` as a triangle and three weights (or one vertex), and its mesh's
// topology so a changed body is refused, never guessed. Each time the solver asks, the point is worked out from the
// triangle's corners as posed, so it follows the body. Data and geometry only: picking is in pick.js.
import * as T from '../vendor/three.module.js';
import {JOINTS} from '../rig.js';
import {FIGURE_POINTS} from './figure-points.js';

export const WEIGHT_TOLERANCE = 1e-4;   // the weights must sum to one within this
export const REACH_REST = 0.02;          // metres: a hand reaching an anchor rests this far off the surface, along its normal
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const TAKEN = new Set([...Object.keys(FIGURE_POINTS), ...JOINTS.map(([id]) => id), 'centre', 'top']);

function demand(ok, message) { if (!ok) throw Error(message); }
const isIndex = value => Number.isInteger(value) && value >= 0 && value < 1e8;

/** A figure's visible meshes by a stable id: the mesh's name (an unnamed one: its parent's name and .mesh, as head.mesh),
 * with #2, #3 ... for later meshes of the same name, in the order the body is built. */
export function figureMeshes(rig) {
  const found = new Map(), seen = new Map();
  rig.actor.traverse(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return;
    for (let up = node; up; up = up.parent) if (!up.visible) return;
    const base = node.name || `${node.parent?.name || 'figure'}.mesh`, count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    found.set(count === 1 ? base : `${base}#${count}`, node);
  });
  return found;
}

/** A mesh's topology fingerprint: its vertex count and a 32-bit FNV-1a hash of its triangle list, as `v<count>-<hash>`. */
export function fingerprint(mesh) {
  const geometry = mesh.geometry;
  if (geometry.userData.fingerprint) return geometry.userData.fingerprint;
  const index = geometry.index?.array, count = geometry.attributes.position.count;
  let hash = 0x811c9dc5;
  const mix = value => { for (let k = 0; k < 4; k++) { hash ^= (value >>> (k * 8)) & 0xff; hash = Math.imul(hash, 0x01000193) >>> 0; } };
  if (index) for (let i = 0; i < index.length; i++) mix(index[i]);
  else mix(count);
  return geometry.userData.fingerprint = `v${count}-${hash.toString(16).padStart(8, '0')}`;
}

/** Check one anchor as written; `who` names it in messages. */
function checkAnchor(entry, who) {
  demand(entry && typeof entry === 'object' && !Array.isArray(entry), `${who}: an anchor is {mesh, topology, triangle, weights} or {mesh, topology, vertex}`);
  for (const key of Object.keys(entry)) demand(['mesh', 'topology', 'triangle', 'weights', 'vertex'].includes(key), `${who}: an anchor takes no ${key}`);
  demand(typeof entry.mesh === 'string' && entry.mesh.length <= 80, `${who}: needs mesh, the mesh's name from --pick (Skin on a body from a model)`);
  demand(typeof entry.topology === 'string' && entry.topology.length <= 40, `${who}: needs topology, the fingerprint --pick gave`);
  demand((entry.triangle === undefined) !== (entry.vertex === undefined), `${who}: give either triangle with weights, or vertex`);
  if (entry.vertex !== undefined) {
    demand(isIndex(entry.vertex) && entry.weights === undefined, `${who}: vertex is one vertex number, with no weights`);
    return;
  }
  demand(Array.isArray(entry.triangle) && entry.triangle.length === 3 && entry.triangle.every(isIndex) && new Set(entry.triangle).size === 3, `${who}: triangle is three different vertex numbers`);
  const weights = entry.weights;
  demand(Array.isArray(weights) && weights.length === 3 && weights.every(w => typeof w === 'number' && Number.isFinite(w) && w >= 0), `${who}: weights are three numbers, none negative`);
  demand(Math.abs(weights[0] + weights[1] + weights[2] - 1) <= WEIGHT_TOLERANCE, `${who}: weights must sum to 1 (they sum to ${(weights[0] + weights[1] + weights[2]).toFixed(5)})`);
}

/** Check a scene's `anchors:` against its figures: {figure name: {anchor name: anchor}}; returns a copy as written. */
export function readAnchors(raw, scene) {
  demand(raw && typeof raw === 'object' && !Array.isArray(raw), 'anchors: a map of figure names, each a map of anchor names');
  const names = (scene.figures ?? []).map(figure => String(figure.name).toLowerCase());
  for (const [figure, own] of Object.entries(raw)) {
    demand(names.includes(figure.toLowerCase()), `anchors: no figure called ${figure}; figures are ${names.join(', ')}`);
    demand(own && typeof own === 'object' && !Array.isArray(own), `anchors.${figure}: a map of anchor names`);
    for (const [name, entry] of Object.entries(own)) {
      demand(NAME.test(name), `anchors.${figure}.${name}: a name is letters, digits and _ (starting with a letter)`);
      demand(!TAKEN.has(name), `anchors.${figure}.${name}: ${name} is already a figure point or joint; choose another name`);
      checkAnchor(entry, `anchors.${figure}.${name}`);
    }
  }
  return structuredClone(raw);
}

/** The anchors a scene gives one figure (by its index), {} when none. */
export function anchorsOf(scene, index) {
  const name = String(scene?.figures?.[index]?.name ?? '').toLowerCase();
  const key = Object.keys(scene?.anchors ?? {}).find(each => each.toLowerCase() === name);
  return key ? scene.anchors[key] : {};
}

/** Whether the triangle's corners, in this order or turned, are one of the mesh's triangles; found once per mesh. */
function hasTriangle(mesh, [a, b, c]) {
  const geometry = mesh.geometry, cache = geometry.userData.triangleKeys ??= new Set();
  if (!cache.size) {
    const index = geometry.index?.array, count = index ? index.length : geometry.attributes.position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const [x, y, z] = index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2];
      cache.add(`${x},${y},${z}`); cache.add(`${y},${z},${x}`); cache.add(`${z},${x},${y}`);
    }
  }
  return cache.has(`${a},${b},${c}`);
}

/** A vertex of a mesh as posed, in the world. */
export function posedVertex(mesh, i) {
  return mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld);
}

/** The posed outward normal of a single vertex: the mean of its triangles' normals, or null when it has none. */
function vertexNormal(mesh, vertex) {
  const index = mesh.geometry.index?.array, sum = new T.Vector3();
  if (!index) return null;
  for (let i = 0; i + 2 < index.length; i += 3) {
    if (index[i] !== vertex && index[i + 1] !== vertex && index[i + 2] !== vertex) continue;
    sum.add(new T.Triangle(posedVertex(mesh, index[i]), posedVertex(mesh, index[i + 1]), posedVertex(mesh, index[i + 2])).getNormal(new T.Vector3()));
  }
  return sum.lengthSq() > 0 ? sum.normalize() : null;
}

/** The mesh an anchor names on a figure, checked against its topology; throws naming what is wrong. */
export function anchorMesh(rig, anchor, who) {
  rig.actor.updateMatrixWorld(true);
  const meshes = figureMeshes(rig), mesh = meshes.get(anchor.mesh);
  demand(mesh, `${who}: the figure has no mesh ${anchor.mesh}; its meshes are ${[...meshes.keys()].slice(0, 12).join(', ')}${meshes.size > 12 ? ', ...' : ''}`);
  const found = fingerprint(mesh);
  demand(found === anchor.topology, `${who}: mesh ${anchor.mesh} has changed (topology ${found}, the anchor was picked on ${anchor.topology}); pick the point again`);
  return mesh;
}

/** An anchor's place on its figure as posed now: {at, normal}; normal is null when it cannot be told. */
export function anchorPoint(rig, anchor, who = 'anchor') {
  const mesh = anchorMesh(rig, anchor, who), count = mesh.geometry.attributes.position.count;
  if (anchor.vertex !== undefined) {
    demand(anchor.vertex < count, `${who}: vertex ${anchor.vertex} is past the mesh's ${count} vertices`);
    return {at: posedVertex(mesh, anchor.vertex), normal: vertexNormal(mesh, anchor.vertex)};
  }
  demand(anchor.triangle.every(i => i < count) && hasTriangle(mesh, anchor.triangle), `${who}: [${anchor.triangle.join(', ')}] is not a triangle of mesh ${anchor.mesh}`);
  const corners = anchor.triangle.map(i => posedVertex(mesh, i)), triangle = new T.Triangle(...corners);
  demand(triangle.getArea() > 1e-12, `${who}: the triangle has no area as posed`);
  const at = corners.reduce((sum, corner, k) => sum.add(corner.clone().multiplyScalar(anchor.weights[k])), new T.Vector3());
  return {at, normal: triangle.getNormal(new T.Vector3())};
}
