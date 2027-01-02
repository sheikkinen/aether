// How far each elbow of a skinned figure may bend before its forearm and upper arm go into each other (978-R7-03, R8-03).
// The fold grows with the bend and with the forearm's twist, one way of twist sooner than the other, and differs from body to
// body (a thick arm folds sooner), so each body's room is read once with the judge's own elbow crease (skin-report.js, both
// ways), the arm held out to the side, at a few signed twists. The shoulder as posed changes it too (a raised, turned-in
// upper arm folds sooner): where the judge finds an elbow folded in a solved pose, that elbow's room at that twist is
// lowered below the bend it had, for the rest of the solve (tightenRooms). Nothing here is a rule of its own: the room is
// where the one limit is met, less a little to spare.
import {elbowCrease} from './skin-report.js';
import {LIMIT} from './skin-distance.js';

const ROOM = LIMIT - 0.002;               // metres: the fold an elbow's room allows (the limit, 2 mm to spare)
const TWISTS = [-85, -45, 0, 45, 85];     // degrees of forearm twist, as the rig writes it, the room is read at (the rig's twist runs to 85 either way)
const LEAST = 60, MOST = 155;             // degrees of bend: the room is looked for between these (the rig's hinge ends at 155)
const HALVINGS = 5;                       // bisection steps (95 degrees to 3)
const OUT = {L: [0, 0, 80], R: [0, 0, -80]};   // the shoulder as the room is read: the arm out to the side, clear of the trunk
const ROOMS = new WeakMap();              // rig → side → [bend allowed at each of TWISTS]
const CUT_STEP = 8;                       // degrees: a room lowered by the judge sits this far below the bend found folded
const CUT_SPAN = 20;                      // degrees of twist either side of it the lowered room holds for

/** The most an elbow may bend at each of TWISTS, degrees (MOST where it never folds, 0 where the twist folds it at any bend): read once per rig and side, with the
 * figure posed plainly for the read and put back as it was. null for a body without skin. */
function roomsOf(world, index, side) {
  const rig = world.rigs[index], mine = ROOMS.get(rig) ?? ROOMS.set(rig, {}).get(rig);
  if (side in mine) return mine[side];
  if (elbowCrease(rig, side) === null) return (mine[side] = null);   // no skin, no fold: nothing posed to find it out
  const entry = world.state.figures[index], saved = entry.joints, ref = {kind: 'figure', index};
  const depthAt = (bend, twist) => {
    entry.joints = {['shoulder' + side]: OUT[side], ['elbow' + side]: [-bend, twist, 0]};
    world.refresh(ref);
    return elbowCrease(rig, side);
  };
  const rooms = TWISTS.map(twist => {
    let low = LEAST, high = MOST;
    if (depthAt(high, twist) <= ROOM) return MOST;
    if (depthAt(low, twist) > ROOM) return 0;   // the twist alone folds it (a forearm turned 85 degrees): no bend is clear
    for (let step = 0; step < HALVINGS; step++) { const mid = (low + high) / 2; if (depthAt(mid, twist) <= ROOM) low = mid; else high = mid; }
    return low;
  });
  entry.joints = saved;
  world.refresh(ref);
  mine[side] = rooms;
  return rooms;
}

/** The room read at a signed twist, between the two TWISTS round it. */
function tableRoom(rooms, twist) {
  const turn = Math.max(TWISTS[0], Math.min(TWISTS.at(-1), twist));
  const k = Math.min(TWISTS.length - 2, Math.max(0, TWISTS.findIndex((each, n) => turn <= TWISTS[n + 1])));
  const share = (turn - TWISTS[k]) / (TWISTS[k + 1] - TWISTS[k]);
  return rooms[k] + (rooms[k + 1] - rooms[k]) * share;
}

/** The most one elbow ('L' or 'R') of a figure may bend at a forearm twist (degrees, the twist as the rig writes it): the
 * body's room read between TWISTS, or lower where the judge found it folded near that twist this solve; Infinity for a
 * body without skin (no fold to keep). */
export function elbowRoom(world, index, side, twist) {
  const rooms = roomsOf(world, index, side);
  if (!rooms) return Infinity;
  const cuts = world.elbowCuts?.get(`${index}${side}`) ?? [];
  return Math.min(tableRoom(rooms, twist), ...cuts.filter(cut => Math.abs(cut.twist - twist) <= CUT_SPAN).map(cut => cut.bend));
}

/** How many degrees one elbow of a figure is bent past its room now (0 when within it). */
export function elbowPast(world, index, side) {
  const [bend, twist] = world.state.figures[index].joints?.['elbow' + side] ?? [0, 0];
  return Math.max(0, -bend - elbowRoom(world, index, side, twist));
}

/** Lower the room of each elbow the judge found folded (`faults`, skinLines' own faults of the elbow crease) of the moved
 * `figures` below its bend now, at its twist, for the rest of this solve (978-R8-03: the room read with the arm out to the side
 * allowed a raised arm's 6 mm fold). Returns how many rooms were lowered. */
export function tightenRooms(world, faults, figures) {
  world.elbowCuts ??= new Map();
  const folded = new Set(faults.filter(fault => fault.own && fault.crease === 'elbow' && figures.includes(fault.figures[0])).map(fault => `${fault.figures[0]}${fault.part.slice(-1)}`));
  for (const key of folded) {
    const index = Number(key.slice(0, -1)), side = key.slice(-1), [bend, twist] = world.state.figures[index].joints?.['elbow' + side] ?? [0, 0];
    world.elbowCuts.set(key, [...(world.elbowCuts.get(key) ?? []), {twist, bend: Math.max(0, -bend - CUT_STEP)}]);
  }
  return folded.size;
}
