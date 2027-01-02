// How a hand or a carried body rests on its partner (978-R5-01, R5-04), read on the real skin, the skin the judge reads:
// the hand's palm points and finger pads (contact-patches.js handPatch) against the partner's nearest skin, wherever on
// the partner that is; a carried body's supporting parts against the carrier's supporting parts. The words' measures and
// the pose solve's terms both read it, so a hand or a belly the solve calls resting is resting on the skin, not on the
// fitted balls, and a hand moved for clearance may slide along the partner instead of leaving it.
import {handPatch, skinMesh, vertexAt} from './contact-patches.js';
import {skinClearance, skinFor} from './skin-distance.js';
import {gapBetween, placedBody} from './body-overlap.js';
import {skinSegment} from './overlap.js';
import {drawnVertices} from '../characters.js';
import * as T from '../vendor/three.module.js';

const MM_PER_METRE = 1000;
const READ = 0.08;          // metres: how far out a point reads the partner's skin exactly
const PART_SAMPLES = 64;    // skin points read for a supporting part, spread over it
const HAND_SAMPLES = 24;    // skin points of a whole hand, its thumb and fingers among them, read for how deep it is in the partner

/** A world point's clearance to a body's skin within READ ({depth, segment}, positive inside, or null); with `only` (a
 * Set or list of segments) the distance to that skin alone, inside only when the whole skin's nearest face says so: one
 * segment's skin is open at its seams, and a point off it at a slant reads inside its edge (978-R5-01: palms 15 to 44 mm
 * off and a cradled back 38 mm off its forearm read as resting). */
export function onlyClearance(skin, point, only) {
  const whole = skinClearance(skin, point, READ), listed = only && new Set(only);
  if (!only || (whole && whole.depth > 0 && listed.has(whole.segment))) return whole;   // inside another part is not on these (978-R6-04: a
  // cradled chest a hair inside his chest read resting on his forearm, 48 mm away)
  const reads = [...listed].map(segment => skinClearance(skin, point, READ, segment)).filter(Boolean);
  const nearest = reads.reduce((best, each) => (!best || Math.abs(each.depth) < Math.abs(best.depth) ? each : best), null);
  return nearest && {...nearest, depth: -Math.abs(nearest.depth)};
}

/** How far a world point is off a body's skin, mm (negative: inside), read within READ; with `only` (a Set of segments),
 * that skin alone (onlyClearance). The nearest skin's face says inside or out, which deep in a body can face the wrong way (an open
 * part's far side); so with the body's placed balls (of `only`'s segments), a point inside a ball, which lies inside the
 * skin, reads at least that deep, and a point past READ reads its distance to the balls, so a far point still feels the
 * way back. */
export function skinGap(world, index, point, body = null, only = null) {
  const skin = skinFor(world.rigs[index]), found = onlyClearance(skin, point, only);
  const gap = found ? -found.depth * MM_PER_METRE : READ * MM_PER_METRE;
  if (!body) return gap;
  let deepest = -Infinity;
  body.balls.forEach((ball, k) => { if (!only || only.has(ball.segment)) deepest = Math.max(deepest, ball.radius - body.at[k].distanceTo(point)); });
  if (deepest > 0) return Math.min(gap, -deepest * MM_PER_METRE);
  return found ? gap : Math.max(gap, -deepest * MM_PER_METRE);
}

/** How a figure's hand ('L' or 'R') rests on another figure now, mm: its nearest palm point's gap to the partner's skin
 * of `segments` (the parts its word lays it on: an embrace's trunk, a neck; all of it when null) (`palm`), its nearest
 * finger pad's (`fingers`) and how deep its deepest point (of those and its spread skin points, the thumb's too) is in any of the partner's skin (`depth`); null for a body
 * without a skinned hand. `body`: the partner's placed balls, when the caller holds them. */
