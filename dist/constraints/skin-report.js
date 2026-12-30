// The report on the real skin (B-35): for each pair of figures, how deep each body part goes into the other's skin, read
// from the skin's own triangles (skin-distance.js), and how near their trunks are. The one rule: no part deeper than
// LIMIT (0.5 cm) in any skin, the partner's or its own (a limb's far parts in the rest of its body). These lines only say what is;
// nothing here moves a figure.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, segmentName, skinSegment, TRUNK} from './overlap.js';
import {LIMIT, skinDepth, skinOf} from './skin-distance.js';
import {insideTest} from './skin-inside.js';

export const CLEAR = LIMIT;             // the one rule's limit (skin-distance.js)

/** Whether a judged scene has any part past the one limit (`past`: skinLines' worst cm over it; null when not judged):
 * any depth over it counts, however small (978-R1-06: --strict and the page fail on this, not on a rounded figure). */
export const overLimit = past => past !== null && past !== undefined && past > 0;
const READ = 0.05;                     // metres: read exactly this far out (trunk gaps beyond read as "over 5 cm")
const LIMBS = [   // 978-R1-05: each limb's far parts read against the rest of its own body, the limb itself left out
  {reach: ['forearmL', 'handL'], limb: ['upperArmL', 'forearmL', 'handL']}, {reach: ['forearmR', 'handR'], limb: ['upperArmR', 'forearmR', 'handR']},
  {reach: ['shinL', 'footL'], limb: ['thighL', 'shinL', 'footL']}, {reach: ['shinR', 'footR'], limb: ['thighR', 'shinR', 'footR']},
].map(({reach, limb}) => ({reach: new Set(reach), limb: new Set(limb)}));
const SPOTS = 6;                       // points past the limit kept per part, for the clearing pass
const SHOWN = 3;                       // the deepest faults named per pair

/** Each segment's deepest point of `points` in `skin` (`inside`: the exact inside test of that skin): segment → {depth, into}.
 * A point outside is read for its distance only when `outside` says its part needs it (the trunks' gap): the rest can be
 * no fault, and the distance search is most of the judge's time. */
export function deepestBySegment(points, skin, inside, except = null, outside = () => false, crossing = true) {
  const out = new Map(), read = p => {
    const isIn = inside(p.at);
    if (!isIn && !outside(p.segment)) return false;
    const {depth, segment} = skinDepth(skin, p.at, except, READ, () => isIn);
    const was = out.get(p.segment);
    if (segment && (!was || depth > was.depth)) out.set(p.segment, {depth, into: segment, at: p.at, spots: was?.spots ?? []});
    if (segment && depth > CLEAR) out.get(p.segment).spots.push({depth, into: segment, at: p.at, source: p.source, except});
    return isIn;
  };
  const inPoints = new Set(points.filter(read));
  const clear = new Map(), clearance = p => {   // metres outside this skin, up to READ (one read a point)
    if (!clear.has(p)) clear.set(p, inside(p.at) ? 0 : -skinDepth(skin, p.at, except, READ, () => false).depth);
    return clear.get(p);
  };
  if (crossing) for (const p of crossings(points, clearance)) if (read(p)) inPoints.add(p);
  for (const p of between(inPoints)) read(p);
  for (const found of out.values()) found.spots = spread(found.spots);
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

const cm = metres => (metres * 100).toFixed(1);

/** One fault as words: "Conan's right forearm 5.6 cm into Nefertiti's waist". */
const faultWords = fault => `${fault.from}'s ${segmentName(fault.part)} ${cm(fault.depth)} cm into ${fault.own ? 'its own' : fault.into + "'s"} ${segmentName(fault.segment)}`;

/** The skin lines of a solved scene, one per pair of figures and one per figure with its own arms in its trunk, how
 * far the worst part goes past what it may (cm; 0 when every part keeps the rule), and each part's deepest fault with
 * its point and the two figures' indexes (`faults`, for the clearing pass): {lines, past, faults}. */
export function skinLines(state, rigs, list, {crossing = true} = {}) {
  const count = state.figures.length, names = state.figures.map(figure => figure.name);
  const skins = rigs.slice(0, count).map(skinOf), points = rigs.slice(0, count).map(pointsOf), lines = [];
  const insides = rigs.slice(0, count).map(rig => insideTest(rig));
  let past = 0;
  const found = [], worse = faults => { for (const fault of faults) past = Math.max(past, (fault.depth - fault.allowed) * 100), found.push(fault); };
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const faults = [];
    let trunks = -READ;
    for (const [from, into] of [[i, j], [j, i]]) {
      const near = new T.Box3().setFromPoints(points[into].map(p => p.at)).expandByScalar(READ);   // only these can be in it or near
      for (const [part, {depth, into: segment, at, spots}] of deepestBySegment(points[from].filter(p => near.containsPoint(p.at)), skins[into], insides[into], null, part => TRUNK.has(part), crossing)) {
        if (TRUNK.has(part) && TRUNK.has(segment)) trunks = Math.max(trunks, depth);
        if (depth > CLEAR) faults.push({from: names[from], part, into: names[into], segment, depth, allowed: CLEAR, at, spots, figures: [from, into]});
      }
    }
    worse(faults);
    faults.sort((x, y) => (y.depth - y.allowed) - (x.depth - x.allowed));
    const gap = trunks > 0 ? `trunks ${cm(trunks)} cm into each other` : trunks <= -READ ? 'trunks over 5 cm apart' : `trunks ${cm(-trunks)} cm apart`;
    lines.push(`skin: ${names[i]} and ${names[j]}: ${faults.length ? faults.slice(0, SHOWN).map(faultWords).join('; ') + (faults.length > SHOWN ? ` (+${faults.length - SHOWN} more)` : '') : 'clear'}; ${gap}`);
  }
  for (let k = 0; k < count; k++) {
    const faults = LIMBS.flatMap(({reach, limb}) => [...deepestBySegment(points[k].filter(p => reach.has(p.segment)), skins[k], insideTest(rigs[k], limb), limb, () => false, crossing)]
      .filter(([, {depth}]) => depth > CLEAR).map(([part, {depth, into: segment, at, spots}]) => ({from: names[k], part, own: true, segment, depth, allowed: CLEAR, at, spots, figures: [k, k]})));
    worse(faults);
    if (faults.length) lines.push(`skin: ${faults.sort((x, y) => y.depth - x.depth).map(faultWords).join('; ')}`);
  }
  return {lines, past, faults: found};
}
