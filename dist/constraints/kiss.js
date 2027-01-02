// kiss (B-32): `{kiss: [a, b]}` brings the two figures' lips together. Unless an embrace already places the pair, they
// face and step together until their trunks touch. Then both heads tilt to their own same side (`tilt: right`, the
// default, or `left`), which in the world is opposite ways, so the noses pass each other; neck and head turn until the
// lips meet (a carried figure's spine and chest too: it can raise itself to the carrier's face). The bodies are left to the other constraints. Met when the lips are within
// 1.5 cm, the noses at least 1.5 cm apart and each head tilted at least 8° its way; the line says each.
import * as T from '../vendor/three.module.js';
import {setJoint, worldTurn} from './limbs.js';
import {closePair, pointOf, shapeOf, surfaceAlong, turnPair} from './pair-place.js';
import {builtOf, jointPoint} from './points.js';
import {partnerPoint} from './partner-points.js';
import {hugCarrier} from './carry.js';
import {LIMIT, overlapBetween, placedBody} from './body-overlap.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;
const LIPS = 1.5;     // cm: lips this near meet
const NOSES = 1.5;    // cm: noses at least this far apart pass each other
const LIP_PULL = 3;   // 978-R6-06: in an embrace or a carry the lips' gap counts this much in the head search, so the last half centimetre
// is closed too (lips 6 mm apart read met); alone it counts once (pulled harder, a plain kiss bent an arm into its chest)
const TILT = 8;       // degrees: the least tilt a head shows
const ROLL = 24;   // 978 round 2: tilted this far, the noses pass the other face
const MOST = 35;      // degrees: a head tilted past this strains; the search pays for every degree over      // degrees: the tilt each head is turned to before the lips are brought together
const JOINTS = [['neck', 0], ['neck', 1], ['neck', 2], ['head', 0], ['head', 1], ['head', 2]];
const RAISE = [['spine', 0], ['spine', 2], ['chest', 0], ['chest', 2]];   // a carried figure's own lift toward the kiss
const STEPS = [8, 4, 2, 1, 0.5, 0.25];   // degrees each joint is tried either way, coarse to fine

/** Whether a scene's list holds an embrace or a carry on the same two figures (which places them for the kiss). */
const embraced = (list, c) => list.some(other => (other.kind === 'embrace' || other.kind === 'carry') && new Set([other.a.index, other.b.index, c.a.index, c.b.index]).size === 2);

const FACE = new Set(['head']);
const HEAD = ball => ball.segment === 'head';
const HEAD_WEIGHT = 4;   // the heads' deepest overlap past the limit (cm), squared, counts this much against the lips' gap squared
const sunk = new WeakMap();   // rig -> point name -> how far its point lies under the face (metres), read once

/** A lips or nose point on the face's surface: a body with no skin to read it from (a hand-built head) gives a point
 * under its face, so it is moved out from the head joint by the depth read once on its surface. */
function facePoint(world, ref, name) {
  const rig = builtOf(world, ref), point = pointOf(world, ref, name);
  if (partnerPoint(rig, name)) return point;   // measured on the skin already: pushing it out leaves the lips apart
  const head = jointPoint(rig, 'head'), out = point.clone().sub(head);
  const depths = sunk.get(rig) ?? sunk.set(rig, {}).get(rig);
  if (depths[name] === undefined) {
    const surface = surfaceAlong(shapeOf(world, ref), FACE, head, out, 0.04);
    depths[name] = surface ? Math.max(0, surface.distanceTo(head) - out.length()) : 0;
  }
  return point.addScaledVector(out.normalize(), depths[name]);
}

/** Place the pair for the kiss: face to face, trunks touching; nothing when an embrace places them. */
export function placeKiss(world, c, list = []) {
  if (embraced(list, c)) return;
  turnPair(world, c.a, c.b);
  closePair(world, c.a, c.b);
}

/** How far a head tilts to its figure's right, degrees (negative: to its left). */
export function headTilt(world, ref) {
  const turn = worldTurn(builtOf(world, ref).joints.head), up = V(0, 1, 0).applyQuaternion(turn), front = V(0, 0, 1).applyQuaternion(turn);
  const right = front.clone().cross(V(0, 1, 0)).setY(0);
  if (right.lengthSq() < 1e-8) return 0;
  return Math.asin(Math.max(-1, Math.min(1, up.dot(right.normalize())))) * DEG;
}

/** The kiss as it stands: lips apart (cm), noses apart (cm), and each head's tilt to its own right (degrees). */
export function kissState(world, c) {
  const [la, lb, na, nb] = [[c.a, 'lips'], [c.b, 'lips'], [c.a, 'nose'], [c.b, 'nose']].map(([ref, point]) => facePoint(world, ref, point));
  return {lips: la.distanceTo(lb) * 100, noses: na.distanceTo(nb) * 100, tilts: [headTilt(world, c.a), headTilt(world, c.b)]};
}

/** What the head search lowers: the lips' gap, noses closer than clear, a tilt short of ROLL its way, the heads' balls
 * in each other and any skin points `avoid` reads inside skin (978 round 2: a kiss that clears its own heads), and a
 * little for every degree turned (so the turn stays small). */
