// How far a point is from a body's skin (B-35): the one measure. Read from the skin's own triangles: the distance to the
// nearest one, inside when the point lies behind it (its outward face). Each triangle rides on the bone its skin follows,
// kept in that bone's frame, so the measure needs no new skin after a joint turns; each bone's triangles sit in a grid
// of small cells, so only the few nearby are read.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, SEGMENT_IDS, triangleSegment} from './overlap.js';

const V = () => new T.Vector3();
const CELL = 0.02;          // metres: the grid's cell
const RINGS = 8;            // cells: the farthest the search looks (16 cm); beyond, a point counts as that far out
const FAR = CELL * RINGS;
export const LIMIT = 0.005;  // metres: the one rule (B-35): no part deeper than this in any skin, the partner's or its own
export const NEAR = 0.05;   // metres: read exactly this far out; a point farther from the skin is only 'clear', unless it is inside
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
function pieceOf(node, triangles) {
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
  const bounds = new T.Box3().setFromArray(corners), sphere = bounds.getBoundingSphere(new T.Sphere());
  return {node, segment: triangles[0].segment, corners, normals, balls, grid, sphere, seen: new Uint32Array(triangles.length), stamp: 0, inverse: new T.Matrix4(), posedAs: new T.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)};
}

/** A figure's skin, read once as posed now (with `bind`, as the model was made, in the mesh's own space): its triangles
 * grouped by the node each one follows. */
export function skinOf(rig, bind = false) {
  rig.actor.updateMatrixWorld(true);
  const byNode = new Map();
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    if (!mesh.isSkinnedMesh && mesh.material?.side === T.DoubleSide) continue;   // B-38: an open shape (the mannequin's shoulder guards, hip band) has no inside to be in
    const g = mesh.geometry, count = g.attributes.position.count, index = g.index ? g.index.array : null;
    const at = Array.from({length: count}, (_, i) => bind ? V().fromBufferAttribute(g.attributes.position, i) : (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, V()) : V().fromBufferAttribute(g.attributes.position, i)).applyMatrix4(mesh.matrixWorld));
    const total = index ? index.length : count;
    for (let k = 0; k < total; k += 3) {
      const ids = index ? [index[k], index[k + 1], index[k + 2]] : [k, k + 1, k + 2], part = segment ?? triangleSegment(mesh, ids);
      if (!part) continue;   // a second arm's triangle
      const node = carrierOf(mesh, ids[0]), key = `${node.uuid} ${part}`;   // 978-R8-01: one piece per bone and part (a piece has one part: the
      if (!byNode.has(key)) byNode.set(key, {node, triangles: []});           // clavicle carries arm triangles too, once read as chest)
      byNode.get(key).triangles.push({points: ids.map(i => at[i]), segment: PART_OF[part]});
    }
  }
  return {pieces: [...byNode.values()].map(({node, triangles}) => pieceOf(bind ? new T.Object3D() : node, triangles))};   // as made: pieces that never move
}

/** A figure's skin, read once and kept on its rig: its triangles ride their bones from that read, which a pose far
 * from it bends out of true (978-R5: a bent elbow's forearm or a lifted leg read centimetres off), so the readers of a
 * posed body read it again as posed at fixed points (readAsPosed). */
export const skinFor = rig => rig.skinRead ??= skinOf(rig);

/** Read these figures' skins again as they are posed now (each rig's skinRead; its rest read for fitting balls is kept
 * apart, balls.js), at fixed points of a solve, so every run reads the same. */
export function readAsPosed(world, indexes = world.rigs.map((rig, index) => index)) {
  for (const index of indexes) { const rig = world.rigs[index]; if (rig) rig.skinRead = skinOf(rig); }   // 978-R6-04: also a skin not read
  // yet (a reopened scene), which the ball fit would otherwise read at rest
}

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
function nearestSkin(skin, p, reach, except, only = null) {
  let best = null;
  const order = [];   // the nearest pieces first, so the reach shrinks to the first skin found
  for (const piece of skin.pieces) {
    if (except?.has(piece.segment) || (only && piece.segment !== only)) continue;
    inverseOf(piece);
    const near = piece.centre.distanceTo(p) - piece.sphere.radius;
    if (near <= reach) order.push([near, piece]);
  }
  order.sort((x, y) => x[0] - y[0]);
  for (const [near, piece] of order) {
    const limit = best ? best.gap : reach;
    if (near > limit) break;
    const found = nearestIn(piece, local.copy(p).applyMatrix4(piece.inverse), limit);
    if (found && (!best || found.gap < best.gap)) best = found;
  }
  return best;
}

/** The plain distance from a world point to the nearest skin within `near`, signed by that triangle's face (positive
 * inside), with its segment and the bone it rides on: {depth, segment, node}, or null when no skin is that near. A ball fitted
 * here never reaches past the skin (B-38). With `only`, one segment's skin alone is read. */
export function skinClearance(skin, p, near = NEAR, only = null) {
  const best = nearestSkin(skin, p, near, null, only);
  let out = best ? {depth: best.inside ? best.gap : -best.gap, segment: best.segment, node: best.node} : null;
  for (const piece of skin.pieces) {   // a body of closed shapes (the mannequin): inside the deepest closed one, whatever lies nearer
    if ((only && piece.segment !== only) || piece.node.isBone || piece.node.material?.side === T.DoubleSide || piece.centre?.distanceTo(p) > piece.sphere.radius) continue;   // an open, two-sided shape has no inside
    const own = nearestIn(piece, local.copy(p).applyMatrix4(inverseOf(piece)), near);
    if (own?.inside && (!out || own.gap > out.depth)) out = {depth: own.gap, segment: piece.segment, node: piece.node};
  }
  return out;
}

/** How far a world point is inside one segment's own skin (metres; negative: outside), or -near when none of it is that
 * near: a ball's room in its own part, whatever other parts press round it (skinClearance on that segment alone). */
export const ownClearance = (skin, p, segment, near = NEAR) => skinClearance(skin, p, near, segment)?.depth ?? -near;

/** How deep a world point is inside a body's skin, metres (negative: outside), and the segment of the skin nearest it.
 * The distance is to the nearest skin triangle, exact within `near` (NEAR unless given; a point farther out reads -near).
 * Inside or outside: `inside` (skin-inside.js insideTest, the generalized winding number) when given, else the nearest triangle's
 * face, which is wrong where two parts of the body overlap (an arm against the chest; B-37 phase 1). The body's bones must
 * be posed (matrixWorld current). `except` leaves some segments out of the read (a figure's own arm, read against itself);
 * give `inside` the same exception. */
export function skinDepth(skin, p, except = null, near = NEAR, inside = null) {
  const isIn = inside ? inside(p) : null, best = nearestSkin(skin, p, near, except) ?? (isIn ? nearestSkin(skin, p, FAR, except) : null);
  if (!best) return isIn ? {depth: FAR, segment: null} : {depth: -near, segment: null};   // inside, with no skin within FAR: at least that deep
  return {depth: (isIn ?? best.inside) ? best.gap : -best.gap, segment: best.segment};
}
