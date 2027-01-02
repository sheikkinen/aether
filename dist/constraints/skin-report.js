// The report on the real skin (B-35): for each pair of figures, how deep each body part goes into the other's skin, read
// from the skin's own triangles (skin-distance.js), and how near their trunks are. The one rule: no part deeper than
// LIMIT (0.5 cm) in any skin, the partner's or its own (a limb's far parts in the rest of its body). These lines only say what is;
// nothing here moves a figure.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, segmentName, skinSegment, TRUNK} from './overlap.js';
import {LIMIT, skinDepth, skinOf} from './skin-distance.js';
import {bindPlace, insideBody, insideTest, mainPiece, raysInside} from './skin-inside.js';
import {fingerFaults} from './finger-report.js';
import {onlyClearance} from './hand-rest.js';

export const CLEAR = LIMIT;             // the one rule's limit (skin-distance.js)

/** Whether a judged scene has any part past the one limit (`past`: skinLines' worst cm over it; null when not judged):
 * any depth over it counts, however small (978-R1-06: --strict and the page fail on this, not on a rounded figure). */
export const overLimit = past => past !== null && past !== undefined && past > 0;
const READ = 0.05;                     // metres: read exactly this far out (trunk gaps beyond read as "over 5 cm")
const LIMBS = [   // 978-R1-05: each limb's far parts read against the rest of its own body, the limb itself left out
  {reach: ['forearmL', 'handL'], limb: ['upperArmL', 'forearmL', 'handL']}, {reach: ['forearmR', 'handR'], limb: ['upperArmR', 'forearmR', 'handR']},
  {reach: ['shinL', 'footL'], limb: ['thighL', 'shinL', 'footL']}, {reach: ['shinR', 'footR'], limb: ['thighR', 'shinR', 'footR']},
].map(({reach, limb}) => ({reach: new Set(reach), limb: new Set(limb)}));
const ARMS = ['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR'];
const CREASES = [   // 978-R4-01: the upper arms in the trunk, head and legs; each thigh in the trunk and the other leg (978-R5-03:
  // the pelvis too); the head's skin (a ponytail, the chin) in the trunk, arms and legs (978-R5-05). Read only where the skin as the
  // model was made is clear (bindClear): the armpit's and the groin's own folds stay as made, a fold posed deeper is a fault
  {reach: ['upperArmL'], limb: ARMS}, {reach: ['upperArmR'], limb: ARMS},
  {reach: ['thighL'], limb: [...ARMS, 'thighL', 'shinL', 'footL']}, {reach: ['thighR'], limb: [...ARMS, 'thighR', 'shinR', 'footR']},
  {reach: ['head'], limb: ['head']},
  // 978-R7-03: each elbow's two sides in each other: the forearm in the rest of the body with its own upper arm, and the upper
  // arm in the rest with its own forearm (the arm creases above leave both arms out, the limbs their own arm)
  {reach: ['forearmL'], limb: ['forearmL', 'handL'], name: 'elbow'}, {reach: ['forearmR'], limb: ['forearmR', 'handR'], name: 'elbow'},
  {reach: ['upperArmL'], limb: ['upperArmL'], name: 'elbow'}, {reach: ['upperArmR'], limb: ['upperArmR'], name: 'elbow'},
].map(({reach, limb, name = 'fold'}) => ({reach: new Set(reach), limb: new Set(limb), crease: true, name}));
const ELBOW_SIDES = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);   // an elbow crease names only the arm (the trunk is the fold's)
const JOIN = 0.001;                    // metres: a point this near the rest of the body as made is the join itself, not a fold
const BIND_TESTS = new WeakMap();   // rig → the skin as made and, per crease, its inside test there (the same for every pose)

/** Whether a judged point, put where the model was made, lies outside that skin less `limb` (978-R4-01): only such a
 * point is a fault when posed inside. Outside as Codex's tool reads it: the winding under one half and not all three
 * rays inside (the nearest face alone misreads it by the opening the limb leaves). A point at the join itself (within
 * JOIN) is the join, not a fold; one clear but near as made is judged (978-R5-03: a plain kiss's arm 4.97 mm from the
 * chest as made went 5.25 mm in). A point is placed by its vertices' bind places. */
