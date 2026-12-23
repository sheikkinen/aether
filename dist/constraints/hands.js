// Hand words on reach and contact (B-25): `elbow:` or `knee:` chooses the way a limb's hinge leans, and `palm:` the way
// a hand's palm faces, each as a word, never an angle. Leaving them out keeps the default lean (limbs.js poleFor) and
// the wrist's turn. A palm the wrist cannot turn to is reported by its angle, never forced past the joint limits.
import * as T from '../vendor/three.module.js';
import {builtOf, figurePoint, jointPoint, palmAxes, pointIn, entityYaw} from './points.js';
import {poleFor, reachWith, turnPalm, worldTurn} from './limbs.js';
import {LIMB_OF} from './refs.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;

/** A direction word as [x, y, z] in a figure's own frame: +X its left, +Y up, +Z its front; out and in by the side. */
const WAYS = Object.freeze({out: [1, 0, 0], in: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0], forward: [0, 0, 1], back: [0, 0, -1]});
export const BEND_WORDS = Object.freeze(Object.keys(WAYS));
export const PALM_WORDS = BEND_WORDS;
export const PALM_TOLERANCE = 20;   // degrees: a palm within this of the way asked for is met
export const FINGER_WORDS = Object.freeze(['up', 'forward', 'down']);   // B-27: where a hand's fingers point (praying.js)

/** The way a finger word points in the world for a figure (`ref`): up and down the world's, forward its own front. */
export function fingersWay(world, ref, word) {
  if (word === 'up') return V(0, 1, 0);
  if (word === 'down') return V(0, -1, 0);
  return V(0, 0, 1).applyAxisAngle(V(0, 1, 0), entityYaw(world, ref));
}

const isArmEnd = point => LIMB_OF[point]?.[0].startsWith('shoulder');
const sideOf = point => LIMB_OF[point][0].endsWith('L') ? 'L' : 'R';

/** The hinge lean a bend word asks for, in the root joint's parent frame (the chest for an arm, the pelvis for a leg). */
export function bendPole(rootJoint, word) {
  const [x, y, z] = WAYS[word], side = rootJoint.endsWith('L') ? 1 : -1;
  return V(x * side, y, z);
}

/** The bend word a constraint gives the limb ending at `point`: its elbow word for an arm, its knee word for a leg. */
export function bendWordFor(c, point) {
  return isArmEnd(point) ? c.elbow ?? null : c.knee ?? null;
}

/** Check a constraint's hand words against the limb ends it moves; `ends` are its resolved figure ends. */
export function checkHandWords(raw, ends, who) {
  const demand = (ok, message) => { if (!ok) throw Error(message); };
  for (const key of ['elbow', 'knee']) {
    if (raw[key] === undefined) continue;
    demand(BEND_WORDS.includes(raw[key]), `${who}: ${key} is one of ${BEND_WORDS.join(', ')}`);
    const wanted = key === 'elbow' ? isArmEnd : point => LIMB_OF[point] && !isArmEnd(point);
    demand(ends.some(end => wanted(end.point)), `${who}: ${key} needs ${key === 'elbow' ? 'a hand or wrist' : 'a foot or ankle'} to move`);
  }
  if (raw.palm === undefined) return;
  const toward = raw.palm && typeof raw.palm === 'object' && !Array.isArray(raw.palm) && Object.keys(raw.palm).join() === 'toward';
  demand(PALM_WORDS.includes(raw.palm) || toward, `${who}: palm is one of ${PALM_WORDS.join(', ')}, or {toward: <point>}`);
  demand(ends.some(end => isArmEnd(end.point)), `${who}: palm needs a hand or wrist to move`);
}

/** Check a contact's or hold's finger word (B-27): one of FINGER_WORDS, on a hand. */
export function checkFingerWord(raw, ends, who) {
  if (raw.fingers === undefined) return;
  if (!FINGER_WORDS.includes(raw.fingers)) throw Error(`${who}: fingers is one of ${FINGER_WORDS.join(', ')}`);
  if (!ends.some(end => end.kind === 'figure' && isArmEnd(end.point))) throw Error(`${who}: fingers needs a hand to turn`);
}

/** A hand's palm normal in the world; a hold's grip `point` keeps the frame it had before B-27 (points.js palmAxes). */
export function palmNormal(rig, side, point = null) {
  return palmAxes(rig, side, point).palm.applyQuaternion(worldTurn(rig.joints['wrist' + side])).normalize();
}

