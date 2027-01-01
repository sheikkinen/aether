// Ball bodies (B-36): each figure's body as balls fitted inside its real skin, each bound like that skin (ball-binding.js), for the
// searches to keep bodies apart cheaply (body-overlap.js). A ball's radius is its centre's depth under the skin, so its
// surface touches the skin; balls overlap one another to fill each part. The hands and the head, where touch is asked
// (a hand on a back, lips on lips), are fitted finer: the resolution is the fit's, not a rule per part (B-37). With the
// balls go the pairs of parts that always touch; both are read over many poses (sampled-fit.js). The real skin stays the judge (skin-report.js).
import * as T from '../vendor/three.module.js';
import {ownClearance, pieceFrame, skinClearance, skinDepth, skinFor, skinOf} from './skin-distance.js';
import {insideTest} from './skin-inside.js';
import {partAxes} from './part-axes.js';
import {TRUNK, trunkByHeight} from './overlap.js';
import {jointParts, throughPoses, touchingParts} from './sampled-fit.js';
import {ballWeights, bindBall, placeBound, weightedSkin} from './ball-binding.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const COARSEST = 0.03;     // metres between candidate centres: a sixth of the part's reach, within FINEST and this
const SMALLEST = 0.003;    // metres: the thinnest ball kept (a finger's)
const WIDER = 1.5;         // candidates out to this many times a part's reach from its axis: a broad chest's sides, the lats
const COVERED = 0.95;      // the share of a segment's skin points the balls should reach
const DEEP = 0.16;         // metres: how deep the skin is read when fitting
const FINE = new Set(['handL', 'handR', 'head']);   // where touch is asked: fitted finer
const RESOLUTION = {   // finest candidate spacing, the part's reach over this is the spacing, a skin point this near a ball's surface is reached, skin points covered
  plain: {finest: 0.008, divisions: 6, reached: 0.008, surface: 400},
  fine: {finest: 0.006, divisions: 12, reached: 0.004, surface: 800},
};
const STORED = 14;         // the stored fit's form: a fit stored in another form is fitted again
const KEPT = 6;            // decimals a stored fit keeps (metres: a micrometre)

/** Candidate centres round one segment's axis, in the world: along it, and on a grid across it out to its reach, spaced
 * by the reach over the resolution's divisions. */
function candidatesOf(tube, {finest, divisions}) {
  const a = tube.a.clone().applyMatrix4(tube.node.matrixWorld), b = tube.b.clone().applyMatrix4(tube.node.matrixWorld);
  const axis = b.clone().sub(a), length = axis.length(), along = length > 1e-6 ? axis.clone().divideScalar(length) : V(0, 1, 0);
  const across = Math.abs(along.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0), u = across.cross(along).normalize(), w = along.clone().cross(u);
  const spacing = Math.min(COARSEST, Math.max(finest, tube.reach / divisions)), far = tube.reach * WIDER, out = [], rings = Math.ceil(far / spacing);
  // past both ends of the axis too: fingers, toes, the crown
  for (let t = -tube.reach; t <= length + tube.reach + 1e-6; t += spacing) for (let i = -rings; i <= rings; i++) for (let k = -rings; k <= rings; k++) {
    if ((i * i + k * k) * spacing * spacing > far * far) continue;
    out.push(a.clone().addScaledVector(along, t).addScaledVector(u, i * spacing).addScaledVector(w, k * spacing));
  }
  return out;
}

/** Pick balls for one segment, greedily: each time the candidate that brings the most of the segment's skin points not
 * yet reached to within `reached` of a ball's surface, until COVERED of them are reached or no candidate reaches more. */
function coverOf(found, skinPoints, {reached: near}) {
  const reaches = found.map(each => skinPoints.map((s, k) => Math.abs(each.p.distanceTo(s) - each.depth) <= near || each.p.distanceTo(s) < each.depth ? k : -1).filter(k => k >= 0));
  const reached = new Uint8Array(skinPoints.length), kept = [];
  let count = 0;
  while (count < skinPoints.length * COVERED) {
    let best = -1, gain = 0;
    reaches.forEach((list, c) => { const g = list.reduce((sum, k) => sum + (reached[k] ? 0 : 1), 0); if (g > gain) { gain = g; best = c; } });
    if (best < 0) break;
    for (const k of reaches[best]) if (!reached[k]) { reached[k] = 1; count++; }
    kept.push(found[best]);
    reaches[best] = [];
  }
  return kept;
}

/** Each segment's skin as up to its resolution's `surface` triangle centres in the world, spread evenly over its
 * triangles: segment → points. */