function cost(world, c, sign, entries, slots, avoid, pull = 1) {
  const {lips, noses, tilts} = kissState(world, c);
  const turned = entries.reduce((sum, entry, i) => sum + slots[i].reduce((inner, [joint, axis]) => inner + Math.abs(entry.joints[joint]?.[axis] ?? 0), 0), 0);
  const short = tilts.reduce((sum, tilt) => sum + Math.max(0, ROLL - sign * tilt) ** 2, 0) / 25;
  const strain = tilts.reduce((sum, tilt) => sum + Math.max(0, Math.abs(tilt) - MOST) ** 2, 0) / 4;
  const heads = Math.max(0, overlapBetween(placedBody(world, c.a.index), placedBody(world, c.b.index), {mine: HEAD, theirs: HEAD}).depth - LIMIT) * 100;   // cm past the limit: 978 round 2, the heads kept apart
  const skin = avoid ? avoid() : 0;   // cm of followed skin points inside skin (the clearing pass's, when it re-holds the kiss)
  return (lips * pull) ** 2 + Math.max(0, NOSES + 1 - noses) ** 2 * 4 + short + strain + turned * 0.002 + (heads ** 2 + skin ** 2) * HEAD_WEIGHT;
}

/** Turn one joint's axis of a figure by `step` degrees (clamped to the human limits) and re-pose. */
function nudge(world, ref, entry, [joint, axis], step) {
  const angles = (entry.joints[joint] ?? [0, 0, 0]).slice();
  angles[axis] += step;
  setJoint(entry, joint, angles);
  world.refresh(ref);
}

const TRUNK_WORDS = new Set(['twist', 'arch', 'slump']);

/** Whether a kissing figure may bend its spine and chest toward the kiss: a carried figure raising itself to the
 * carrier's face, or (B-33) a figure in an embrace with its partner whose trunk no pose quality of its own sets. */
function leansIn(list, c, ref) {
  if (list.some(other => other.kind === 'carry' && other.b.index === ref.index)) return true;
  const embraced = list.some(other => other.kind === 'embrace' && new Set([other.a.index, other.b.index, c.a.index, c.b.index]).size === 2);
  return embraced && !list.some(other => TRUNK_WORDS.has(other.kind) && other.who?.kind === 'figure' && other.who.index === ref.index);
}

/** Bring the lips together: both heads tilted their way, then each joint of both figures tried a step either way,
 * keeping a step that lowers the cost, from coarse steps to fine (a few passes each); `avoid` adds skin depths to keep
 * low (cm). */
export function kissHeads(world, c, list = [], avoid = null) {
  const sign = c.tilt === 'left' ? -1 : 1, refs = [c.a, c.b], entries = refs.map(ref => world.state.figures[ref.index]), pull = embraced(list, c) ? LIP_PULL : 1;
  const slots = refs.map(ref => leansIn(list, c, ref) ? [...JOINTS, ...RAISE] : JOINTS);
  entries.forEach((entry, i) => slots[i].forEach(([joint]) => { entry.joints[joint] ??= [0, 0, 0]; }));
  refs.forEach((ref, i) => { nudge(world, ref, entries[i], ['head', 2], sign * ROLL / 2); nudge(world, ref, entries[i], ['neck', 2], sign * ROLL / 2); });
  let now = cost(world, c, sign, entries, slots, avoid, pull);
  for (const step of STEPS) {
    for (let pass = 0, better = true; pass < 6 && better; pass++) {
      better = false;
      for (const [i, ref] of refs.entries()) for (const slot of slots[i]) for (const way of [step, -step]) {
        const before = entries[i].joints[slot[0]]?.slice();
        nudge(world, ref, entries[i], slot, way);
        const tried = cost(world, c, sign, entries, slots, avoid, pull);
        if (tried < now - 1e-6) { now = tried; better = true; continue; }
        entries[i].joints[slot[0]] = before;
        world.refresh(ref);
      }
    }
  }
  list.filter(other => other.kind === 'carry' && refs.some(ref => ref.index === other.b.index)).forEach(carry => hugCarrier(world, carry));
}

/** How far a kiss is from met: the lips' gap (cm), with the noses and both tilts as the line's parts. */
export function kissMiss(world, c) {
  const {lips, noses, tilts} = kissState(world, c), sign = c.tilt === 'left' ? -1 : 1, names = [c.a, c.b].map(ref => world.state.figures[ref.index].name);
  const parts = [{text: `lips ${lips.toFixed(1)} cm`, over: lips > (c.within ?? LIPS)}, {text: `noses ${noses.toFixed(1)} cm apart`, over: noses < NOSES}];
  tilts.forEach((tilt, i) => parts.push({text: `${names[i]} tilts ${Math.abs(tilt).toFixed(0)}° ${tilt >= 0 ? 'right' : 'left'}`, over: sign * tilt < TILT}));
  return {miss: lips, unit: 'cm', tolerance: LIPS, parts};
}

/** The parts a kiss brings together, for the clearing pass to hold at 0: the two lips points, read on the faces
 * (978-R1-01: the lips themselves, not the heads' balls), with the heads as the parts that carry them. */
export const kissTouches = (world, c) => [{parts: [[c.a.index, 'head'], [c.b.index, 'head']], gap: () => kissState(world, c).lips / 100}];
