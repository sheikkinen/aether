// Praying hands and finger words (B-27): a figure's own two hands in `contact` are pressed palm to palm, flat, fingers
// up, and measured as such: the wrists within 2 cm past the hands' thickness (`gap`), the palms within 15° of facing,
// each hand's fingers within 25° of the way asked and its wrist above its elbow. `fingers: up|forward|down` on a contact
// or hold_hands names that way (up and down are the world's, forward the figure's). Words only, never angles.
import * as T from '../vendor/three.module.js';
import {builtOf, figurePoint, palmAxes} from './points.js';
import {worldTurn} from './limbs.js';
import {fingersWay, palmNormal} from './hands.js';

const DEG = 180 / Math.PI;
export const PALMS_TOLERANCE = 15;     // degrees between two pressed palms
export const FINGERS_TOLERANCE = 25;   // degrees between a hand's fingers and the way asked

/** Whether a contact joins one figure's two hands (pressed palm to palm). */
export const bothHands = c => c.kind === 'contact' && c.a.kind === 'figure' && c.b.kind === 'figure' && c.a.index === c.b.index
  && [c.a.point, c.b.point].sort().join() === 'leftHand,rightHand';

/** The finger word a constraint asks: its own, else up for a figure's own pressed hands, else none. */
export const fingerWord = c => c.fingers ?? (bothHands(c) ? 'up' : null);

/** Where a hand's fingers point in the world: from the wrist toward the fingertips (constraints/points.js palmAxes). */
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

/** A figure's own pressed hands, measured: `miss` the cm past touching (hands or wrists, the worse), `palms` the angle
 * off facing, `fingers` the worst hand's angle off the way asked, `low` how far the lower wrist sits under its elbow (cm). */
export function pressedMiss(world, c) {
  const rig = builtOf(world, c.a), at = point => figurePoint(rig, point);
  const hands = Math.max(0, at('leftHand').distanceTo(at('rightHand')) - c.gap), wrists = Math.max(0, at('leftWrist').distanceTo(at('rightWrist')) - c.gap);
  const palms = palmNormal(rig, 'L').angleTo(palmNormal(rig, 'R').negate()) * DEG;
  const low = Math.max(0, ...['left', 'right'].map(side => at(side + 'Elbow').y - at(side + 'Wrist').y));
  return {miss: Math.max(hands, wrists) * 100, unit: 'cm', palms, fingers: fingersMiss(world, c, [c.a, c.b]), low: low * 100};
}

/** Whether a pressed-hands or finger measure stays within its tolerances. */
export const handsHeld = ({palms = null, fingers = null, low = 0}) => (palms ?? 0) <= PALMS_TOLERANCE && (fingers ?? 0) <= FINGERS_TOLERANCE && low <= 0;

/** The pressed-hands and finger parts of a report line: those over their tolerance (`over`), and the rest. */
export function handParts({palms = null, fingers = null, low = 0}, word) {
  const parts = [];
  if (palms !== null) parts.push({text: `palms ${palms.toFixed(0)}°`, over: palms > PALMS_TOLERANCE});
  if (fingers !== null) parts.push({text: `fingers ${fingers.toFixed(0)}° from ${word}`, over: fingers > FINGERS_TOLERANCE});
  if (low > 0) parts.push({text: `wrists ${low.toFixed(1)} cm below the elbows`, over: true});
  return parts;
}
