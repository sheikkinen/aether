// A figure's own height (B-24): `height: <metres>` on a figure scales its body about the floor, 1.4 to 2.1 m, so "his
// head above hers" can be staged. The body's natural height is measured once per character, standing at rest; every
// constraint, the settle and sit_on already read the body's scale, so they follow.
import {characterBounds} from './characters.js';
import {jointPoint} from './constraints/points.js';

export const MIN_HEIGHT = 1.4, MAX_HEIGHT = 2.1;
const STAND_ROOT = 0.99;    // the root's height when the feet stand on the floor at rest
const HEAD_TOP = 0.232;     // the Angel's crown above her head joint, in her units: her box also holds the wings
const natural = new Map();  // character → its height in metres at rest

/** A rig's height in metres standing at rest, by its body's box (the Angel's by her head, under the wings). */
function naturalHeight(rig) {
  rig.apply({rootY: STAND_ROOT, joints: {}, halo: false});
  return rig.character === 'angel' ? jointPoint(rig, 'head').y + HEAD_TOP * rig.actor.scale.x : characterBounds(rig).max.y;
}

/** Scale a fresh rig so it stands `height` metres tall (none: its natural height); keeps the height on the rig. */
export function setFigureHeight(rig, height) {
  rig.height = height;
  if (height === undefined) return;
  const key = `${rig.character}${rig.plain ? ':plain' : ''}`;
  if (!natural.has(key)) natural.set(key, naturalHeight(rig));
  rig.actor.scale.multiplyScalar(height / natural.get(key));
}