function bindClear(rig, crease) {
  const tests = BIND_TESTS.get(rig) ?? BIND_TESTS.set(rig, {skin: skinOf(rig, true), inside: new Map()}).get(rig);
  if (!tests.inside.has(crease)) tests.inside.set(crease, {winding: insideTest(rig, crease.limb, true), rays: raysInside(rig, crease.limb, true)});
  const {winding, rays} = tests.inside.get(crease), at = new T.Vector3(), part = new T.Vector3();
  return point => {
    at.set(0, 0, 0);
    for (const [mesh, i, share] of point.source) at.addScaledVector(bindPlace(mesh, i, part), share);
    return !winding(at) && Math.abs(skinDepth(tests.skin, at, crease.limb, READ).depth) > JOIN && !rays(at);
  };
}

const SPOTS = 6;                       // points past the limit kept per part, for the clearing pass
const SHOWN = 3;                       // the deepest faults named per pair

/** Each segment's deepest point of `points` in `skin` (`inside`: the exact inside test of that skin): segment → {depth, into,
 * spots past the limit, close: points within `near` outside it or inside within the limit (978-R5-01: held out by a solve that starts clear)}.
 * A point outside is read for its distance only when `outside` says its part needs it (the trunks' gap): the rest can be
 * no fault, and the distance search is most of the judge's time. `counted` says whether a point inside may be a fault. */
export function deepestBySegment(points, skin, inside, except = null, outside = () => false, crossing = true, counted = () => true, near = 0) {
  const parts = new Set(points.map(p => p.segment)), out = new Map(), read = p => {   // a point split from a seam triangle may carry the
    if (!parts.has(p.segment)) return false;                                         // neighbour's part: only the parts asked for are read
    const isIn = inside(p.at) && counted(p);
    if (!isIn && !near && !outside(p.segment)) return false;
    const {depth, segment} = skinDepth(skin, p.at, except, isIn || outside(p.segment) ? READ : near + LIMIT / 5, () => isIn);   // a point read only for touching, only that far
    const was = out.get(p.segment);
    if (segment && (!was || depth > was.depth)) out.set(p.segment, {depth, into: segment, at: p.at, spots: was?.spots ?? [], close: was?.close ?? []});
    if (segment && depth > CLEAR) out.get(p.segment).spots.push({depth, into: segment, at: p.at, source: p.source, except});
    else if (segment && near && depth > -near) out.get(p.segment).close.push({depth, into: segment, at: p.at, source: p.source, except});   // touching, within the limit
    return isIn;
  };
  const inPoints = new Set(points.filter(read));
  const clear = new Map(), clearance = p => {   // metres outside this skin, up to READ (one read a point)
    if (!clear.has(p)) clear.set(p, inside(p.at) ? 0 : -skinDepth(skin, p.at, except, READ, () => false).depth);
    return clear.get(p);
  };
  if (crossing) for (const p of crossings(points, clearance)) if (read(p)) inPoints.add(p);
  for (const p of between(inPoints)) read(p);
  for (const found of out.values()) { found.spots = spread(found.spots); found.close = spread(found.close ?? []); }
  return out;
}

/** Where a judged point is now, as its body is posed: its vertices' skinned places mixed by their shares (`source`:
 * [[mesh, vertex, share]]), so the clearing pass can follow a clipped point while the pose moves. */
export function livePoint(source, out = new T.Vector3()) {
  out.set(0, 0, 0);
  for (const [mesh, i, share] of source) out.addScaledVector(mesh.getVertexPosition(i, VERTEX).applyMatrix4(mesh.matrixWorld), share);
  return out;
}
const VERTEX = new T.Vector3();

/** Up to SPOTS of a part's points past the limit, spread over the patch (the deepest first, then each the farthest
 * from those taken): round 2 feeds them all back, so a whole clipped patch is pushed out, not only its deepest point. */
function spread(spots) {
  if (spots.length <= SPOTS) return spots;
  const taken = [spots.reduce((best, spot) => (spot.depth > best.depth ? spot : best))];
  while (taken.length < SPOTS) taken.push(spots.reduce((best, spot) => {
    const far = Math.min(...taken.map(each => each.at.distanceTo(spot.at)));
    return far > best.far ? {spot, far} : best;
  }, {spot: null, far: -1}).spot);
  return taken;
}

