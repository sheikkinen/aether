// Ball bodies (B-36): each figure's body as balls fitted inside its real skin, each riding on its segment's bone, for the
// searches to keep bodies apart cheaply (ball-contact.js). A ball's radius is its centre's depth under the skin, so its
// surface touches the skin; balls overlap one another to fill each part. The real skin stays the judge (skin-report.js).
import * as T from '../vendor/three.module.js';
import {pieceFrame, skinClearance, skinFor} from './skin-distance.js';
import {partAxes} from './part-axes.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const FINEST = 0.008, COARSEST = 0.03;   // metres between candidate centres: a sixth of the part's reach, within these
const SMALLEST = 0.005;    // metres: the thinnest ball kept (a finger's)
const REACHED = 0.008;     // metres: a skin point this near a ball's surface (or inside it) is reached
const COVERED = 0.95;      // the share of a segment's skin points the balls should reach
const PER_PART = 40;       // the most balls one segment keeps
const SURFACE = 150;       // skin points per segment the fit covers (triangle centres, spread evenly)
const DEEP = 0.16;         // metres: how deep the skin is read when fitting

/** Candidate centres round one segment's axis, in the world: along it, and on a grid across it out to its reach. */
function candidatesOf(tube) {
  const a = tube.a.clone().applyMatrix4(tube.node.matrixWorld), b = tube.b.clone().applyMatrix4(tube.node.matrixWorld);
  const axis = b.clone().sub(a), length = axis.length(), along = length > 1e-6 ? axis.clone().divideScalar(length) : V(0, 1, 0);
  const across = Math.abs(along.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0), u = across.cross(along).normalize(), w = along.clone().cross(u);
  const spacing = Math.min(COARSEST, Math.max(FINEST, tube.reach / 6)), out = [], rings = Math.ceil(tube.reach / spacing);
  // past both ends of the axis too: fingers, toes, the crown
  for (let t = -tube.reach; t <= length + tube.reach + 1e-6; t += spacing) for (let i = -rings; i <= rings; i++) for (let k = -rings; k <= rings; k++) {
    if ((i * i + k * k) * spacing * spacing > tube.reach * tube.reach) continue;
    out.push(a.clone().addScaledVector(along, t).addScaledVector(u, i * spacing).addScaledVector(w, k * spacing));
  }
  return out;
}

/** Pick balls for one segment, greedily: each time the candidate that brings the most of the segment's skin points not
 * yet reached to within REACHED of a ball's surface, until COVERED of them are reached or PER_PART balls are kept. */
function coverOf(found, skinPoints) {
  const reaches = found.map(each => skinPoints.map((s, k) => Math.abs(each.p.distanceTo(s) - each.depth) <= REACHED || each.p.distanceTo(s) < each.depth ? k : -1).filter(k => k >= 0));
  const reached = new Uint8Array(skinPoints.length), kept = [];
  let count = 0;
  while (kept.length < PER_PART && count < skinPoints.length * COVERED) {
    let best = -1, gain = 0;
    reaches.forEach((list, c) => { const g = list.reduce((sum, k) => sum + (reached[k] ? 0 : 1), 0); if (g > gain) { gain = g; best = c; } });
    if (best < 0) break;
    for (const k of reaches[best]) if (!reached[k]) { reached[k] = 1; count++; }
    kept.push(found[best]);
    reaches[best] = [];
  }
  return kept;
}

/** Each segment's skin as up to SURFACE triangle centres in the world, spread evenly over its triangles: segment → points. */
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
  for (const [segment, list] of out) { const step = Math.max(1, Math.floor(list.length / SURFACE)); out.set(segment, list.filter((_, k) => k % step === 0)); }
  return out;
}

/** A figure's balls fitted to its skin as posed now: [{segment, node, centre (in the node's frame), radius}]; `only`
 * fits just those segments (a test's few parts). */
export function fitBalls(rig, only = null) {
  rig.actor.updateMatrixWorld(true);
  const skin = skinFor(rig), balls = [], surface = skinPointsOf(skin);
  for (const tube of partAxes(rig).filter(axis => !only || only.has(axis.id))) {
    const found = candidatesOf(tube).map(p => ({p, ...skinClearance(skin, p, DEEP)})).filter(each => each.segment === tube.id && each.depth >= SMALLEST);
    const kept = coverOf(found, surface.get(tube.id) ?? []);
    for (const {p, depth, node: carrier} of kept) {
      const node = carrier?.isBone ? carrier : tube.node;   // a shape's skin rides its joint, which has a name to find again
      balls.push({segment: tube.id, node, centre: p.clone().applyMatrix4(node.matrixWorld.clone().invert()), radius: depth});   // B-38: on the bone its nearest skin rides (a finger's)
    }
  }
  return balls;
}

/** The balls' centres in the world as the rig is posed now (one array per call, reused). */
export function placeBalls(balls, out = balls.map(() => V())) {
  balls.forEach((ball, k) => out[k].copy(ball.centre).applyMatrix4(ball.node.matrixWorld));
  return out;
}

const fitted = new Map();   // character → balls by segment, centres in bone frames, fitted once in the rest pose

/** A figure's balls: fitted once per character in its rest pose (every joint at zero), then reused on any pose. */
export function ballsOf(rig, figure, refresh) {
  const key = figure.character ?? figure.name;
  const store = globalThis.aetherBallStore;   // set by the node renderer: a fit kept between runs (character data, like a skin)
  if (!fitted.has(key) && store?.get(key)) fitted.set(key, store.get(key).map(ball => ({...ball, centre: new T.Vector3(...ball.centre)})));
  if (!fitted.has(key)) {
    const was = figure.joints;
    figure.joints = {};
    refresh();
    fitted.set(key, fitBalls(rig).map(({segment, node, centre, radius}) => ({segment, bone: node.name, centre, radius})));
    figure.joints = was;
    refresh();
    store?.set(key, fitted.get(key).map(ball => ({...ball, centre: ball.centre.toArray()})));
  }
  const byName = new Map();
  rig.actor.traverse(node => { if (node.name && !byName.has(node.name)) byName.set(node.name, node); });
  return fitted.get(key).map(({segment, bone, centre, radius}) => ({segment, node: byName.get(bone), centre: centre.clone(), radius}));
}
