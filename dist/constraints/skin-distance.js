// How far a point is from a body's skin (B-35): the one measure. Read from the skin's own triangles: the distance to the
// nearest one, inside when the point lies behind it (its outward face). Each triangle rides on the bone its skin follows,
// kept in that bone's frame, so the measure needs no new skin after a joint turns; each bone's triangles sit in a grid
// of small cells, so only the few nearby are read.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, bodyShape, skinSegment, SEGMENT_IDS} from './overlap.js';

const V = () => new T.Vector3();
const CELL = 0.02;          // metres: the grid's cell
const RINGS = 8;            // cells: the farthest the search looks (16 cm); beyond, a point counts as that far out
const FAR = CELL * RINGS;
export const LIMIT = 0.005;  // metres: the one rule (B-35): no part deeper than this in any skin, the partner's or its own
const TRUST = 0.7;          // a point within this share of a core's radius is inside that part, whatever lies nearer
export const NEAR = 0.05;   // metres: read exactly this far out; a point farther from the skin is only 'clear', unless it lies in a core
const PART_OF = Object.fromEntries(SEGMENT_IDS.map(id => [id, id]));

/** The node a skin vertex follows rigidly: its heaviest bone on a skin, the mesh itself for a shape. */
function carrierOf(mesh, i) {
  if (!mesh.isSkinnedMesh) return mesh;
  const {skinIndex, skinWeight} = mesh.geometry.attributes;
  let best = 0;
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
  return mesh.skeleton.bones[skinIndex.getComponent(i, best)];
}

const spot = new T.Vector3(), turn = new T.Quaternion(), stretch = new T.Vector3(), ONE = new T.Vector3(1, 1, 1);
/** A node's world frame without its scale (B-37): a shape's mesh is scaled to its size and a figure's bones carry its
 * height, so the skin is kept in this frame, where distances are metres. */
function rigidOf(node, out = new T.Matrix4()) {
  node.matrixWorld.decompose(spot, turn, stretch);
  return out.compose(spot, turn, ONE);
}

/** A skin piece's frame in the world now (its corners are kept in it): its node's frame without scale. */
export const pieceFrame = (piece, out) => rigidOf(piece.node, out);

const cellKey = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
const cellOf = value => Math.floor(value / CELL);

/** One carrier's triangles in its own frame, their outward normals and grid. A carrier is one bone, so one segment. */
function pieceOf(node, triangles, capsule) {
  const back = rigidOf(node).invert(), corners = new Float32Array(triangles.length * 9), normals = new Float32Array(triangles.length * 3), balls = new Float32Array(triangles.length * 4);
  const grid = new Map(), centre = V(), box = new T.Box3(), tri = new T.Triangle();
  triangles.forEach(({points}, k) => {
    const [a, b, c] = points.map(p => p.clone().applyMatrix4(back));
    a.toArray(corners, k * 9); b.toArray(corners, k * 9 + 3); c.toArray(corners, k * 9 + 6);
    tri.set(a, b, c).getNormal(centre).toArray(normals, k * 3);
    box.setFromPoints([a, b, c]);
    box.getCenter(centre).toArray(balls, k * 4);
    balls[k * 4 + 3] = Math.max(centre.distanceTo(a), centre.distanceTo(b), centre.distanceTo(c));   // B-37: a quick no
    for (let x = cellOf(box.min.x); x <= cellOf(box.max.x); x++) for (let y = cellOf(box.min.y); y <= cellOf(box.max.y); y++)
      for (let z = cellOf(box.min.z); z <= cellOf(box.max.z); z++) {
        const key = cellKey(x, y, z);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(k);
      }
  });
  const core = capsule ? {line: new T.Line3(capsule.a.clone().applyMatrix4(back), capsule.b.clone().applyMatrix4(back)), radius: capsule.radius} : null;
  const bounds = new T.Box3().setFromArray(corners), sphere = bounds.getBoundingSphere(new T.Sphere());
  return {node, segment: triangles[0].segment, core, corners, normals, balls, grid, sphere, seen: new Uint32Array(triangles.length), stamp: 0, inverse: new T.Matrix4(), posedAs: new T.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)};
}

