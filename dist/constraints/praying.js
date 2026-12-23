// Praying hands and finger words (B-27): a figure's own two hands in `contact` are pressed palm to palm, flat, fingers
// up, and measured as such on the hands' measured points (hand-points.js; addendum 2026-12-23): the palm points a palm's
// thickness apart within 1 cm, the palms facing within 15°, the middle fingers parallel within 15° and within 25° of the
// chest's up, the middle fingertips within 1.5 cm, the thumb tips nearer the chest than the palms, and the wrists between
// the elbows and the fingertips in height. `fingers: up|forward|down` on a contact or hold_hands names the way (up and
// down are the world's, forward the figure's; a figure's own pressed hands go up its chest). Words only, never angles.
import * as T from '../vendor/three.module.js';
import {builtOf, figurePoint, palmAxes} from './points.js';
import {worldTurn} from './limbs.js';
import {fingersWay, palmNormal} from './hands.js';
import {handPoints} from '../hand-points.js';

const DEG = 180 / Math.PI;
export const PALMS_TOLERANCE = 15;     // degrees between two pressed palms
export const FINGERS_TOLERANCE = 25;   // degrees between a hand's fingers and the way asked
export const PARALLEL_TOLERANCE = 15;  // degrees between two pressed hands' fingers
export const TIPS_TOLERANCE = 1.5;     // cm between two pressed hands' middle fingertips
export const PRESS_TOLERANCE = 1;      // cm off a palm's thickness between two pressed palm points
const THICKNESS = 0.03;                // metres: a hand without finger bones is taken as this thick

/** Whether a contact joins one figure's two hands (pressed palm to palm). */
export const bothHands = c => c.kind === 'contact' && c.a.kind === 'figure' && c.b.kind === 'figure' && c.a.index === c.b.index
  && [c.a.point, c.b.point].sort().join() === 'leftHand,rightHand';

/** The finger word a constraint asks: its own, else up for a figure's own pressed hands, else none. */
export const fingerWord = c => c.fingers ?? (bothHands(c) ? 'up' : null);

/** Where a hand's fingers point in the world: along its middle finger (constraints/points.js palmAxes). */
export function fingersOf(rig, side) {
  return palmAxes(rig, side).fingers.applyQuaternion(worldTurn(rig.joints['wrist' + side])).normalize();
}

const sideOf = point => /^left|L$/.test(point) ? 'L' : 'R';

/** The worst angle, in degrees, between the named hands' fingers and the way the constraint asks; null for none. */
export function fingersMiss(world, c, ends) {
  const word = fingerWord(c);
  if (!word) return null;
  const hands = ends.filter(end => end.kind === 'figure' && /Hand$|^wrist[LR]$|Wrist$/.test(end.point));
  if (!hands.length) return null;
  return Math.max(...hands.map(end => fingersOf(builtOf(world, end), sideOf(end.point)).angleTo(fingersWay(world, end, word)) * DEG));
}

/** The way a figure's own pressed hands' fingers go: up its chest for `up`, else the word's (hands.js fingersWay). */
export function pressedWay(world, c) {
  const word = fingerWord(c);
  return word === 'up' ? V(0, 1, 0).applyQuaternion(worldTurn(builtOf(world, c.a).joints.chest)) : fingersWay(world, c.a, word);
}

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** One hand of a figure as pressing measures it: measured points, or its named points and axes on a hand without
 * finger bones (no thumb then). */
function handOf(rig, side) {
  const named = side === 'L' ? 'left' : 'right';
  return handPoints(rig, side) ?? {palm: figurePoint(rig, named + 'Hand'), normal: palmNormal(rig, side), fingers: fingersOf(rig, side),
    fingertips: figurePoint(rig, named + 'Fingertips'), thumb: null, thickness: THICKNESS * rig.actor.scale.x};
}

const TIP_TOUCH = 0.01;   // metres between two pressed hands' middle fingertip points: a fingertip's width, less a little

/** How far apart a figure's two pressed palm points stand when the hands lie together along their length: the
 * fingertips (and heels, on the same line) a fingertip apart, wherever the palm's skin sits off that line. */