export function handRest(world, index, side, on, segments = null, body = placedBody(world, on)) {
  const patch = handPatch(world.rigs[index], side);
  if (!patch) return null;
  const mesh = skinMesh(world.rigs[index]), points = [...patch.palm, ...patch.fingers].map(i => vertexAt(mesh, i));
  const onParts = points.map(p => skinGap(world, on, p, body, segments));
  const whole = partSamples(world.rigs[index], mesh, ['hand' + side], HAND_SAMPLES).map(i => vertexAt(mesh, i));   // 978-R6-01: the thumb too
  const anywhere = [...points, ...whole].map(p => skinGap(world, on, p, body));
  const palm = onParts.slice(0, patch.palm.length), fingers = onParts.slice(patch.palm.length);
  return {palm: Math.min(...palm), fingers: fingers.length ? Math.min(...fingers) : Math.min(...palm), depth: -Math.min(...anywhere)};
}

/** Up to `most` (PART_SAMPLES) of a skinned body's vertices on `parts` (segments), spread over them in the skin's bind shape, so
 * the same in any pose (978-R6-04: spread over the pose they were first read in, a reopened scene read other points);
 * kept on the rig (vertices, so they follow the pose). */
function partSamples(rig, mesh, parts, most = PART_SAMPLES) {
  const key = [...parts].sort().join(' ') + ' ' + most, kept = (rig.partSamples ??= {});
  if (kept[key]) return kept[key];
  const bind = mesh.geometry.attributes.position, at = i => new T.Vector3().fromBufferAttribute(bind, i);
  const pool = drawnVertices(mesh.geometry).filter(i => parts.includes(skinSegment(mesh, i)));
  if (pool.length <= most) return kept[key] = pool;
  const taken = [pool[0]], far = pool.map(i => at(i).distanceTo(at(pool[0])));
  while (taken.length < most) {
    let pick = 0;
    for (let n = 1; n < pool.length; n++) if (far[n] > far[pick]) pick = n;
    taken.push(pool[pick]);
    pool.forEach((i, n) => { far[n] = Math.min(far[n], at(i).distanceTo(at(pool[pick]))); });
  }
  return kept[key] = taken;
}

/** How far a body's supporting parts are off another body's supporting parts now, mm (negative: pressed in), on the skin:
 * the nearest of the parts' spread points to the other's parts' skin; past READ, or on a body without skin, the ball gap.
 * With `near` ({points, within}), only the parts' points that near one of those points count (978-R8-05: the knees, not the
 * upper thigh). */
export function partRest(world, index, parts, on, onParts, near = null) {
  const mesh = skinMesh(world.rigs[index]), skin = skinFor(world.rigs[on]);
  if (mesh && skinMesh(world.rigs[on])) {
    let best = Infinity;
    for (const i of partSamples(world.rigs[index], mesh, parts)) {
      const at = vertexAt(mesh, i);
      if (near && !near.points.some(point => point.distanceTo(at) <= near.within)) continue;
      const found = onlyClearance(skin, at, onParts);
      if (found) best = Math.min(best, -found.depth * MM_PER_METRE);
    }
    if (Number.isFinite(best)) return best;
  }
  return gapBetween(placedBody(world, index), placedBody(world, on), ball => parts.includes(ball.segment), ball => onParts.includes(ball.segment)) * MM_PER_METRE;
}

/** How deep a figure's arm ('L' or 'R': its upper arm, forearm and hand) goes into another figure's skin now, mm
 * (negative: its nearest gap), read at its spread skin points; null for a body without skin. */
export function armPress(world, index, side, on, body = placedBody(world, on)) {
  const mesh = skinMesh(world.rigs[index]);
  if (!mesh || !skinMesh(world.rigs[on])) return null;
  const points = partSamples(world.rigs[index], mesh, ['upperArm', 'forearm', 'hand'].map(part => part + side));
  return -Math.min(...points.map(i => skinGap(world, on, vertexAt(mesh, i), body)));
}