/** A figure's skin, read once as posed now: its triangles grouped by the node each one follows. */
export function skinOf(rig) {
  rig.actor.updateMatrixWorld(true);
  const byNode = new Map();
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    if (!mesh.isSkinnedMesh && mesh.material?.side === T.DoubleSide) continue;   // B-38: an open shape (the mannequin's shoulder guards, hip band) has no inside to be in
    const g = mesh.geometry, count = g.attributes.position.count, index = g.index ? g.index.array : null;
    const at = Array.from({length: count}, (_, i) => (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, V()) : V().fromBufferAttribute(g.attributes.position, i)).applyMatrix4(mesh.matrixWorld));
    const total = index ? index.length : count;
    for (let k = 0; k < total; k += 3) {
      const ids = index ? [index[k], index[k + 1], index[k + 2]] : [k, k + 1, k + 2], part = segment ?? skinSegment(mesh, ids[0]);
      if (!part) continue;   // a second arm's triangle
      const node = carrierOf(mesh, ids[0]);
      if (!byNode.has(node)) byNode.set(node, []);
      byNode.get(node).push({points: ids.map(i => at[i]), segment: PART_OF[part]});
    }
  }
  const capsules = new Map(bodyShape(rig).capsules.filter(capsule => capsule.radius > 0).map(capsule => [capsule.id, capsule]));
  return {pieces: [...byNode].map(([node, triangles]) => pieceOf(node, triangles, capsules.get(triangles[0].segment)))};
}

/** A figure's skin, read once and kept on its rig (a new pose needs no new read: triangles ride their bones). */
export const skinFor = rig => rig.skinRead ??= skinOf(rig);

const tri = new T.Triangle(), a = V(), b = V(), c = V(), closest = V(), local = V(), toward = V(), normal = V();

/** The nearest triangle of one piece to a local point, no farther than `limit`: {gap, inside, segment} or null. */
function nearestIn(piece, p, limit) {
  piece.stamp = (piece.stamp + 1) >>> 0;
  const [cx, cy, cz] = [cellOf(p.x), cellOf(p.y), cellOf(p.z)];
  let best = null;
  for (let ring = 0; ring <= RINGS; ring++) {
    if (best && best.gap <= (ring - 1) * CELL) break;
    if ((ring - 1) * CELL > limit) break;
    for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) {
      const edge = Math.abs(x) === ring || Math.abs(y) === ring, step = edge ? 1 : 2 * ring;   // inside the shell: only its two faces
      for (let z = -ring; z <= ring; z += Math.max(1, step)) {
        const list = piece.grid.get(cellKey(cx + x, cy + y, cz + z));
        if (list) best = readCell(piece, list, p, best);
      }
    }
  }
  return best && best.gap <= limit ? best : null;
}

/** The nearest of one cell's triangles not yet read, against the best so far; a tie goes to the face looking at p. */
function readCell(piece, list, p, best) {
  for (const k of list) {
    if (piece.seen[k] === piece.stamp) continue;
    piece.seen[k] = piece.stamp;
    const dx = p.x - piece.balls[k * 4], dy = p.y - piece.balls[k * 4 + 1], dz = p.z - piece.balls[k * 4 + 2];
    if (best && Math.sqrt(dx * dx + dy * dy + dz * dz) - piece.balls[k * 4 + 3] > best.gap + 1e-5) continue;   // B-37: farther than the best for sure
    tri.set(a.fromArray(piece.corners, k * 9), b.fromArray(piece.corners, k * 9 + 3), c.fromArray(piece.corners, k * 9 + 6));
    const gap = tri.closestPointToPoint(p, closest).distanceTo(p);
    if (best && gap > best.gap + 1e-5) continue;
    toward.subVectors(p, closest);
    const facing = toward.dot(normal.fromArray(piece.normals, k * 3)), lean = gap > 1e-9 ? Math.abs(facing) / gap : 1;
    if (best && gap > best.gap - 1e-5 && lean <= best.lean) continue;
    best = {gap, inside: facing < 0, segment: piece.segment, node: piece.node, lean};
  }
  return best;
}