const EDGE = Math.sqrt(3) * LIMIT;   // a triangle no longer than this on any side, its corners outside, holds no point past the limit
const SPLITS = 6;                    // halvings at most (a 3 cm triangle to half a millimetre)

/** The longest side of a triangle of points. */
const longestSide = tri => Math.max(tri[0].at.distanceTo(tri[1].at), tri[1].at.distanceTo(tri[2].at), tri[2].at.distanceTo(tri[0].at));

/** The point halfway along a side, carrying both ends' vertices at half share. */
const halfway = (a, b) => ({segment: a.segment, at: a.at.clone().lerp(b.at, 0.5), triangles: [],
  source: [...a.source.map(([mesh, i, share]) => [mesh, i, share / 2]), ...b.source.map(([mesh, i, share]) => [mesh, i, share / 2])]});

/** Points to test inside long triangles (978-R1-05, round 3: a skin can cross a triangle between its corners, even
 * with every corner outside). Every point of a triangle lies within its longest side / sqrt(3) of a corner, and no
 * point is deeper than its distance to a corner less that corner's `clearance` outside the skin; so a triangle whose
 * corners all stand at least longest / sqrt(3) - LIMIT outside needs no more (a side at most EDGE with its corners
 * outside is the least case), and any other is halved until that holds. The new points carry their small triangles,
 * for between. */
function crossings(points, clearance) {
  const done = new Set(), out = [];
  const safe = tri => tri.every(corner => clearance(corner) >= longestSide(tri) / Math.sqrt(3) - LIMIT);
  const split = (tri, depth) => {
    if (depth >= SPLITS || longestSide(tri) <= EDGE || safe(tri)) { for (const corner of tri) if (corner.halved) corner.triangles.push(tri); return; }
    const [a, b, c] = tri, ab = halfway(a, b), bc = halfway(b, c), ca = halfway(c, a);
    for (const point of [ab, bc, ca]) { point.halved = true; out.push(point); }
    for (const piece of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) split(piece, depth + 1);
  };
  for (const p of points) for (const tri of p.triangles) {
    if (done.has(tri)) continue;
    done.add(tri);
    if (longestSide(tri) > EDGE && !safe(tri)) split(tri, 0);
  }
  return out;
}

/** Points inside a triangle that has a corner already read inside (978-R1-05: the deepest point of a crossing can lie
 * between vertices): each such triangle's centre and edge midpoints, each place once. */
function between(inPoints) {
  const seen = new Set(), out = [];
  for (const p of inPoints) for (const tri of p.triangles) {
    for (const mix of [[[0, 1 / 3], [1, 1 / 3], [2, 1 / 3]], [[0, 0.5], [1, 0.5]], [[1, 0.5], [2, 0.5]], [[2, 0.5], [0, 0.5]]]) {
      const at = mix.reduce((sum, [k, share]) => sum.addScaledVector(tri[k].at, share), new T.Vector3());
      const key = `${at.x.toFixed(4)},${at.y.toFixed(4)},${at.z.toFixed(4)}`;
      if (!seen.has(key)) seen.add(key), out.push({segment: p.segment, at, source: mix.flatMap(([k, share]) => tri[k].source.map(([mesh, i, own]) => [mesh, i, own * share]))});
    }
  }
  return out;
}

/** Every vertex of a figure's body as posed, each place once, with its segment and the triangles it is a corner of
 * (B-37: all of them, not a sample; the triangles let the judge read between vertices, 978-R1-05). */
function pointsOf(rig) {
  rig.actor.updateMatrixWorld(true);
  const seen = new Map(), out = [];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    const {position} = mesh.geometry.attributes, index = mesh.geometry.index, mine = new Map();
    for (let i = 0; i < position.count; i++) {
      const own = segment ?? skinSegment(mesh, i);
      if (!own) continue;
      const at = (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, new T.Vector3()) : new T.Vector3().fromBufferAttribute(position, i)).applyMatrix4(mesh.matrixWorld);
      const key = `${at.x.toFixed(4)},${at.y.toFixed(4)},${at.z.toFixed(4)}`;
      if (!seen.has(key)) { const point = {segment: own, at, triangles: [], source: [[mesh, i, 1]]}; out.push(point); seen.set(key, point); }
      mine.set(i, seen.get(key));
    }
    const count = index ? index.count : position.count;
    for (let k = 0; k + 2 < count; k += 3) {
      const corners = [0, 1, 2].map(o => mine.get(index ? index.getX(k + o) : k + o));
      if (corners.every(Boolean) && new Set(corners).size === 3) for (const corner of corners) corner.triangles.push(corners);
    }
  }
  return out;
}

