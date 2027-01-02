// How far each elbow of a skinned figure may bend before its forearm goes into its own upper arm (978-R7-03). The fold
// grows with the bend and with the forearm's twist, and differs from body to body (a thick arm folds sooner), so each
// body's room is read once with the judge's own elbow crease (skin-report.js), the arm held out to the side, at a few
// twists; a hand is then laid, and a pose solved, with the elbow no more bent than that. Nothing here is a rule of its
// own: the room is where the one limit is met, less a little to spare.
import {elbowCrease} from './skin-report.js';
import {LIMIT} from './skin-distance.js';

const ROOM = LIMIT - 0.002;           // metres: the fold an elbow's room allows (the limit, 2 mm to spare)
const TWISTS = [0, 45, 85];           // degrees of forearm twist the room is read at (the rig's twist runs to 85 either way)
const LEAST = 60, MOST = 155;         // degrees of bend: the room is looked for between these (the rig's hinge ends at 155)
const HALVINGS = 5;                   // bisection steps (95 degrees to 3)
const OUT = {L: [0, 0, 80], R: [0, 0, -80]};   // the shoulder as the room is read: the arm out to the side, clear of the trunk
const ROOMS = new WeakMap();          // rig → side → [bend allowed at each of TWISTS]

/** The most an elbow may bend at each of TWISTS, degrees (MOST where it never folds, 0 where the twist folds it at any bend): read once per rig and side, with the
 * figure posed plainly for the read and put back as it was. null for a body without skin. */
function roomsOf(world, index, side) {
  const rig = world.rigs[index], mine = ROOMS.get(rig) ?? ROOMS.set(rig, {}).get(rig);
  if (side in mine) return mine[side];
  if (elbowCrease(rig, side) === null) return (mine[side] = null);   // no skin, no fold: nothing posed to find it out
  const entry = world.state.figures[index], saved = entry.joints, ref = {kind: 'figure', index}, mirror = side === 'L' ? 1 : -1;
  const depthAt = (bend, twist) => {
    entry.joints = {['shoulder' + side]: OUT[side], ['elbow' + side]: [-bend, twist * mirror, 0]};
    world.refresh(ref);
    return elbowCrease(rig, side);
  };
  const rooms = TWISTS.map(twist => {
    let low = LEAST, high = MOST;
    if (depthAt(high, twist) <= ROOM) return MOST;
    if (depthAt(low, twist) > ROOM) return 0;   // the twist alone folds it (a right forearm turned 85 degrees): no bend is clear
    for (let step = 0; step < HALVINGS; step++) { const mid = (low + high) / 2; if (depthAt(mid, twist) <= ROOM) low = mid; else high = mid; }
    return low;
  });
  entry.joints = saved;
  world.refresh(ref);
  mine[side] = rooms;
  return rooms;
}

/** The most one elbow ('L' or 'R') of a figure may bend at a forearm twist (degrees, the twist as the rig writes it), by the
 * body's room read between TWISTS; Infinity for a body without skin (no fold to keep). */
export function elbowRoom(world, index, side, twist) {
  const rooms = roomsOf(world, index, side);
  if (!rooms) return Infinity;
  const turn = Math.min(TWISTS.at(-1), Math.abs(twist));
  const k = Math.max(0, TWISTS.findIndex((each, n) => turn <= TWISTS[n + 1] || n === TWISTS.length - 2));
  const share = (turn - TWISTS[k]) / (TWISTS[k + 1] - TWISTS[k]);
  return rooms[k] + (rooms[k + 1] - rooms[k]) * share;
}

/** How many degrees one elbow of a figure is bent past its room now (0 when within it). */
export function elbowPast(world, index, side) {
  const [bend, twist] = world.state.figures[index].joints?.['elbow' + side] ?? [0, 0];
  return Math.max(0, -bend - elbowRoom(world, index, side, twist));
}
