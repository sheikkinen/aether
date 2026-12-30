// How far each constraint is from met (B-18), measured on the built scene as it stands: a length in cm or an angle in
// degrees, never negative. A constraint is met when its miss is within its tolerance (`within`, else 2 cm or 5°).
// The report (`constraint_report:`) is one line per constraint, in file order.
import * as T from '../vendor/three.module.js';
import {animalJointNode, builtOf, entityBounds, entityRoot, entityYaw, figurePoint, pointIn} from './points.js';
import {lookError} from './limbs.js';
import {animalLookError} from './animal-ik.js';
import {leftGap} from './placement.js';
import {attachMiss, spotsOf} from './attach.js';
import {QUALITIES, qualityMiss} from './qualities.js';
import {groundAt, groundUnder} from './ground.js';
import {seatMiss} from './seat.js';
import {PALM_TOLERANCE, palmMiss} from './hands.js';
import {holdMiss} from './hold.js';
import {PAIR_MEASURES} from './pairs.js';
import {soleMiss} from './soles.js';
import {bothHands, fingersMiss, fingerWord, handParts, handsHeld, pressedMiss} from './praying.js';

const DEG = 180 / Math.PI;
const CM = 100;
const ANGLES = new Set(['face', 'look_at']);

/** A constraint's tolerance in its own unit (cm or degrees). */
export const toleranceOf = c => c.within ?? (ANGLES.has(c.kind) ? 5 : 2);

/** The end point of a limb reference (a figure's hand or foot, an animal's foot) in the world. */
export function endPoint(world, ref) {
  const built = builtOf(world, ref);
  return ref.kind === 'figure' ? figurePoint(built, ref.point) : animalJointNode(built, ref.point).getWorldPosition(new T.Vector3());
}

/** How far an entity is from standing on the ground (the floor, or a hill's surface under it, B-21): its lowest point
 * off it, and with feet: both, a sole above the ground under that sole. */
function groundMiss(world, c) {
  const lowest = Math.abs(entityBounds(world, c.who).min.y - groundUnder(world, c.who));
  if (c.who.kind !== 'figure' || c.feet !== 'both') return lowest;
  const rig = builtOf(world, c.who), soles = ['leftFoot', 'rightFoot'].map(foot => figurePoint(rig, foot)).map(sole => Math.max(0, sole.y - groundAt(world, sole, c.who)));
  return Math.max(lowest, ...soles);
}

/** The angle still to turn for an entity to face a point, radians. */
function faceMiss(world, c) {
  const to = pointIn(world, c.toward, c.offset).sub(entityRoot(world, c.who));
  if (Math.hypot(to.x, to.z) < 1e-6) return 0;
  const turn = Math.atan2(to.x, to.z) - entityYaw(world, c.who);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}

/** The look still missing, radians: between where the head faces and the way to the target. */
function lookMiss(world, c) {
  const target = pointIn(world, c.target, c.offset), built = builtOf(world, c.who);
  if (c.who.kind === 'prop') return 0;
  return c.who.kind === 'figure' ? lookError(built, target) : animalLookError(built, target);
}

const MEASURES = {
  pose: () => 0,
  on_ground: (world, c) => (c.who.kind === 'figure' && !world.lowestFoot && soleMiss(world, c)) || groundMiss(world, c) * CM,   // 978 round 3: a standing figure by its soles; while the clearing pass runs, by its lowest point (world.lowestFoot)
  distance: (world, c) => Math.abs(pointIn(world, c.a).setY(0).distanceTo(pointIn(world, c.b).setY(0)) - c.metres) * CM,
  left_of: (world, c) => Math.max(0, c.gap - leftGap(world, c)) * CM,
  face: (world, c) => faceMiss(world, c) * DEG,
  look_at: (world, c) => lookMiss(world, c) * DEG,
  reach: (world, c) => endPoint(world, c.end).distanceTo(pointIn(world, c.target, c.offset)) * CM,
  contact: (world, c) => bothHands(c) ? pressedMiss(world, c) : Math.max(0, pointIn(world, c.a).distanceTo(pointIn(world, c.b)) - c.gap) * CM,   // B-27: praying
  attach: attachMiss,
  sit_on: (world, c) => seatMiss(world, c) * CM,   // B-23
  hold_hands: holdMiss,   // B-25: cm past touching, with the palms' angle off facing
  ...PAIR_MEASURES,   // B-32: embrace, kiss, carry
  ...Object.fromEntries(QUALITIES.map(kind => [kind, (world, c) => qualityMiss(world, world.list ?? [c], c)])),   // B-21
};

/** A resolved constraint's miss in its unit, and whether it is met; with a palm word (B-25) also the palm's angle off
 * the way asked (`palm`, degrees), which must be within 20° too; a figure's own pressed hands (B-27) also give `palms`,
 * `fingers` and `low` (praying.js), and a finger word on a contact or hold its `fingers`, each within its tolerance. */