const SAMPLES = 48;      // skin points followed per fold (creaseSamples)
const SQUARE = 0.5;      // a point behind its nearest patch face counts as in only within 60 degrees of square to it
const DEEPEST = 16;     // of them, the deepest at the time
const NEAR_FOLD = 0.02; // metres: a fold's points this far outside the other skin, or inside it, are followed
const PATCH = 0.06;     // metres: the other skin's triangles this near a fold's points are read with it

/** Whether a fold's point posed inside is a fault (978-R4-01): clear where the model was made (bindClear), and inside by
 * its nearest face too, not only by the winding: by the join, where leaving the limb out opens the skin, the winding
 * reads inside points the open hole surrounds; so three rays must agree as well, as Codex's tool asks. A point deeper
 * than the nearest-face read reaches has no face to ask; the winding and the rays decide it (978-R5-03: a shoulder
 * carry's arm 60.6 mm in was cut off at 50 mm). */
function foldPoint(rig, skin, crease) {
  const clear = bindClear(rig, crease), inside = insideOf(rig, crease);
  return point => {
    if (!clear(point)) return false;
    const near = skinDepth(skin, point.at, crease.limb, READ);
    return (near.depth > 0 || near.segment === null) && inside(point);
  };
}

/** Whether a point is a loose piece's (a hair strand, not joined to the body's main skin). */
const loose = point => point.source.every(([mesh, i]) => !mainPiece(mesh).has(i));

/** The exact inside test a crease's point is judged by: three rays in the body less the crease's limb, or for a loose piece's
 * point, the winding and three rays in the whole main body (978-R7-02: the cut at the neck let a strand's rays out through
 * it, and the strand's own skin turns a ray's count in the whole skin). Each test is built when first needed. */
function insideOf(rig, crease) {
  let rays = null, body = null;
  return point => (loose(point) ? (body ??= insideBody(rig))(point.at) : (rays ??= raysInside(rig, crease.limb))(point.at));
}

/** Each fold of a figure (CREASES) as points for the contact solve to hold out (978-R4-01): its part's skin points that
 * are clear where the model was made and lie inside the rest of the body or within NEAR_FOLD of it (each side read by
 * the nearest face agreeing with the exact test), spread over the fold, up to SAMPLES, with the judge's own points of
 * that part past the limit (`faults`, skinLines; 978-R5-03: a split point 7 mm in that no vertex showed):
 * [{key, figure, part, except, sources, inside}]. Followed together, the whole fold moves out at once. */
export function creaseSamples(rig, figure, faults = []) {
  if (!skinned(rig)) return [];
  const skin = skinOf(rig), points = pointsOf(rig), out = [];
  for (const crease of CREASES.filter(each => each.name === 'fold')) {   // an elbow is held by its room instead (elbow-room.js)
    const clear = bindClear(rig, crease), part = [...crease.reach][0], inside = insideTest(rig, crease.limb);
    const near = [], exact = insideOf(rig, crease);   // the solve reads a side by the nearest face: a point where that disagrees with the exact inside test (by an open seam) would mislead it
    for (const p of points) if (crease.reach.has(p.segment) && clear(p)) {
      const reading = skinDepth(skin, p.at, crease.limb, NEAR_FOLD), isIn = inside(p.at);
      if (reading.segment === null && isIn && exact(p)) near.push({p, isIn, depth: skinDepth(skin, p.at, crease.limb, READ, () => true).depth});   // deeper than the read reaches (978-R5-03)
      else if (reading.depth > -NEAR_FOLD && (reading.depth > 0) === isIn) near.push({p, isIn: isIn && exact(p), depth: reading.depth});   // in as the judge reads it: winding and rays (by a join the winding alone calls the open side in)
    }
    const judged = faults.filter(fault => fault.own && fault.figures[0] === figure && crease.reach.has(fault.part) && (fault.crease ?? 'fold') === crease.name).flatMap(fault => fault.spots ?? []);
    near.push(...judged.map(spot => ({p: {at: spot.at, source: spot.source}, isIn: true, depth: spot.depth})));
    if (!near.length) continue;
    near.sort((x, y) => y.depth - x.depth);   // the deepest first, then spread over the rest of the fold
    const deepest = near.slice(0, DEEPEST).map(each => each.p), taken = [...deepest, ...farthestSpread(near.slice(DEEPEST).map(each => each.p), SAMPLES - deepest.length)];
    const was = new Map(near.map(each => [each.p, each.isIn]));
    out.push({key: `${crease.name} ${figure} ${part}`, figure, part, crease: crease.name, sources: taken.map(p => p.source), inside: taken.map(p => was.get(p)), patch: patchNear(points, crease.limb, taken, Math.max(PATCH, near[0].depth + PATCH / 3))});   // a deep fold reads the far skin too
  }
  return out;
}

