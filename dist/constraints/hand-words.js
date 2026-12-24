// The words a scene says about hands and limbs (B-25, B-27, B-28), in one module that imports nothing from the other
// constraint modules but the data tables, so refs.js (what may be written), hands.js (what is done) and the checks all
// read one list and no import cycle forms.
import {HOLD_GRIPS} from '../grips.js';
import {LIMB_OF} from './figure-points.js';

export const HAND_WORDS = Object.freeze(['elbow', 'knee', 'palm']);   // the keys a reach or contact takes for its limbs
export const HOLD_WORDS = Object.freeze(Object.keys(HOLD_GRIPS));

/** A direction word as [x, y, z] in a figure's own frame: +X its left, +Y up, +Z its front; out and in by the side. */
export const WAYS = Object.freeze({out: [1, 0, 0], in: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0], forward: [0, 0, 1], back: [0, 0, -1]});
export const BEND_WORDS = Object.freeze(Object.keys(WAYS));
export const PALM_WORDS = BEND_WORDS;
export const PALM_TOLERANCE = 20;   // degrees: a palm within this of the way asked for is met
export const FINGER_WORDS = Object.freeze(['up', 'forward', 'down']);   // B-27: where a hand's fingers point (praying.js)

/** Whether a figure point is the end of an arm (a hand or wrist, whatever its name). */
export const isArmEnd = point => LIMB_OF[point]?.[0].startsWith('shoulder');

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
