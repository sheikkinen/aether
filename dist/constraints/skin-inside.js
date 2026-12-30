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

/** The posed skin as world triangles [a, b, c], the segments in `except` left out (a figure's arms, read against itself). */
function skinTriangles(rig, except) {
  rig.actor.updateMatrixWorld(true);
  const out = [];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    if (!mesh.isSkinnedMesh && mesh.material?.side === T.DoubleSide) continue;   // an open shape has no inside
    const index = mesh.geometry.index, count = index ? index.count : mesh.geometry.attributes.position.count, at = new Map();
    const corner = i => at.get(i) ?? at.set(i, posed(mesh, i)).get(i);
    for (let k = 0; k < count; k += 3) {
      const ids = [0, 1, 2].map(o => (index ? index.getX(k + o) : k + o));
      if (except) {
        const parts = ids.map(i => segment ?? skinSegment(mesh, i));
        if (except.has(parts[1] === parts[2] ? parts[1] : parts[0])) continue;
      }
      out.push(ids.map(corner));
    }
  }
  return out;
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

/** A test of whether a world point is inside a rig's skin as posed now: p → true or false (winding number over one half). */
export function insideTest(rig, except = null) {
  const triangles = skinTriangles(rig, except), groups = groupsOf(triangles);
  return p => windingAt(triangles, groups, p) > 0.5;
}

/** The winding number of a rig's skin as posed now at each point (for tests and probes): points → numbers. */
export function windingNumbers(rig, points, except = null) {
  const triangles = skinTriangles(rig, except), groups = groupsOf(triangles);
  return points.map(p => windingAt(triangles, groups, p));
}