export function measure(world, c) {
  const found = MEASURES[c.kind](world, c), {miss, unit, palm: held = null, tolerance: own = null, parts = null, ...hands} = typeof found === 'number' ? {miss: found, unit: ANGLES.has(c.kind) ? '°' : 'cm'} : found;
  if (parts) return pairMeasure(c, miss, own, parts);   // B-32: the pair words give their own parts
  const tolerance = c.within ?? own ?? (unit === '°' ? 5 : 2), met = miss <= tolerance, palm = c.palm ? palmMiss(world, c, c.kind === 'reach' ? [c.end] : [c.a, c.b]) : held;
  if (c.fingers && hands.fingers === undefined) hands.fingers = fingersMiss(world, c, [c.a, c.b]);
  const word = fingerWord(c), held2 = handsHeld(hands), extra = Object.keys(hands).length ? {...hands, word} : {};
  const within = own === null ? {} : {tolerance};   // praying's own (praying.js), for the report line
  if (palm === null) return {miss, unit, met: met && held2, ...within, ...extra};
  return {miss, unit, met: met && held2 && palm <= PALM_TOLERANCE, palm, ...within, ...extra};
}

/** A pair word's measure (B-32): its miss in cm within its own tolerance (or `within`), and each part ({text, over})
 * met only when none is over. */
function pairMeasure(c, miss, own, parts) {
  const tolerance = c.within ?? own;
  return {miss, unit: 'cm', met: miss <= tolerance && !parts.some(part => part.over), tolerance, parts};
}

/** A constraint as written, on one line: `reach: conan.rightHand, target: octavia.leftShoulder`. */
export function constraintLabel(raw) {
  const said = value => Array.isArray(value) ? `[${value.join(', ')}]` : value && typeof value === 'object'
    ? `{${Object.entries(value).map(([key, inner]) => `${key}: ${said(inner)}`).join(', ')}}` : String(value);
  return Object.entries(raw).map(([key, value]) => `${key}: ${said(value)}`).join(', ');
}

/** One report line: number, the constraint as written, and met or the miss; a miss by a hand's turn alone (palm, palms,
 * fingers, a wrist under its elbow) leads with that, as `MISSED by fingers 40° from up (0.2 cm, palms 6°)`. */
export function reportLine(n, raw, {miss, unit, met, palm = null, word = null, tolerance = null, parts: pairParts = null, ...hands}) {
  const amount = `${miss.toFixed(1)}${unit === 'cm' ? ' cm' : '°'}`, turned = palm === null ? '' : `, palm ${palm.toFixed(0)}°`;
  const parts = pairParts ?? handParts(hands, word), rest = parts.map(part => `, ${part.text}`).join('');
  if (met) return `${n}. ${constraintLabel(raw)}: met (${amount}${turned}${rest})`;
  const there = miss <= (raw.within ?? tolerance ?? 2), over = parts.filter(part => part.over);
  if (there && over.length) {
    const others = [amount + turned, ...parts.filter(part => !part.over).map(part => part.text)].join(', ');
    return `${n}. ${constraintLabel(raw)}: MISSED by ${over.map(part => part.text).join(', ')} (${others})`;
  }
  const onlyPalm = palm !== null && palm > PALM_TOLERANCE && there;   // the hand is there, turned wrong
  return `${n}. ${constraintLabel(raw)}: MISSED by ${onlyPalm ? `palm ${palm.toFixed(0)}° off (${amount}${rest})` : amount + turned + rest}`;
}

/** The two world points a constraint joins, for drawing it in the studio: an end and its target, two ends, two
 * entities, an entity and what it faces or looks at, or (on_ground) the lowest point and the floor below it. */
export function guideEnds(world, c) {
  if (QUALITIES.includes(c.kind)) return [figurePoint(builtOf(world, c.who), 'chest'), figurePoint(builtOf(world, c.who), 'head')];
  if (c.kind === 'attach') return [figurePoint(builtOf(world, c.parts[0]), c.parts[0].point), spotsOf(world, c)[0]];
  if (c.kind === 'reach') return [endPoint(world, c.end), pointIn(world, c.target, c.offset)];
  if (['contact', 'distance', 'left_of', 'hold_hands'].includes(c.kind)) return [pointIn(world, c.a), pointIn(world, c.b)];
  if (c.kind === 'face') return [entityRoot(world, c.who), pointIn(world, c.toward, c.offset)];
  if (c.kind === 'look_at') return [pointIn(world, {...c.who, point: c.who.kind === 'figure' ? 'head' : c.who.kind === 'animal' ? 'head' : 'top'}), pointIn(world, c.target, c.offset)];
  const root = entityRoot(world, c.who), low = entityBounds(world, c.who).min.y;
  return [root, root.clone().setY(Math.min(low, groundUnder(world, c.who)))];
}
