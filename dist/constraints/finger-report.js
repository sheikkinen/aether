// Fingers in their own hand (978-R5-05: a grasp's index 6.5 mm into its own thumb): every finger's skin read against
// each other finger of the same hand, with the limit given (the one limit, for the judge) and the rule the folds keep. A point is a fault only where it
// lies inside the other finger as posed (the winding over one half and all three rays inside, as Codex's tool reads it)
// and outside it where the model was made, more than JOIN from it. A finger is a thin tube open at its root, so the
// test reads each finger's own triangles only, a few hundred, by brute force. These lines only say what is.
import * as T from '../vendor/three.module.js';

const JOIN = 0.001;   // metres: a point this near the other finger as made is where the two meet, not a crossing
const RAYS = [[1, 0.17, 0.32], [-0.24, 1, 0.18], [0.31, -0.28, 1]].map(([x, y, z]) => new T.Vector3(x, y, z).normalize());
const FROM_INDEX = ['index', 'middle', 'ring', 'little'];   // fingers.js orders the thumb, then the little finger to the index: named from the index

/** A finger's name by its place among `total` (the thumb first). */
const fingerName = (f, total) => (f === 0 ? 'thumb' : FROM_INDEX[total - 1 - f]);

/** The heaviest bone index of a skin vertex. */
function heaviest(mesh, i) {
  const {skinIndex, skinWeight} = mesh.geometry.attributes;
  let best = 0;
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
  return skinIndex.getComponent(i, best);
}

/** A hand's fingers (thumb first) from its chain and skin ({mesh, chain}, skinned.js handChains): each its vertices and
 * the triangles with two or more corners on it. Kept on the hand. */
function fingersOf(hand) {
  if (hand.fingers) return hand.fingers;
  const {mesh, chain} = hand, owner = new Map();
  [chain.thumb, ...chain.fingers].forEach((root, f) => chain.chains[root].forEach(bone => owner.set(bone, f)));
  const count = mesh.geometry.attributes.position.count, fingerOf = Int8Array.from({length: count}, (_, i) => owner.get(heaviest(mesh, i)) ?? -1);
  const fingers = Array.from({length: 1 + chain.fingers.length}, () => ({vertices: [], triangles: []}));
  for (let i = 0; i < count; i++) if (fingerOf[i] >= 0) fingers[fingerOf[i]].vertices.push(i);
  const index = mesh.geometry.index;
  for (let k = 0; index && k + 2 < index.count; k += 3) {
    const corners = [index.getX(k), index.getX(k + 1), index.getX(k + 2)], tally = new Map();
    corners.forEach(i => fingerOf[i] >= 0 && tally.set(fingerOf[i], (tally.get(fingerOf[i]) ?? 0) + 1));
    for (const [f, n] of tally) if (n >= 2) fingers[f].triangles.push(corners);
  }
  return hand.fingers = fingers;
}

const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), E1 = new T.Vector3(), E2 = new T.Vector3(), P = new T.Vector3(), Q = new T.Vector3(), S = new T.Vector3();

/** The solid angle a triangle fills seen from p, positive behind its outward face (Van Oosterom and Strackee 1983). */
function solidAngle(a, b, c, p) {
  A.subVectors(a, p); B.subVectors(b, p); C.subVectors(c, p);
  const la = A.length(), lb = B.length(), lc = C.length();
  const top = A.dot(E1.crossVectors(B, C)), bottom = la * lb * lc + A.dot(B) * lc + A.dot(C) * lb + B.dot(C) * la;
  return 2 * Math.atan2(top, bottom);
}

/** Whether a ray from p along `way` meets a triangle (Moller and Trumbore 1997). */
function rayMeets(a, b, c, p, way) {
  E1.subVectors(b, a); E2.subVectors(c, a); P.crossVectors(way, E2);
  const det = E1.dot(P);
  if (Math.abs(det) < 1e-12) return false;
  S.subVectors(p, a);
  const u = S.dot(P) / det;
  if (u < 0 || u > 1) return false;
  Q.crossVectors(S, E1);
  const v = way.dot(Q) / det;
  return v >= 0 && u + v <= 1 && E2.dot(Q) / det > 1e-9;
}

const TRI = new T.Triangle(), NEAREST = new T.Vector3();

/** How a point stands to a finger's triangles (corners given by `at`): {inside, gap} (gap: metres to the nearest). */
function standing(triangles, at, p) {
  let angle = 0, gap = Infinity;
  const hits = RAYS.map(() => 0);
  for (const [i, j, k] of triangles) {
    const a = at(i), b = at(j), c = at(k);
    angle += solidAngle(a, b, c, p);
    RAYS.forEach((way, r) => { if (rayMeets(a, b, c, p, way)) hits[r]++; });
    gap = Math.min(gap, TRI.set(a, b, c).closestPointToPoint(p, NEAREST).distanceTo(p));
  }
  return {inside: angle / (4 * Math.PI) > 0.5 && hits.every(n => n % 2 === 1), gap};
}

/** A hand's deepest point of one finger inside another as posed now and outside it as made, past `limit` (metres), with
 * the two fingers named; `only`: a finger index (0 the thumb) whose crossings alone are read, either way. Null when none. */
export function deepestCrossing(hand, limit, only = null) {
  const {mesh} = hand, fingers = fingersOf(hand), posed = new Map(), made = new Map();
  const at = i => posed.get(i) ?? posed.set(i, mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld)).get(i);
  const bindAt = i => made.get(i) ?? made.set(i, new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).get(i);
  let worst = null;
  fingers.forEach((finger, f) => fingers.forEach((other, g) => {
    if (f === g || !other.triangles.length || (only !== null && f !== only && g !== only)) return;
    const box = new T.Box3().setFromPoints(other.vertices.map(at)).expandByScalar(limit);
    for (const i of finger.vertices) {
      if (!box.containsPoint(at(i))) continue;
      const now = standing(other.triangles, at, at(i));
      if (!now.inside || now.gap <= limit || (worst && now.gap <= worst.depth)) continue;
      const then = standing(other.triangles, bindAt, bindAt(i));
      if (!then.inside && then.gap > JOIN) worst = {depth: now.gap, at: at(i).clone(), pair: [fingerName(f, fingers.length), fingerName(g, fingers.length)]};
    }
  }));
  return worst;
}

/** Each hand's deepest finger point past `limit` in another finger of the same hand, as the judge's own faults
 * ({from, part, own, segment, depth, allowed, at, pair, spots, figures}); figure `k` named `name`. */
export function fingerFaults(rig, k, name, limit) {
  rig.actor.updateMatrixWorld(true);
  return ['L', 'R'].flatMap(side => {
    const worst = rig.handChains?.[side]?.chain ? deepestCrossing(rig.handChains[side], limit) : null;
    return worst ? [{from: name, part: 'hand' + side, own: true, segment: 'hand' + side, depth: worst.depth, allowed: limit, at: worst.at, pair: worst.pair, spots: [], figures: [k, k]}] : [];
  });
}
