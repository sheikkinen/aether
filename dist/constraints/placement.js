// Whole-entity placement for constraints (B-18): on_ground (lowest point on the floor, nothing below it), distance
// (root to root on the floor plane), left_of (as the scene camera sees it) and face (a turn about Y). A figure moves by
// its `position` and turns by its root joint; an animal or a prop by its `position` and `turn`.
import * as T from '../vendor/three.module.js';
import {entityBounds, entityRoot, entityYaw, figurePoint, pointIn} from './points.js';
import {reachWith} from './limbs.js';
import {MAX_HEIGHT, REACH} from '../scene.js';
import {groundAt, groundUnder} from './ground.js';
import {standOnSoles} from './soles.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const DEG = 180 / Math.PI;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const round = n => Math.round(n * 10000) / 10000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The scene entry of an entity reference. */
export const entryOf = (world, {kind, index}) => ({figure: world.state.figures, animal: world.state.animals, prop: world.state.props}[kind][index]);

/** Move an entity on the floor plane by dx, dz metres (kept within the scene's reach). */
export function shiftEntity(world, ref, dx, dz) {
  const entry = entryOf(world, ref);
  entry.position = [round(clamp(entry.position[0] + dx, -REACH, REACH)), entry.position[1], round(clamp(entry.position[2] + dz, -REACH, REACH))];
  world.refresh(ref);
}

/** Raise or lower an entity so its lowest point is at `floor` (the ground under it: the floor, or a hill's surface);
 * a figure's height is its root's, at its own scale. */
function settle(world, ref, floor = groundUnder(world, ref)) {
  const entry = entryOf(world, ref), lowest = entityBounds(world, ref).min.y;
  const scale = ref.kind === 'figure' ? world.rigs[ref.index].actor.scale.x : 1;
  entry.position = [entry.position[0], round(clamp(entry.position[1] - (lowest - floor) / scale, 0, MAX_HEIGHT)), entry.position[2]];
  world.refresh(ref);
}

/** Stand an entity on the floor; with feet: both, a figure's raised foot is brought down by its leg, then it settles again. */
export function placeOnGround(world, c) {
  settle(world, c.who);
  if (c.who.kind === 'figure') standOnSoles(world, c.who);   // 978 round 3: a standing figure on its soles, not its lowest vertex
  if (c.who.kind !== 'figure' || c.feet !== 'both') return;
  const rig = world.rigs[c.who.index], figure = entryOf(world, c.who);
  for (const foot of ['leftFoot', 'rightFoot']) {
    const sole = figurePoint(rig, foot);
    const ground = groundAt(world, sole, c.who);
    if (sole.y > ground + 0.005) reachWith(rig, figure, foot, sole.setY(ground), () => world.refresh(c.who));
  }
  settle(world, c.who);
  standOnSoles(world, c.who);
}

/** Whether a solve may move what a reference names: a figure or an animal; a prop or a world point stays put. */
export const movable = ref => ref.kind === 'figure' || ref.kind === 'animal';

/** Put two points (an entity's root or a named point) `metres` apart on the floor plane by moving the second's entity
 * (variant 0) or the first's (variant 1) along the line between them. */
export function placeAtDistance(world, c, variant) {
  const [anchor, moved] = variant === 0 ? [c.a, c.b] : [c.b, c.a];
  if (!movable(moved)) return;
  const from = pointIn(world, anchor), at = pointIn(world, moved), line = at.clone().sub(from).setY(0);
  if (line.lengthSq() < 1e-8) line.set(1, 0, 0);
  const goal = from.clone().add(line.normalize().multiplyScalar(c.metres));
  shiftEntity(world, moved, goal.x - at.x, goal.z - at.z);
}

/** The scene camera's right on the floor plane. */
export function cameraRight(camera) {
  const front = V(...camera.target).sub(V(...camera.position));
  const right = front.cross(V(0, 1, 0)).setY(0);
  return right.lengthSq() < 1e-12 ? V(1, 0, 0) : right.normalize();
}

/** How far the second point stands to the first's right as the camera sees it, in metres along the camera's right. */
export function leftGap(world, c) {
  return pointIn(world, c.b).sub(pointIn(world, c.a)).dot(cameraRight(world.state.camera));
}

/** Put the first entity left of the second as the camera sees it: mirror the first (variant 0) or the second (1)
 * across the other's line of sight, which keeps their distance, then widen to the gap if they still overlap. */
export function placeLeftOf(world, c, variant) {
  const right = cameraRight(world.state.camera), gap = leftGap(world, c);
  if (gap >= c.gap) return;
  const sign = variant === 0 ? -1 : 1, moved = variant === 0 ? c.a : c.b;
  if (!movable(moved)) return;
  const wanted = Math.max(-gap, c.gap), step = right.multiplyScalar(sign * (wanted - gap));
  shiftEntity(world, moved, step.x, step.z);
}

/** Turn an entity about Y so its front faces a point (its root's direction to it, on the floor plane). */
export function placeFacing(world, c) {
  const from = entityRoot(world, c.who), to = pointIn(world, c.toward, c.offset ?? [0, 0, 0]).sub(from);
  if (Math.hypot(to.x, to.z) < 1e-6) return;
  const delta = wrap(Math.atan2(to.x, to.z) - entityYaw(world, c.who)), entry = entryOf(world, c.who);
  if (c.who.kind === 'figure' && Math.abs(entry.joints.root[0]) < 1e-9 && Math.abs(entry.joints.root[2]) < 1e-9) {
    entry.joints.root = [0, round(wrap(entry.joints.root[1] / DEG + delta) * DEG), 0];   // upright: a plain turn
  } else if (c.who.kind === 'figure') {
    const root = new T.Quaternion().setFromEuler(new T.Euler(...entry.joints.root.map(angle => angle / DEG), 'XYZ'));
    const turned = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), delta).multiply(root);
    entry.joints.root = new T.Euler().setFromQuaternion(turned, 'XYZ').toArray().slice(0, 3).map(angle => round(angle * DEG));
  } else entry.turn = round(wrap(entry.turn / DEG + delta) * DEG);
  world.refresh(c.who);
}
