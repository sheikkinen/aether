// Inside a body's skin, exactly (B-37): a world point is inside when the skin's generalized winding number there is over
// one half (Jacobson, Kavan and Sorkine-Hornung 2013): the solid angle the skin's triangles fill round the point, over
// 4 pi. It needs no watertight mesh (a hole costs a fraction, not a wrong answer) and two overlapping closed shapes (a
// mannequin's balls and tubes) count twice, not cancel. Far triangles are taken in groups, each as one area vector at its
// centroid, as Barill et al. 2018 do with a tree; near ones are summed exactly. This replaced the core reading, which read
// up to 9 cm too deep where parts overlap (docs/research/aether-b37/phase1). The skin is the judge's (skin-distance.js):
// worn clothing and open two-sided shapes left out. Built once per pose; for the report, not for a search.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, skinSegment} from './overlap.js';

const LEVELS = [0.08, 0.02, 0.006];   // metres: the cells triangles are grouped in, coarse to fine (978 round 2: a third, finer level)
const LEAF = 48;               // a cell of this many triangles or fewer is not split further
const FAR = 2;                 // a group farther than this many times its own reach is taken as one area vector
const posed = (mesh, i) => (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, new T.Vector3()) : new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld);
/** A vertex where the model was made (its bind pose, in the mesh's own space), the same for every pose. */
export const bindPlace = (mesh, i, out = new T.Vector3()) => out.fromBufferAttribute(mesh.geometry.attributes.position, i);

/** The posed skin as world triangles [a, b, c], the segments in `except` left out (a figure's arms, read against itself);
 * with `bind`, the skin where the model was made instead (bindPlace). */
function skinTriangles(rig, except, bind = false, main = false) {
  rig.actor.updateMatrixWorld(true);
  const out = [];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    if (!mesh.isSkinnedMesh && mesh.material?.side === T.DoubleSide) continue;   // an open shape has no inside
    const index = mesh.geometry.index, count = index ? index.count : mesh.geometry.attributes.position.count, at = new Map();
    const corner = i => at.get(i) ?? at.set(i, bind ? bindPlace(mesh, i) : posed(mesh, i)).get(i), body = main ? mainPiece(mesh) : null;
    for (let k = 0; k < count; k += 3) {
      const ids = [0, 1, 2].map(o => (index ? index.getX(k + o) : k + o));
      if (body && !body.has(ids[0])) continue;
      if (except) {
        const parts = ids.map(i => segment ?? skinSegment(mesh, i));
        if (except.has(parts[1] === parts[2] ? parts[1] : parts[0])) continue;
      }
      out.push(ids.map(corner));
    }
  }
  return out;
}

const PIECES = new WeakMap();   // mesh → the vertices of its largest connected piece

/** The vertices of a mesh's largest connected piece, corners joined where they share a place as made (a seam's split
 * vertices are one): the body, without its loose pieces (978-R7-02: a hair strand of 32 triangles). */