export function skinPointsOf(skin) {
  const out = new Map(), c = V(), frame = new T.Matrix4();
  for (const piece of skin.pieces) {
    pieceFrame(piece, frame);
    const list = out.get(piece.segment) ?? out.set(piece.segment, []).get(piece.segment);
    for (let k = 0; k < piece.corners.length; k += 9) {
      c.set((piece.corners[k] + piece.corners[k + 3] + piece.corners[k + 6]) / 3, (piece.corners[k + 1] + piece.corners[k + 4] + piece.corners[k + 7]) / 3,
        (piece.corners[k + 2] + piece.corners[k + 5] + piece.corners[k + 8]) / 3);
      list.push(c.clone().applyMatrix4(frame));
    }
  }
  for (const [segment, list] of out) { const step = Math.max(1, Math.floor(list.length / resolutionOf(segment).surface)); out.set(segment, list.filter((_, k) => k % step === 0)); }
  return out;
}

/** The fit's resolution for a segment. */
const resolutionOf = segment => RESOLUTION[FINE.has(segment) ? 'fine' : 'plain'];

/** A figure's balls fitted to its skin as posed now: [{segment, bound: [{node, centre (in the node's frame), weight}],
 * radius}]. Each candidate is bound like the skin round it; with `poses` ({figure, refresh}) its radius is the least
 * clearance it has in its own part over the sampled poses, read before the cover is chosen. `only` fits just those
 * segments (a test's few parts). */
export function fitBalls(rig, only = null, poses = null) {
  rig.actor.updateMatrixWorld(true);
  const skin = rig.skinRest ?? skinFor(rig), surface = skinPointsOf(skin), weighted = weightedSkin(rig), parts = [];   // fitted on the rest read (skin-distance.js readAsPosed)
  for (const tube of partAxes(rig).filter(axis => !only || only.has(axis.id))) {
    const found = candidatesOf(tube, resolutionOf(tube.id)).map(p => ({p, ...skinClearance(skin, p, DEEP, tube.id)})).filter(each => each.segment === tube.id && each.depth >= SMALLEST);   // sized in its own part's skin: an arm hanging at the chest does not shrink the chest's side
    for (const each of found) each.bound = bindBall(each.p, ballWeights(weighted, tube.id, each.p, each.depth) ?? [[each.node?.isBone ? each.node : tube.node, 1]]);   // a shape's ball rides its joint
    parts.push({tube, found});
  }
  if (poses) leastClearance(parts, skin, poses);
  const nearestTrunk = trunkByHeight(rig);   // a shape's trunk ball takes the trunk part at its height (overlap.js)
  const balls = parts.flatMap(({tube, found}) => coverOf(found.filter(each => each.depth >= SMALLEST), surface.get(tube.id) ?? [], resolutionOf(tube.id))
    .map(({p, bound, depth}) => ({segment: TRUNK.has(tube.id) && !bound[0].node.isBone ? nearestTrunk(p) : tube.id, bound, radius: depth, p})));
  return insideBody(rig, skin, balls).map(({segment, bound, radius}) => ({segment, bound, radius}));
}

const TRIMS = 3;     // cuts at most per ball
const AROUND = [];   // 26 directions round a ball, to read its surface against the whole body's skin
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) AROUND.push(V(x, y, z).normalize());

/** Each ball trimmed back inside the whole body: a ball sized in its own part's skin can reach out through that
 * part's open edge (an arm hole, the neck), so wherever a point of its surface lies outside the body (the judge's
 * distance, inside by the winding number), its radius shrinks by that much, up to TRIMS times; a ball left thinner than SMALLEST goes. */
function insideBody(rig, skin, balls) {
  const inside = insideTest(rig), point = V();
  for (const ball of balls) for (let round = 0; round < TRIMS && ball.radius >= SMALLEST; round++) {   // a curved skin can leave a little out after one cut
    let out = 0;
    for (const way of AROUND) out = Math.max(out, -skinDepth(skin, point.copy(ball.p).addScaledVector(way, ball.radius), null, DEEP, inside).depth);
    if (out <= 0) break;
    ball.radius -= out;
  }
  return balls.filter(ball => ball.radius >= SMALLEST);
}

/** Cut each candidate's depth to the least clearance it has in its own part's skin over the sampled poses. */
function leastClearance(parts, skin, {figure, refresh}) {
  const at = V();
  throughPoses(figure, refresh, () => {
    for (const {tube, found} of parts) for (const each of found) {
      if (each.depth >= SMALLEST) each.depth = Math.min(each.depth, ownClearance(skin, placeBound(each.bound, at), tube.id, DEEP));
    }
  });
}