const ARM_SAMPLES = 96;  // an arm's fold for laying a hand (armFold): its upper arm's points followed
const ARM_PATCH = 0.15;  // metres, as made: the body's triangles this near them read with them
const ARM_FOLDS = new WeakMap();   // rig → upper arm → its fold

/** An upper arm's whole fold against the rest of its body, for laying a hand (978-R4-01): its points clear as the model
 * was made, spread, and the body's triangles near them as made; read by foldExcess in any pose. Made once per rig. */
export function armFold(rig, part) {
  const folds = ARM_FOLDS.get(rig) ?? ARM_FOLDS.set(rig, new Map()).get(rig);
  if (folds.has(part)) return folds.get(part);
  if (!skinned(rig)) return folds.set(part, {sources: [], patch: []}).get(part);   // rigid pieces: no fold
  const crease = CREASES.find(each => each.reach.has(part) && each.name === 'fold'), clear = bindClear(rig, crease), points = pointsOf(rig);
  const made = p => p.source.reduce((sum, [mesh, i, share]) => sum.addScaledVector(bindPlace(mesh, i), share), new T.Vector3());
  const taken = farthestSpread(points.filter(p => p.segment === part && clear(p)), ARM_SAMPLES).map(p => ({...p, made: made(p)}));
  const near = p => taken.some(each => each.made.distanceTo(made(p)) < ARM_PATCH), patch = [], seen = new Set();
  for (const p of points) if (!crease.limb.has(p.segment) && near(p)) for (const tri of p.triangles) {
    if (seen.has(tri) || tri.some(corner => corner.source.length !== 1)) continue;
    seen.add(tri);
    patch.push([tri[0].source[0][0], ...tri.map(corner => corner.source[0][1])]);
  }
  const fold = {sources: taken.map(p => p.source), patch};
  folds.set(part, fold);
  return fold;
}

/** Whether a figure has a body skin that folds (a skinned model); a mannequin of rigid pieces, even one wearing skinned hand
 * props (B-26), has no creases to judge. */
const skinned = rig => {
  let found = false;
  rig.actor.traverse(node => { found ||= Boolean(node.isSkinnedMesh && !node.userData.handProp); });
  return found;
};

/** The skin's triangles, of parts not in `limb`, with a corner within `reach` of one of `taken`: [[mesh, i, j, k]]. */
function patchNear(points, limb, taken, reach = PATCH) {
  const out = [], seen = new Set(), near = p => taken.some(each => each.at.distanceTo(p.at) < reach);
  for (const p of points) if (!limb.has(p.segment) && near(p)) for (const tri of p.triangles) {
    if (seen.has(tri) || tri.some(corner => corner.source.length !== 1)) continue;
    seen.add(tri);
    out.push([tri[0].source[0][0], ...tri.map(corner => corner.source[0][1])]);
  }
  return out;
}

/** How far a fold's points go past the room `room` inside the limit (mm), all at once (978-R4-01): the root of the
 * summed squares of each point's excess over its depth into its patch, read exactly as posed now (each side by the
 * nearest face, square behind it to be in, or behind it at all for a point sampled inside), 0 when every point keeps it. */
