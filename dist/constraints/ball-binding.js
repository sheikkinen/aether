// How a ball rides the body (B-37): bound like the skin it fills. A ball takes the skin weights of the skin round it
// (the mean of the bone weights of its own part's skin vertices within its reach: a hand hanging at the hip lends the
// hip ball nothing) and keeps its centre in each of those bones'
// frames; posed, its centre is the weighted mean of where each bone carries it, as linear blend skinning moves a
// vertex (Herrmann et al. 2026 bind their sphere proxy with the mesh's own weights). So a ball at the armpit moves
// between the arm and the chest as the skin there does, instead of riding one bone out of the skin. A shape that is not
// skinned (a mannequin's ball or tube) carries its balls on its own joint.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, skinSegment} from './overlap.js';

const CELL = 0.03;      // metres: the grid the skin vertices are binned in
const MARGIN = 0.01;    // metres past a ball's surface that still counts as its skin

/** The posed skin vertices of a rig's skinned meshes, binned: {cells: Map key → [{p, segment, bones: [[bone, weight]]}]}. */
export function weightedSkin(rig) {
  rig.actor.updateMatrixWorld(true);
  const cells = new Map();
  for (const {mesh} of bodyMeshes(rig, {worn: false})) {
    if (!mesh.isSkinnedMesh) continue;
    const {skinIndex, skinWeight, position} = mesh.geometry.attributes, index = mesh.geometry.index;
    const used = index ? new Set(index.array) : null;   // only vertices the mesh's own triangles draw: a hidden second arm's copies are left out
    for (let i = 0; i < position.count; i++) {
      if (used && !used.has(i)) continue;
      const p = mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld), bones = [];
      for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k) > 0) bones.push([mesh.skeleton.bones[skinIndex.getComponent(i, k)], skinWeight.getComponent(i, k)]);
      const key = keyOf(p);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({p, segment: skinSegment(mesh, i), bones});
    }
  }
  return {cells};
}

const keyOf = p => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)},${Math.floor(p.z / CELL)}`;

/** The bones a ball of `segment` at world centre `p` of `radius` rides, with weights summing to one: [[bone, weight]],
 * or null where none of its part's skinned vertices is within its reach (a shape's ball). */
export function ballWeights(skin, segment, p, radius) {
  const reach = radius + MARGIN, span = Math.ceil(reach / CELL), [x, y, z] = keyOf(p).split(',').map(Number), sums = new Map();
  let count = 0;
  for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) for (let k = -span; k <= span; k++) {
    for (const vertex of skin.cells.get(`${x + i},${y + j},${z + k}`) ?? []) {
      if (vertex.segment !== segment || vertex.p.distanceTo(p) > reach) continue;
      count++;
      for (const [bone, weight] of vertex.bones) sums.set(bone, (sums.get(bone) ?? 0) + weight);
    }
  }
  if (!count) return null;
  const total = [...sums.values()].reduce((sum, weight) => sum + weight, 0);
  return [...sums].map(([bone, weight]) => [bone, weight / total]).filter(([, weight]) => weight > 0.01);
}

/** A ball's binding: its world centre `p` kept in each bone's frame: [{node, centre, weight}]. */
export function bindBall(p, weights) {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  return weights.map(([node, weight]) => ({node, centre: p.clone().applyMatrix4(node.matrixWorld.clone().invert()), weight: weight / total}));
}

const carried = new T.Vector3();

/** Where a bound ball's centre is as the rig is posed now, written into `out`. */
export function placeBound(bound, out) {
  out.set(0, 0, 0);
  for (const {node, centre, weight} of bound) out.addScaledVector(carried.copy(centre).applyMatrix4(node.matrixWorld), weight);
  return out;
}
