// Body fit and settle (B-20): gravity's rest state without physics. A figure held at two or more pins is turned to
// face out from what holds it and centred between its pins, its back just clear of the surface. Then it settles: its
// root drops to the lowest height at which every pinned, gripped and resting part can still be reached with no limb
// past 97 % of its length, which is how a body hangs below its wrists. Each limb allows a band of heights (where its
// root joint is within reach of its spot); the bands meet in closed form, so the same file gives the same body on
// every machine. `settle: false` on a figure keeps the height it was given, only moved into the band.
import * as T from '../vendor/three.module.js';
import {builtOf, facingIn, figurePoint, jointPoint} from './points.js';
import {entryOf} from './placement.js';
import {limbOf, spotsOf} from './attach.js';
import {MAX_HEIGHT, REACH} from '../scene.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const STRAIGHT = 0.97;   // the most a held limb is stretched, of its full length
const CLEAR = 0.0;      // how far the back stands off the plane of the pins, metres (the pins sit on the wrists, off the wood)
const round = n => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Every part a figure's attaches hold, with its spot: [{part, spot, how, facing}], grouped by figure index. */
export function holdsByFigure(world, list) {
  const groups = new Map();
  for (const c of list.filter(each => each.kind === 'attach')) {
    const spots = spotsOf(world, c), facing = facingIn(world, c.to);
    c.parts.forEach((part, i) => {
      if (!groups.has(part.index)) groups.set(part.index, []);
      groups.get(part.index).push({part, spot: spots[i], how: c.how, facing});
    });
  }
  return groups;
}

/** Turn a figure to face out along its pins' mean facing and centre its root between them, back clear of the surface. */
function fitBody(world, ref, pins) {
  const facing = pins.reduce((sum, pin) => sum.add(pin.facing ?? V()), V()).setY(0), entry = entryOf(world, ref);
  if (facing.lengthSq() > 1e-8) {
    facing.normalize();
    entry.joints.root = [0, round(Math.atan2(facing.x, facing.z) * 180 / Math.PI), 0];
    world.refresh(ref);
  } else facing.set(0, 0, 1).applyAxisAngle(V(0, 1, 0), entry.joints.root[1] * Math.PI / 180);
  const rig = builtOf(world, ref), root = jointPoint(rig, 'root'), back = Math.max(0, root.clone().sub(figurePoint(rig, 'back')).dot(facing));
  const centre = pins.reduce((sum, pin) => sum.add(pin.spot), V()).divideScalar(pins.length);
  const plane = Math.min(...pins.map(pin => pin.spot.dot(facing))), goal = centre.add(facing.clone().multiplyScalar(plane - centre.dot(facing) + back + CLEAR));
  entry.position = [round(clamp(entry.position[0] + goal.x - root.x, -REACH, REACH)), entry.position[1], round(clamp(entry.position[2] + goal.z - root.z, -REACH, REACH))];
  world.refresh(ref);
}

/** A limb's full length for a part: root joint to hinge to the part's point, as the figure is posed. */
function limbLength(rig, part) {
  const [root, hinge] = limbOf(part);
  return jointPoint(rig, root).distanceTo(jointPoint(rig, hinge)) + jointPoint(rig, hinge).distanceTo(figurePoint(rig, part.point));
}

/** The band of root heights [lo, hi] at which a part's limb reaches its spot: where |p + slope t - spot| <= reach. */
function band(p, slope, spot, reach, y0) {
  const d = p.clone().sub(spot), a = slope.lengthSq(), b = 2 * d.dot(slope), c = d.lengthSq() - reach * reach, disc = b * b - 4 * a * c;
  if (a < 1e-12) return c <= 0 ? [-Infinity, Infinity] : [Infinity, -Infinity];
  if (disc < 0) { const t = -b / (2 * a); return [y0 + t, y0 + t - 1e-9]; }   // out of reach at any height: the nearest, empty
  const root = Math.sqrt(disc);
  return [y0 + (-b - root) / (2 * a), y0 + (-b + root) / (2 * a)];
}

/** The root height a held figure settles to: the lowest every limb allows (or, with settle: false, its own height
 * moved into the band); when no height serves every limb, the middle of the nearest miss. */
function settledHeight(world, ref, holds, stretch = STRAIGHT) {
  const entry = entryOf(world, ref), rig = builtOf(world, ref), y0 = entry.position[1];
  const starts = holds.map(hold => jointPoint(rig, limbOf(hold.part)[0])), lengths = holds.map(hold => limbLength(rig, hold.part));
  entry.position = [entry.position[0], y0 + 0.1, entry.position[2]];
  world.refresh(ref);
  const slopes = holds.map((hold, i) => jointPoint(rig, limbOf(hold.part)[0]).sub(starts[i]).divideScalar(0.1));
  const bands = holds.map((hold, i) => band(starts[i], slopes[i], hold.spot, stretch * lengths[i], y0));
  const lo = Math.max(...bands.map(([low]) => low)), hi = Math.min(...bands.map(([, high]) => high));
  if (lo > hi) return (lo + hi) / 2;
  if (entry.settle === false) return clamp(y0, lo, hi);
  return Number.isFinite(lo) ? lo : y0;
}

/** Settle one held figure again at a limb stretch (B-21: sag straightens the held arms): its root to the lowest height
 * every limb allows; returns false when nothing holds it. */
export function resettle(world, holds, index, stretch = STRAIGHT) {
  const ref = {kind: 'figure', index};
  if (!holds?.some(hold => hold.how !== 'rest')) return false;
  const entry = entryOf(world, ref), y = settledHeight(world, ref, holds, stretch);
  entry.position = [entry.position[0], round(clamp(y, 0, MAX_HEIGHT)), entry.position[2]];
  world.refresh(ref);
  return true;
}

/** Place every figure its attaches hold: turned and centred when pinned at two or more parts, then settled. */
export function fitBodies(world, list) {
  for (const [index, holds] of holdsByFigure(world, list)) {
    const ref = {kind: 'figure', index}, pins = holds.filter(hold => hold.how === 'pin'), held = holds.filter(hold => hold.how !== 'rest');
    if (!held.length) continue;
    if (pins.length >= 2) fitBody(world, ref, pins);
    resettle(world, holds, index);
  }
}