export function mainPiece(mesh) {
  if (PIECES.has(mesh)) return PIECES.get(mesh);
  const {position} = mesh.geometry.attributes, index = mesh.geometry.index, count = index ? index.count : position.count;
  const root = new Int32Array(position.count).map((_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const join = (i, j) => { root[find(i)] = find(j); }, placed = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(5)},${position.getY(i).toFixed(5)},${position.getZ(i).toFixed(5)}`;
    if (placed.has(key)) join(i, placed.get(key)); else placed.set(key, i);
  }
  for (let k = 0; k < count; k += 3) { const a = index ? index.getX(k) : k; join(a, index ? index.getX(k + 1) : k + 1); join(a, index ? index.getX(k + 2) : k + 2); }
  const sizes = new Map();
  for (let i = 0; i < position.count; i++) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1);
  const biggest = [...sizes].reduce((best, each) => (each[1] > best[1] ? each : best))[0], out = new Set();
  for (let i = 0; i < position.count; i++) if (find(i) === biggest) out.add(i);
  PIECES.set(mesh, out);
  return out;
}

/** A test of whether a posed point lies inside the body's main connected skin, whole (978-R7-02: a loose piece's point is
 * judged against the body it lies in, not the body with its own part cut open): winding over one half and all three rays. */
export function insideBody(rig) {
  const triangles = skinTriangles(rig, null, false, true), groups = groupsOf(triangles), grid = rayGrid(triangles);
  return p => windingAt(triangles, groups, p) > 0.5 && RAYS.every(way => {
    const hits = rayHits(triangles, grid, p, way);
    return hits.filter((t, k) => k === 0 || t - hits[k - 1] > 1e-8).length % 2 === 1;
  });
}

/** A group of triangles: their indices, area vector (sum of half cross products), area-weighted centroid and reach. */
function groupOf(triangles, members) {
  const area = new T.Vector3(), centre = new T.Vector3(), cross = new T.Vector3(), mid = new T.Vector3();
  let weight = 0;
  for (const n of members) {
    const [a, b, c] = triangles[n];
    cross.subVectors(b, a).cross(mid.subVectors(c, a)).multiplyScalar(0.5);
    area.add(cross);
    const size = cross.length();
    centre.addScaledVector(mid.copy(a).add(b).add(c).divideScalar(3), size);
    weight += size;
  }
  centre.divideScalar(weight || 1);
  let reach = 0;
  for (const n of members) for (const p of triangles[n]) reach = Math.max(reach, p.distanceTo(centre));
  return {members, area, centre, reach};
}

/** Triangles grouped into cells at each of LEVELS, each cell holding its finer cells: [{...group, fine: [group]}]. A
 * cell's finer cells are built the first time a point comes near it, so a judge of bodies far apart builds few. */
function groupsOf(triangles) {
  const bin = (list, size) => {
    const cells = new Map();
    for (const n of list) {
      const [a, b, c] = triangles[n], key = ['x', 'y', 'z'].map(k => Math.floor((a[k] + b[k] + c[k]) / 3 / size)).join(',');
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(n);
    }
    return [...cells.values()];
  };
  const nest = (members, level) => {
    const group = groupOf(triangles, members);
    if (level >= LEVELS.length || members.length <= LEAF) return {...group, fine: null};   // a small cell is summed triangle by triangle
    let finer = null;
    return Object.defineProperty(group, 'fine', {get: () => (finer ??= bin(members, LEVELS[level]).map(each => nest(each, level + 1)))});
  };
  return bin(triangles.map((_, n) => n), LEVELS[0]).map(members => nest(members, 1));
}

const toA = new T.Vector3(), toB = new T.Vector3(), toC = new T.Vector3(), across = new T.Vector3(), toward = new T.Vector3();

/** The solid angle a triangle fills seen from p (Van Oosterom and Strackee 1983), positive behind its outward face. */
function solidAngle([pa, pb, pc], p) {
  toA.subVectors(pa, p); toB.subVectors(pb, p); toC.subVectors(pc, p);
  const lenA = toA.length(), lenB = toB.length(), lenC = toC.length();
  const top = toA.dot(across.crossVectors(toB, toC)), bottom = lenA * lenB * lenC + toA.dot(toB) * lenC + toA.dot(toC) * lenB + toB.dot(toC) * lenA;
  return 2 * Math.atan2(top, bottom);
}

/** A group's solid angle from p: as one area vector when far, else the sum of its finer cells' or its triangles'. */
function groupAngle(triangles, group, p) {
  toward.subVectors(group.centre, p);
  const distance = toward.length();
  if (distance > FAR * group.reach) return group.area.dot(toward) / (distance * distance * distance);
  let angle = 0;
  const fine = group.fine;
  if (fine) for (const finer of fine) angle += groupAngle(triangles, finer, p);
  else for (const n of group.members) angle += solidAngle(triangles[n], p);
  return angle;
}

/** The generalized winding number of grouped triangles at p (1 inside a closed skin, 0 outside). */
function windingAt(triangles, groups, p) {
  let angle = 0;
  for (const coarse of groups) angle += groupAngle(triangles, coarse, p);
  return angle / (4 * Math.PI);
}

/** A test of whether a world point is inside a rig's skin as posed now (with `bind`, a bind-space point inside the skin
 * where the model was made): p → true or false (winding number over one half). */
export function insideTest(rig, except = null, bind = false) {
  const triangles = skinTriangles(rig, except, bind), groups = groupsOf(triangles);
  return p => windingAt(triangles, groups, p) > 0.5;
}

const RAYS = [[1, 0.17, 0.32], [-0.24, 1, 0.18], [0.31, -0.28, 1]].map(([x, y, z]) => new T.Vector3(x, y, z).normalize());   // three skew directions
const EDGE_A = new T.Vector3(), EDGE_B = new T.Vector3(), CROSS = new T.Vector3(), FROM = new T.Vector3(), TURN = new T.Vector3();

/** How far along a ray from p a triangle lies (Moller and Trumbore 1997), or Infinity when the ray misses it. */
function rayHit([a, b, c], p, way) {
  EDGE_A.subVectors(b, a); EDGE_B.subVectors(c, a); CROSS.crossVectors(way, EDGE_B);
  const det = EDGE_A.dot(CROSS);
  if (Math.abs(det) < 1e-16) return Infinity;
  FROM.subVectors(p, a);
  const u = FROM.dot(CROSS) / det;
  if (u < 0 || u > 1) return Infinity;
  TURN.crossVectors(FROM, EDGE_A);
  const v = way.dot(TURN) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const t = EDGE_B.dot(TURN) / det;
  return t > 1e-9 ? t : Infinity;
}

const RAY_CELL = 0.03;   // metres: the grid cells a ray walks through

/** Triangles binned into RAY_CELL cells by their boxes: Map of "i,j,k" → triangle indices, and the grid's box. */
function rayGrid(triangles) {
  const cells = new Map(), box = new T.Box3(), one = new T.Box3(), cell = v => Math.floor(v / RAY_CELL);
  triangles.forEach((tri, n) => {
    one.setFromPoints(tri);
    box.union(one);
    for (let i = cell(one.min.x); i <= cell(one.max.x); i++) for (let j = cell(one.min.y); j <= cell(one.max.y); j++) for (let k = cell(one.min.z); k <= cell(one.max.z); k++) {
      const key = `${i},${j},${k}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(n);
    }
  });
  return {cells, box};
}