/** The way a constraint asks a figure's hand (`end`, a figure reference) to face, in the world; null when it asks none. */
export function palmWanted(world, c, end) {
  if (!c.palm || !isArmEnd(end.point)) return null;
  const rig = builtOf(world, end);
  if (c.palm.direction) return c.palm.direction.clone();   // hold.js: a world direction
  if (c.palm.toward) return pointIn(world, c.palm.toward).sub(figurePoint(rig, end.point)).normalize();
  const [x, y, z] = WAYS[c.palm], side = sideOf(end.point) === 'L' ? 1 : -1;
  if (y) return V(0, y, 0);   // up and down are the world's
  return V(x * side, 0, z).applyAxisAngle(V(0, 1, 0), entityYaw(world, end)).normalize();
}

/** Turn a hand at its wrist (and its forearm's twist) toward the palm a constraint asks; the fingers run on from the
 * forearm, or the way a `fingers:` word says (B-27). */
export function turnPalmTo(world, c, end, entry, refresh) {
  const wanted = palmWanted(world, c, end);
  if (!wanted) return;
  const rig = builtOf(world, end), side = sideOf(end.point);
  const along = c.fingers ? fingersWay(world, end, c.fingers) : jointPoint(rig, 'wrist' + side).sub(jointPoint(rig, 'elbow' + side)).normalize();
  turnPalm(rig, entry, side, wanted, along, refresh, palmAxes(rig, side, end.point));
}

/** How far, in degrees, the palms a constraint names are from facing as asked: the worst of its hands; null for none. */
export function palmMiss(world, c, ends) {
  const misses = ends.flatMap(end => {
    const wanted = end.kind === 'figure' ? palmWanted(world, c, end) : null;
    return wanted ? [palmNormal(builtOf(world, end), sideOf(end.point), end.point).angleTo(wanted) * DEG] : [];
  });
  return misses.length ? Math.max(...misses) : null;
}

const SHARES = [1, 0.75, 0.5, 0.25, 0];   // how much of a bend word's lean is tried, the rest the default lean
const REACHED = 0.01;                     // metres: a hand this near its target has reached it

/** The hinge leans a reach tries, in order: a bend word's, then less of it; with no word the default (null), and when
 * a palm is asked each word's lean too, since the upper arm's roll turns the palm as much as the forearm does. */
function leansFor(root, word, palmed) {
  if (word) return SHARES.map(share => bendPole(root, word).lerp(poleFor(root), 1 - share));
  return palmed ? [null, ...BEND_WORDS.map(each => bendPole(root, each))] : [null];
}

/** Bring a figure's hand or foot (`end`) to a world point, its hinge leaning as the constraint's bend word says and its
 * palm turned as its palm word says. The full lean is tried first, then less of it, as the shoulder's limits may not
 * allow it (leansFor); each lean reaches, then turns the palm and reaches again (the palm's middle moves as the wrist
 * turns). The first state that reaches with its palm within 20° is kept, else the one that came closest. */
export function reachFigure(world, c, end, target, refresh) {
  const rig = builtOf(world, end), entry = world.state.figures[end.index], [root, hinge, wrist] = LIMB_OF[end.point];
  const word = bendWordFor(c, end.point), start = [root, hinge, wrist].map(joint => entry.joints[joint]?.slice());
  const palmed = palmWanted(world, c, end) !== null;
  let best = null;
  for (const pole of leansFor(root, word, palmed)) {
    [root, hinge, wrist].forEach((joint, i) => { if (start[i]) entry.joints[joint] = start[i].slice(); });
    refresh();
    for (let pass = 0; pass <= (palmed ? 3 : 0); pass++) {
      if (pass) turnPalmTo(world, c, end, entry, refresh);
      reachWith(rig, entry, end.point, target, refresh, null, pole);
      const off = figurePoint(rig, end.point).distanceTo(target), palm = palmMiss(world, c, [end]) ?? 0;
      const score = (off <= REACHED && palm <= PALM_TOLERANCE ? 0 : 1000) + off * 100 + palm / 10;
      if (!best || score < best.score) best = {score, joints: [root, hinge, wrist].map(joint => entry.joints[joint].slice())};
      if (score < 1000) break;
    }
    if (best.score < 1000) break;
  }
  [root, hinge, wrist].forEach((joint, i) => { entry.joints[joint] = best.joints[i]; });
  refresh();
}
