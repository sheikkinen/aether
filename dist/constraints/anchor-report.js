// The anchor lines of the report (brief 954): for each reach to a figure's anchor, the end actually measured, the anchor,
// how far the end is from the surface point and from where it rests, the error as a vector, all in millimetres, and met
// or missed against the reach's tolerance. Measured after solving, on the scene as posed, apart from the solver's own
// numbers. A met reach says where the hand's middle is; it does not prove fingertip contact or that nothing goes inside.
import {anchorIn, pointIn} from './points.js';
import {endPoint, toleranceOf} from './measure.js';

const MM = 1000;
const nameOf = (state, ref) => `${String(state.figures?.[ref.index]?.name ?? ref.kind).toLowerCase()}.${ref.point}`;

/** One line for each reach whose target is an anchor; none when the scene names no anchors. */
export function anchorLines(world, resolved) {
  const lines = [];
  resolved.forEach((c, i) => {
    if (c.kind !== 'reach' || !c.target.anchor) return;
    const end = endPoint(world, c.end), surface = anchorIn(world, c.target).at, rests = pointIn(world, c.target, c.offset);
    const error = rests.clone().sub(end).multiplyScalar(MM), off = error.length(), tolerance = toleranceOf(c) * 10;
    const vector = error.toArray().map(n => Math.round(n)).join(', ');
    lines.push(`anchor ${i + 1}: ${nameOf(world.state, c.end)} to ${nameOf(world.state, c.target)}: ${Math.round(end.distanceTo(surface) * MM)} mm from the surface point `
      + `(rests ${Math.round((c.target.rest ?? 0) * MM)} mm off it), ${Math.round(off)} mm from where it rests, error [${vector}] mm: ${off <= tolerance ? 'met' : 'MISSED'} (within ${tolerance} mm)`);
  });
  return lines;
}