/** The distances along a ray from p to every triangle it meets, walking the grid cell by cell (Amanatides and Woo 1987). */
function rayHits(triangles, grid, p, way) {
  const hits = [], seen = new Set(), at = [p.x, p.y, p.z], dir = [way.x, way.y, way.z];
  const index = at.map(v => Math.floor(v / RAY_CELL)), step = dir.map(Math.sign);
  const next = dir.map((d, a) => (d === 0 ? Infinity : ((index[a] + (d > 0 ? 1 : 0)) * RAY_CELL - at[a]) / d));
  const delta = dir.map(d => (d === 0 ? Infinity : RAY_CELL / Math.abs(d)));
  const far = grid.box.distanceToPoint(p) + grid.box.getSize(new T.Vector3()).length() + RAY_CELL;
  for (let travelled = 0; travelled <= far;) {
    for (const n of grid.cells.get(index.join(',')) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      const t = rayHit(triangles[n], p, way);
      if (Number.isFinite(t)) hits.push(t);
    }
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : (next[1] < next[2] ? 1 : 2);
    travelled = next[axis];
    index[axis] += step[axis];
    next[axis] += delta[axis];
  }
  return hits.sort((x, y) => x - y);
}

/** A test of whether a world point is inside a rig's posed skin, `except` left out, by ray parity along each of three
 * skew rays (an odd count of crossings, a crossing met twice at a shared edge counted once): p → true or false. By an
 * opening in the skin (a limb left out) a ray leaves through the opening, where the winding still reads inside. With
 * `bind`, a bind-space point in the skin as the model was made. */
export function raysInside(rig, except = null, bind = false) {
  const triangles = skinTriangles(rig, except, bind), grid = rayGrid(triangles);
  return p => RAYS.every(way => {
    const hits = rayHits(triangles, grid, p, way);
    return hits.filter((t, k) => k === 0 || t - hits[k - 1] > 1e-8).length % 2 === 1;
  });
}

/** The winding number of a rig's skin as posed now at each point (for tests and probes): points → numbers. */
export function windingNumbers(rig, points, except = null) {
  const triangles = skinTriangles(rig, except), groups = groupsOf(triangles);
  return points.map(p => windingAt(triangles, groups, p));
}