export function foldExcess(fold, room) {
  const corners = new Map(), place = (mesh, i) => corners.get(i) ?? corners.set(i, mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld)).get(i);
  const triangle = new T.Triangle(), closest = new T.Vector3(), normal = new T.Vector3(), at = new T.Vector3();
  let sum = 0;
  fold.sources.forEach((source, n) => {
    livePoint(source, at);
    const square = fold.inside?.[n] ? 0 : SQUARE;   // a point the exact test found inside when sampled: any face it is behind holds it in (978-R5-03: a kiss's 7 mm fold read clear)
    let best = Infinity, inside = false;
    for (const [mesh, i, j, k] of fold.patch) {
      triangle.set(place(mesh, i), place(mesh, j), place(mesh, k));
      const gap = triangle.closestPointToPoint(at, closest).distanceTo(at);
      if (gap < best) { best = gap; const facing = closest.sub(at).dot(triangle.getNormal(normal)); inside = facing > square * gap; }   // 978-R5-01: else only a point square
    }   // behind its nearest face is in; one off a patch's edge (its nearest point on that edge, at a slant) is outside the patch, not inside the body
    const excess = (inside ? best : -best) * 1000 - room;
    if (excess > 0) sum += excess * excess;
  });
  return Math.sqrt(sum);
}

/** Up to `most` of `points`, each the farthest from those taken (the first is the first given). */
function farthestSpread(points, most) {
  if (points.length <= most) return points;
  const taken = [points[0]], far = points.map(p => p.at.distanceTo(points[0].at));
  while (taken.length < most) {
    let pick = 0;
    for (let n = 1; n < points.length; n++) if (far[n] > far[pick]) pick = n;
    taken.push(points[pick]);
    for (let n = 0; n < points.length; n++) far[n] = Math.min(far[n], points[n].at.distanceTo(points[pick].at));
  }
  return taken;
}

const TRUNK_SPREAD = 240;   // trunk points read for the trunks' gap

/** How deep one figure's trunk goes into another's trunk skin (metres, negative: the gap, at least -READ): its spread
 * trunk points against the other's trunk skin alone, whatever part lies nearer (978-R6-05: the nearest part was a hand,
 * and a pelvis-to-belly 30 mm stood for a 9 mm chest gap). */
function trunkDepth(points, skins, from, into) {
  const box = new T.Box3().setFromPoints(points[into].map(p => p.at)).expandByScalar(READ);
  const trunk = points[from].filter(q => TRUNK.has(q.segment) && box.containsPoint(q.at)), read = new Set();
  let deepest = -READ, nearest = null;
  const take = p => {
    if (read.has(p)) return;
    read.add(p);
    const found = onlyClearance(skins[into], p.at, TRUNK);
    if (found && found.depth > deepest) { deepest = found.depth; nearest = p; }
  };
  for (const p of farthestSpread(trunk, TRUNK_SPREAD)) take(p);
  for (let round = 0; nearest && round < 3; round++) {   // 978-R6-05: then every point round the nearest (the spread missed a 2.8 mm gap by 3 mm)
    const from = nearest, reach = Math.max(TRUNK_NEAR, -deepest + TRUNK_NEAR);
    for (const p of trunk) if (p.at.distanceTo(from.at) < reach) take(p);
    if (nearest === from) break;
  }
  return deepest;
}
const TRUNK_NEAR = 0.04;   // metres round the nearest spread point read whole

const cm = metres => (metres * 100).toFixed(1);

/** One fault as words: "Conan's right forearm 5.6 cm into Nefertiti's waist". */
const faultWords = fault => (fault.finger ? `${fault.from}'s ${segmentName(fault.part)}: a finger ${cm(fault.depth)} cm into another`
  : `${fault.from}'s ${segmentName(fault.part)} ${cm(fault.depth)} cm into ${fault.own ? 'its own' : fault.into + "'s"} ${segmentName(fault.segment)}`);

/** How deep some parts of a skinned figure go into the rest of its body now, metres, the deepest as the judge reads each
 * part's crease (`name`: 'fold', the upper arm in its trunk or the thigh in its hips, or 'elbow', the forearm in its own upper
 * arm and the upper arm in its own forearm); null without skin (978-R6-01: the lay's fast fold read called an arm 12 mm in clear). */
export function partCrease(rig, parts, name = 'fold') {
  if (!skinned(rig)) return null;
  const skin = skinOf(rig), points = pointsOf(rig);
  return Math.max(0, ...[parts].flat().flatMap(part => {
    const entry = CREASES.find(each => each.reach.has(part) && each.name === name);
    return [...deepestBySegment(points.filter(p => entry.reach.has(p.segment)), skin, insideTest(rig, entry.limb), entry.limb, () => false, true, foldPoint(rig, skin, entry))].map(([, {depth}]) => depth);
  }));
}