export function pressGap(rig) {
  const offset = hand => hand.fingertips.clone().sub(hand.palm).dot(hand.normal);   // the finger line's depth off the palm point
  const [left, right] = ['L', 'R'].map(side => handOf(rig, side));
  return Math.max(0, TIP_TOUCH + offset(left) + offset(right));   // the tips sit `offset` behind their palm points
}

/** A figure's own pressed hands, measured: `miss` the cm the palm points stand off a palm's thickness apart; `palms`
 * the angle off facing; `fingers` the worse hand's angle off the way asked and `parallel` between the two; `tips` the
 * fingertips' distance (cm); `thumbs` how much nearer the chest a palm is than its thumb (cm, the worse; none without a
 * thumb); `low` and `high` how far a wrist sits under its elbow or over its fingertips (cm). */
export function pressedMiss(world, c) {
  const rig = builtOf(world, c.a), [left, right] = ['L', 'R'].map(side => handOf(rig, side)), way = pressedWay(world, c);
  const chest = figurePoint(rig, 'chest'), at = point => figurePoint(rig, point), cm = value => value * 100;
  const thumbs = left.thumb && right.thumb ? Math.max(...[left, right].map(hand => hand.thumb.distanceTo(chest) - hand.palm.distanceTo(chest))) : null;
  const wrists = [['left', left], ['right', right]].map(([side, hand]) => [at(side + 'Elbow').y - at(side + 'Wrist').y, at(side + 'Wrist').y - hand.fingertips.y]);
  return {miss: cm(Math.abs(left.palm.distanceTo(right.palm) - pressGap(rig))), unit: 'cm', tolerance: PRESS_TOLERANCE,
    palms: left.normal.angleTo(right.normal.clone().negate()) * DEG, fingers: Math.max(left.fingers.angleTo(way), right.fingers.angleTo(way)) * DEG,
    parallel: left.fingers.angleTo(right.fingers) * DEG, tips: cm(left.fingertips.distanceTo(right.fingertips)), thumbs: thumbs === null ? null : cm(thumbs),
    low: cm(Math.max(0, ...wrists.map(([below]) => below))), high: cm(Math.max(0, ...wrists.map(([, above]) => above)))};
}

/** Whether a pressed-hands or finger measure stays within its tolerances. */
export const handsHeld = ({palms = null, fingers = null, parallel = null, tips = null, thumbs = null, low = 0, high = 0}) =>
  (palms ?? 0) <= PALMS_TOLERANCE && (fingers ?? 0) <= FINGERS_TOLERANCE && (parallel ?? 0) <= PARALLEL_TOLERANCE
  && (tips ?? 0) <= TIPS_TOLERANCE && (thumbs ?? -1) < 0 && low <= 0 && high <= 0;

/** The pressed-hands and finger parts of a report line: those over their tolerance (`over`), and the rest. */
export function handParts({palms = null, fingers = null, parallel = null, tips = null, thumbs = null, low = 0, high = 0}, word) {
  const parts = [];
  if (palms !== null) parts.push({text: `palms ${palms.toFixed(0)}°`, over: palms > PALMS_TOLERANCE});
  if (fingers !== null) parts.push({text: `fingers ${fingers.toFixed(0)}° from ${word}`, over: fingers > FINGERS_TOLERANCE});
  if (parallel !== null) parts.push({text: `${parallel.toFixed(0)}° apart`, over: parallel > PARALLEL_TOLERANCE});
  if (tips !== null) parts.push({text: `tips ${tips.toFixed(1)} cm`, over: tips > TIPS_TOLERANCE});
  if (thumbs !== null) parts.push({text: thumbs < 0 ? 'thumbs in' : `a thumb ${thumbs.toFixed(1)} cm out from the chest`, over: thumbs >= 0});
  if (low > 0) parts.push({text: `wrists ${low.toFixed(1)} cm below the elbows`, over: true});
  if (high > 0) parts.push({text: `wrists ${high.toFixed(1)} cm above the fingertips`, over: true});
  return parts;
}
