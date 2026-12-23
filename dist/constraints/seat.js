// The seat (B-23): `sit_on: <figure>, on: <animal | prop[.point]>`. A figure sits astride a horse-like animal, its
// saddle found on the animal's back above the spine, legs spread round the barrel; or on a prop's point (its first
// `rest` point when none is named), thighs level and shins down. The figure turns to the animal's or prop's front and
// its pelvis is brought to the seat; the miss is the distance from its seat to the saddle or point.
import * as T from '../vendor/three.module.js';
import {builtOf, entityYaw, jointPoint, pointIn} from './points.js';
import {entryOf} from './placement.js';
import {MAX_HEIGHT, REACH} from '../scene.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;
const SEAT_DROP = 0.1;      // the pelvis joint stands this far above what it sits on, metres at the Angel's size
const SADDLE_SHARE = 0.1;   // the saddle's place from the chest spine bone toward the neck's root
const SADDLE_BAND = 0.12;   // skin points this far before or behind the saddle (along the spine) shape its top and width
const THIGH = 0.41;         // the thigh's length at the Angel's size
const HIP_HALF = 0.105;     // half the distance between the hip joints at the Angel's size
const round = n => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The saddle's place along an animal's back: just before its chest spine bone, a share of the way to the neck's
 * root (on the Quaternius horse 9 cm before the chest bone, behind the withers); null when the rig has neither. */
function spineMiddle(animal) {
  const [chest, neck] = ['Torso2', 'Neck1'].map(name => animal.nodes.find(node => node.name === name));
  if (!chest || !neck) return null;
  animal.actor.updateMatrixWorld(true);
  return chest.getWorldPosition(V()).lerp(neck.getWorldPosition(V()), SADDLE_SHARE);
}

/** An animal's saddle: on its back above the spine's middle, with the barrel's half width there and its facing. */
function saddleOf(world, ref) {
  const animal = builtOf(world, ref), middle = spineMiddle(animal), yaw = entityYaw(world, ref);
  if (!middle) throw Error(`sit_on: ${animal.id} has no spine to put a saddle on`);
  const forward = V(Math.sin(yaw), 0, Math.cos(yaw)), side = V(forward.z, 0, -forward.x), point = V();
  let top = middle.y, half = 0.15;
  for (const mesh of animal.meshes) {
    for (let i = 0, count = mesh.geometry.attributes.position.count; i < count; i++) {
      const p = mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).sub(middle);
      if (Math.abs(p.dot(forward)) > SADDLE_BAND) continue;
      top = Math.max(top, middle.y + p.y);
      if (p.y > -0.1) half = Math.max(half, Math.abs(p.dot(side)));   // the barrel's width at and above the spine
    }
  }
  return {at: middle.setY(top), yaw, half, astride: true};
}

/** The prop point a figure sits on: the named one, else the prop's first rest point; and the prop's facing. */
function propSeat(world, ref) {
  return {at: pointIn(world, ref), yaw: entityYaw(world, ref), half: 0, astride: false};
}

/** Where a sit_on puts its figure: {at, yaw, half (the barrel's half width), astride}. */
export function seatOf(world, c) {
  return c.on.kind === 'animal' ? saddleOf(world, c.on) : propSeat(world, c.on);
}

/** The legs of a seated figure: astride, the hips flexed and spread to clear the barrel and the knees bent down its
 * sides; on a seat, thighs level and shins hanging. */
function seatedLegs(seat, scale = 1) {
  if (!seat.astride) return {hipL: [-88, 0, 4], hipR: [-88, 0, -4], kneeL: [88, 0, 0], kneeR: [88, 0, 0]};
  const spread = clamp(Math.asin(clamp((seat.half + 0.05 - HIP_HALF * scale) / (THIGH * scale), 0, 1)) * DEG, 15, 50);   // B-24: at the body's own size
  return {hipL: [-55, 0, round(spread)], hipR: [-55, 0, round(-spread)], kneeL: [70, 0, 0], kneeR: [70, 0, 0]};
}

/** The world point a figure sits with: below its pelvis joint by the seat drop, at its own size. */
export function seatPoint(rig) {
  return jointPoint(rig, 'root').sub(V(0, SEAT_DROP * rig.actor.scale.x, 0));
}

/** Seat a figure: legs bent, turned to the seat's front, and its seat brought onto the saddle or point. */
export function sitOn(world, c) {
  const seat = seatOf(world, c), entry = entryOf(world, c.who), rig = builtOf(world, c.who), scale = rig.actor.scale.x;
  entry.joints = {...entry.joints, ...seatedLegs(seat, scale), root: [0, round(seat.yaw * DEG), 0]};
  world.refresh(c.who);
  for (let round3 = 0; round3 < 3; round3++) {   // a skinned body's pelvis is not exactly over its position: correct twice
    const off = seat.at.clone().sub(seatPoint(rig)), [x, y, z] = entry.position;
    entry.position = [round(clamp(x + off.x, -REACH, REACH)), round(clamp(y + off.y / scale, 0, MAX_HEIGHT)), round(clamp(z + off.z, -REACH, REACH))];
    world.refresh(c.who);
  }
}

/** How far a seated figure is from its seat, metres. */
export function seatMiss(world, c) {
  return seatPoint(builtOf(world, c.who)).distanceTo(seatOf(world, c).at);
}