/** How deep one upper arm ('L' or 'R') goes into its own trunk now, metres (partCrease). */
export const armCrease = (rig, side) => partCrease(rig, 'upperArm' + side);

/** How deep one elbow ('L' or 'R') folds now, metres: its forearm into its own upper arm or the upper arm into its forearm,
 * the deeper (978-R7-03, R8-04: the reverse fold of a carrier's elbow; partCrease). */
export const elbowCrease = (rig, side) => partCrease(rig, ['forearm' + side, 'upperArm' + side], 'elbow');

/** The skin lines of a solved scene, one per pair of figures and one per figure with its own arms in its trunk, how
 * far the worst part goes past what it may (cm; 0 when every part keeps the rule), and each part's deepest fault with
 * its point and the two figures' indexes (`faults`, for the clearing pass): {lines, past, faults, touching}. With `near`
 * (metres), each part's points between bodies within it of the other skin, inside the limit, too (`touching`: [{part,
 * segment, spots, figures}]), for a solve to hold out. */
export function skinLines(state, rigs, list, {crossing = true, near = 0} = {}) {
  const count = state.figures.length, names = state.figures.map(figure => figure.name);
  const skins = rigs.slice(0, count).map(rig => skinOf(rig)), points = rigs.slice(0, count).map(pointsOf), lines = [];
  const insides = rigs.slice(0, count).map(rig => insideTest(rig));
  let past = 0;
  const found = [], touching = [], worse = faults => { for (const fault of faults) past = Math.max(past, (fault.depth - fault.allowed) * 100), found.push(fault); };
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const faults = [];
    let trunks = -READ;
    for (const [from, into] of [[i, j], [j, i]]) {
      const box = new T.Box3().setFromPoints(points[into].map(p => p.at)).expandByScalar(READ);   // only these can be in it or near
      for (const [part, {depth, into: segment, at, spots, close}] of deepestBySegment(points[from].filter(p => box.containsPoint(p.at)), skins[into], insides[into], null, part => TRUNK.has(part), crossing, undefined, near)) {
        if (depth > CLEAR) faults.push({from: names[from], part, into: names[into], segment, depth, allowed: CLEAR, at, spots, figures: [from, into]});
        if (close.length) touching.push({part, segment, spots: close, figures: [from, into]});
      }
    }
    trunks = Math.max(trunks, trunkDepth(points, skins, i, j), trunkDepth(points, skins, j, i));
    worse(faults);
    faults.sort((x, y) => (y.depth - y.allowed) - (x.depth - x.allowed));
    const gap = trunks > 0 ? `trunks ${cm(trunks)} cm into each other` : trunks <= -READ ? 'trunks over 5 cm apart' : `trunks ${cm(-trunks)} cm apart`;
    lines.push(`skin: ${names[i]} and ${names[j]}: ${faults.length ? faults.slice(0, SHOWN).map(faultWords).join('; ') + (faults.length > SHOWN ? ` (+${faults.length - SHOWN} more)` : '') : 'clear'}; ${gap}`);
  }
  for (let k = 0; k < count; k++) {
    const faults = [...LIMBS, ...(skinned(rigs[k]) ? CREASES : [])].flatMap(entry => [...deepestBySegment(points[k].filter(p => entry.reach.has(p.segment)), skins[k], insideTest(rigs[k], entry.limb), entry.limb, () => false, crossing, entry.crease ? foldPoint(rigs[k], skins[k], entry) : undefined)]
      .filter(([, {depth, into}]) => depth > CLEAR && (entry.name !== 'elbow' || ELBOW_SIDES.has(into))).map(([part, {depth, into: segment, at, spots}]) => ({from: names[k], part, own: true, segment, depth, allowed: CLEAR, at, spots, figures: [k, k], crease: entry.name})));
    if (skinned(rigs[k])) faults.push(...fingerFaults(rigs[k], k, names[k], CLEAR).map(fault => ({...fault, finger: true})));   // 978-R5-05
    worse(faults);
    if (faults.length) lines.push(`skin: ${faults.sort((x, y) => y.depth - x.depth).map(faultWords).join('; ')}`);
  }
  return {lines, past, faults: found, touching};
}