/** The balls' centres in the world as the rig is posed now (one array per call, reused). */
export function placeBalls(balls, out = balls.map(() => V())) {
  balls.forEach((ball, k) => placeBound(ball.bound, out[k]));
  return out;
}

/** A number cut to KEPT decimals: a fit made in one scene and in another differs in the last digits only (where its
 * figure stood), and the solve must not (978 round 2: the same scene gave 4.2 cm or clear by which scene fitted first). */
const trimmed = value => Number(value.toFixed(KEPT));

/** A fitted ball body in the form it is stored between runs (bones by name, centres as arrays, numbers cut to KEPT). */
export function storedBody(balls, touching = []) {
  return {form: STORED, touching, balls: balls.map(({segment, bound, radius}) => ({segment, radius: trimmed(radius),
    bound: bound.map(({node, centre, weight}) => ({bone: node.name, centre: centre.toArray().map(trimmed), weight: trimmed(weight)}))}))};
}

const fitted = new Map();   // character → {balls (bones by name, centres as arrays), touching}, fitted once in the rest pose

/** The name a ball fit is kept under: the character at its size (radii are metres: another height is fitted again). */
export const ballKey = (rig, figure) => `${figure.character ?? figure.name}@${rig.actor.scale.x.toFixed(3)}`;

/** Run `job` with the figure standing at the origin in its rest pose (every joint at zero, no grip, no mouth shape: a
 * grasping hand in one scene made its character another body), then put it back: its
 * entry, and every node of its rig exactly as it was, so a run that fits a body and one that reads the fit from the
 * cache go on from the same numbers. */
function atRest(rig, figure, refresh, job) {
  const was = {joints: figure.joints, position: figure.position, hands: figure.hands, mouth: figure.mouth}, nodes = [];
  rig.actor.traverse(node => nodes.push([node, node.position.clone(), node.quaternion.clone(), node.scale.clone()]));
  const put = values => Object.entries(values).forEach(([name, value]) => { if (value === undefined) delete figure[name]; else figure[name] = value; });
  put({joints: {}, position: [0, 0, 0], hands: undefined, mouth: undefined});
  refresh();
  job();
  put(was);
  refresh();
  for (const [node, position, turn, scale] of nodes) { node.position.copy(position); node.quaternion.copy(turn); node.scale.copy(scale); }
  rig.actor.updateMatrixWorld(true);
}

/** A figure's ball body: its balls, fitted once per character in its rest pose (every joint at zero), and the pairs of
 * its parts that always touch: {balls: [{segment, bound, radius}], touching: Set of "a|b"}. It is fitted standing at the
 * origin, so a character fits the same in every scene; its skin is read there too, before anything reads it in the
 * scene's pose (978 round 2: a skin read in the pose of whatever first asked for it made a fresh run and a cached
 * one solve differently). */
export function bodyOf(rig, figure, refresh) {
  const key = ballKey(rig, figure);
  if (!rig.skinAtRest) atRest(rig, figure, refresh, () => { rig.skinRest = skinOf(rig); rig.skinRead ??= rig.skinRest; rig.skinAtRest = true; });   // a posed read kept (978-R6-04)
  const store = globalThis.aetherBallStore;   // set by the node renderer: a fit kept between runs (character data, like a skin)
  if (!fitted.has(key)) { const kept = store?.get(key); if (kept?.form === STORED) fitted.set(key, kept); }
  if (!fitted.has(key)) {
    atRest(rig, figure, refresh, () => {   // 978 round 2: fitted where every scene fits it, so one character has one body
      const balls = fitBalls(rig, null, {figure, refresh});
      fitted.set(key, storedBody(balls, [...new Set([...jointParts(balls), ...touchingParts(balls, () => placeBalls(balls), figure, refresh)])].sort()));
    });
    store?.set(key, fitted.get(key));
  }
  if (rig.ballBody?.fit === fitted.get(key)) return rig.ballBody.body;   // read once per rig and fit
  const byName = new Map(), fit = fitted.get(key);
  rig.actor.traverse(node => { if (node.name && !byName.has(node.name)) byName.set(node.name, node); });
  const body = {balls: fit.balls.map(({segment, bound, radius}) => ({segment, radius,
    bound: bound.map(({bone, centre, weight}) => ({node: byName.get(bone), centre: new T.Vector3(...centre), weight}))})), touching: new Set(fit.touching)};
  rig.ballBody = {fit, body};
  return body;
}

/** A figure's balls (bodyOf's), for the callers that need no more. */
export const ballsOf = (rig, figure, refresh) => bodyOf(rig, figure, refresh).balls;
