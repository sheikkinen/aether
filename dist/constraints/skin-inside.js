// Inside a body's skin, exactly (B-37 phase 1): a world point is inside when a ray from it crosses the posed skin an odd
// number of times, voted over three rays along the axes (a ray grazing an edge or a gap in the mesh is outvoted). The
// skinned meshes are one surface; each separate shape (a mannequin's balls and tubes, which overlap) is its own, and a
// point inside any of them is inside: two overlapping shapes would cancel each other's crossings. This
// replaced the core reading, which read up to 9 cm too deep where the body's parts overlap (measured against this test
// on the eight test scenes, docs/research/aether-b37). The skin is the judge's (skin-distance.js): worn clothing and
// open two-sided shapes left out. Built once per pose; for the report, not for a search.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, skinSegment} from './overlap.js';

const CELL = 0.01;   // metres: the grid cell a ray looks up its triangles in
const AXES = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
const posed = (mesh, i) => (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, new T.Vector3()) : new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld);

/** The posed skin as closed surfaces, each a list of world triangles [a, b, c]: the skinned meshes together, each shape
 * alone; the segments in `except` left out (a figure's arms, read against itself). */
function skinSurfaces(rig, except) {
  rig.actor.updateMatrixWorld(true);
  const skinned = [], surfaces = [skinned];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    const out = mesh.isSkinnedMesh ? skinned : [];
    if (out !== skinned) surfaces.push(out);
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
  return surfaces.filter(list => list.length);
}

/** For rays along one axis: the triangles under each cell of the other two coordinates. */
function rayGrid(triangles, axis) {
  const [u, v] = [0, 1, 2].filter(k => k !== axis), cells = new Map();
  triangles.forEach((corners, n) => {
    const us = corners.map(p => p.getComponent(u)), vs = corners.map(p => p.getComponent(v));
    for (let a = Math.floor(Math.min(...us) / CELL); a <= Math.floor(Math.max(...us) / CELL); a++)
      for (let b = Math.floor(Math.min(...vs) / CELL); b <= Math.floor(Math.max(...vs) / CELL); b++) {
        const key = a * 100000 + b;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(n);
      }
  });
  return {axis, u, v, cells};
}

/** A test of whether a world point is inside a rig's skin as posed now: p → true or false. */
export function insideTest(rig, except = null) {
  const tests = skinSurfaces(rig, except).map(surfaceTest);
  return p => tests.some(test => test(p));
}

/** Whether a point is inside one closed surface, by three axis rays' parity. */
function surfaceTest(triangles) {
  const grids = [0, 1, 2].map(axis => rayGrid(triangles, axis)), ray = new T.Ray(), hit = new T.Vector3();
  return p => {
    let votes = 0;
    for (const {axis, u, v, cells} of grids) {
      ray.set(p, AXES[axis]);
      let crossings = 0;
      for (const n of cells.get(Math.floor(p.getComponent(u) / CELL) * 100000 + Math.floor(p.getComponent(v) / CELL)) ?? []) {
        const [a, b, c] = triangles[n];
        if (ray.intersectTriangle(a, b, c, false, hit)) crossings++;
      }
      votes += crossings % 2;
    }
    return votes >= 2;
  };
}
