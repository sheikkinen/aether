// Settling a carried body (B-35): one search on the real skin, in place of the carry's own steps that slid, backed off,
// lifted and tipped it by numbers tuned to tubes. The carried figure keeps the word's pose; only where it is moves: up,
// down, along the carrier's left and front, and tipped about those two, through its pelvis. Scored by the one rule:
// each support resting on the carrier (touching, pressing no deeper than SOFT), no part of either body past SOFT in the
// other (a carry asks every part to touch), the carried feet off the floor, and as little moved as will do.
import * as T from '../vendor/three.module.js';
import {toDegrees, setJoint} from './limbs.js';
import {SEGMENT_IDS} from './overlap.js';
import {builtOf, entityBounds, jointPoint} from './points.js';
import {groundUnder} from './ground.js';
import {LIMIT as SOFT} from './skin-distance.js';   // B-35: one limit for every part
import {pressInto} from './skin-contact.js';

const ALL = new Set(SEGMENT_IDS);
const FIRST_SHIFT = 0.04, LAST_SHIFT = 0.004;   // metres: the search's first and last step
const FIRST_TIP = 8;                            // degrees: the first tip (halved with the shift)
const ROUNDS = 30;
const OFF = 0.05;                               // metres: the carried feet at least this far off the floor
const STRAY = 20;                               // cm moved that cost as much as 1 cm past the rule

/** The carried body's score as it stands now (cm²; lower is better). */
function settleScore(world, c, supportDepths, start) {
  const [carrier, carried] = [c.a, c.b].map(ref => builtOf(world, ref));
  carried.actor.updateMatrixWorld(true);
  let total = 0;
  for (const {depth} of supportDepths(world, c)) total += (Math.max(0, -depth) * 100) ** 2 + (Math.max(0, depth - SOFT) * 100) ** 2;
  const past = Math.max(pressInto(carried, carrier, ALL).depth, pressInto(carrier, carried, ALL).depth) - SOFT;
  total += (Math.max(0, past) * 100) ** 2;
  const lifted = entityBounds(world, c.b).min.y - groundUnder(world, c.b);
  total += (Math.max(0, OFF - lifted) * 100) ** 2;
  const moved = jointPoint(carried, 'root').distanceTo(start) * 100;
  return total + (moved / STRAY) ** 2;
}

/** One move of the carried figure: a shift along an axis (metres) or a tip about it through the pelvis (degrees). */
function moveCarried(world, c, {axis, shift = 0, tip = 0}) {
  const entry = world.state.figures[c.b.index], rig = builtOf(world, c.b), scale = rig.actor.scale.x;
  if (tip) {
    const pivot = jointPoint(rig, 'root'), turn = new T.Quaternion().setFromAxisAngle(axis, tip * Math.PI / 180);
    setJoint(entry, 'root', toDegrees(turn.multiply(rig.joints.root.getWorldQuaternion(new T.Quaternion()))));
    world.refresh(c.b);
    rig.actor.updateMatrixWorld(true);
    const moved = jointPoint(rig, 'root').sub(pivot);
    entry.position = [entry.position[0] - moved.x, entry.position[1] - moved.y / scale, entry.position[2] - moved.z];
  } else {
    entry.position = [entry.position[0] + axis.x * shift, entry.position[1] + axis.y * shift / scale, entry.position[2] + axis.z * shift];
  }
  world.refresh(c.b);
}

/** Settle the carried body where it rests best on the carrier: coordinate descent over the five moves, each step
 * halved when a round finds nothing better. `supportDepths` gives each support's depth (carry.js). */
export function settleCarried(world, c, axes, supportDepths) {
  const entry = world.state.figures[c.b.index], start = jointPoint(builtOf(world, c.b), 'root');
  const keep = () => ({position: entry.position.slice(), joints: structuredClone(entry.joints)});
  const back = saved => { entry.position = saved.position; entry.joints = saved.joints; world.refresh(c.b); };
  let now = settleScore(world, c, supportDepths, start), shift = FIRST_SHIFT, tip = FIRST_TIP;
  for (let round = 0; round < ROUNDS && shift >= LAST_SHIFT; round++) {
    let better = false;
    const moves = [axes.up, axes.left, axes.front].map(axis => ({axis, shift})).concat([axes.left, axes.front].map(axis => ({axis, tip})));
    for (const move of moves) for (const sign of [1, -1]) {
      const saved = keep();
      moveCarried(world, c, {axis: move.axis, shift: (move.shift ?? 0) * sign, tip: (move.tip ?? 0) * sign});
      const tried = settleScore(world, c, supportDepths, start);
      if (tried < now - 1e-6) { now = tried; better = true; break; }
      back(saved);
    }
    if (!better) { shift /= 2; tip /= 2; }
  }
  return now;
}