/** The piece's inverse frame and world centre, worked out again only when its node has moved. */
function inverseOf(piece) {
  if (!piece.posedAs.equals(piece.node.matrixWorld)) {
    piece.posedAs.copy(piece.node.matrixWorld);
    rigidOf(piece.node, piece.inverse);
    piece.centre = piece.sphere.center.clone().applyMatrix4(piece.inverse);
    piece.inverse.invert();
  }
  return piece.inverse;
}

/** The nearest skin to a world point within `reach` over the pieces read: {gap, inside, segment} or null. */
function nearestSkin(skin, p, reach, except) {
  let best = null;
  for (const piece of skin.pieces) {
    if (except?.has(piece.segment)) continue;
    const limit = best ? best.gap : reach;
    const inverse = inverseOf(piece);
    if (piece.centre.distanceTo(p) - piece.sphere.radius > limit) continue;
    const found = nearestIn(piece, local.copy(p).applyMatrix4(inverse), limit);
    if (found && (!best || found.gap < best.gap)) best = found;
  }
  return best;
}

/** Whether a world point lies in the core of a piece (inside its segment's tube): there it may be deep in the body. */
function inCore(skin, p, except) {
  return skin.pieces.some(piece => piece.core && !except?.has(piece.segment) && (inverseOf(piece), piece.centre.distanceTo(p) < piece.sphere.radius)
    && piece.core.line.closestPointToPoint(local.copy(p).applyMatrix4(inverseOf(piece)), true, closest).distanceTo(local) < piece.core.radius);
}

/** The plain distance from a world point to the nearest skin within `near`, signed by that triangle's face (positive
 * inside), with its segment and the bone it rides on: {depth, segment, node}, or null when no skin is that near. No core
 * reading: a ball fitted here never reaches past the skin (B-38). */
export function skinClearance(skin, p, near = NEAR) {
  const best = nearestSkin(skin, p, near, null);
  let out = best ? {depth: best.inside ? best.gap : -best.gap, segment: best.segment, node: best.node} : null;
  for (const piece of skin.pieces) {   // a body of closed shapes (the mannequin): inside the deepest closed one, whatever lies nearer
    if (piece.node.isBone || piece.node.material?.side === T.DoubleSide || piece.centre?.distanceTo(p) > piece.sphere.radius) continue;   // an open, two-sided shape has no inside
    const own = nearestIn(piece, local.copy(p).applyMatrix4(inverseOf(piece)), near);
    if (own?.inside && (!out || own.gap > out.depth)) out = {depth: own.gap, segment: piece.segment, node: piece.node};
  }
  return out;
}

/** How deep a world point is inside a body's skin, metres (negative: outside), and the segment of the skin nearest it.
 * Exact within `near` of the skin (NEAR unless given); a point farther out reads -near. The body's bones must be posed (matrixWorld current).
 * `except` leaves some segments out of the read (a figure's own arm, read against itself): what is left must still be
 * most of a closed skin, or inside and outside cannot be told. */
export function skinDepth(skin, p, except = null, near = NEAR) {
  const best = nearestSkin(skin, p, near, except) ?? (inCore(skin, p, except) ? nearestSkin(skin, p, FAR, except) : null);
  const read = best ? {depth: best.inside ? best.gap : -best.gap, segment: best.segment} : {depth: -near, segment: null};
  return deeperInCore(skin, p, except, read);
}

/** Where a body's own parts overlap (an arm lying against its side), the nearest skin may be the other part's, which
 * says outside while the point is deep in this one; a point well inside a part's core is inside that part by at least
 * the distance to the part's own skin. */
function deeperInCore(skin, p, except, read) {
  let out = read;
  for (const piece of skin.pieces) {
    if (!piece.core || except?.has(piece.segment)) continue;
    const inverse = inverseOf(piece);
    if (piece.centre.distanceTo(p) > piece.sphere.radius) continue;
    local.copy(p).applyMatrix4(inverse);
    if (piece.core.line.closestPointToPoint(local, true, closest).distanceTo(local) > piece.core.radius * TRUST) continue;
    const own = nearestIn(piece, local, FAR);
    if (own?.inside && own.gap > out.depth) out = {depth: own.gap, segment: piece.segment};
  }
  return out;
}
