// Ball contact (B-37): what a search asks about two bodies, read on their ball bodies (balls.js) instead of the skin:
// how far a point is from a body, and how deep chosen balls of one body go into chosen balls of another. Fast and
// smooth enough to score many tries; the real skin (skin-distance.js) stays the judge of the result.
import {ballsOf, placeBalls} from './balls.js';

/** A figure's balls placed as it is posed now: {balls, at}. */
export function placedBalls(world, ref) {
  const figure = world.state.figures[ref.index];
  const balls = ballsOf(world.rigs[ref.index], figure, () => world.refresh({kind: 'figure', index: ref.index}));
  return {balls, at: placeBalls(balls)};
}

/** How far (metres) a point lies outside a placed body's balls (negative: inside), over the balls `keep` allows. */
export function gapTo(point, body, keep = () => true) {
  let gap = Infinity;
  body.balls.forEach((ball, b) => { if (keep(ball)) gap = Math.min(gap, point.distanceTo(body.at[b]) - ball.radius); });
  return gap;
}

/** How deep (metres) the balls `mineKeep` allows of one placed body go into the balls `theirsKeep` allows of another:
 * the deepest overlap, and the deepest per segment of the other body ({depth, bySegment: Map}). */
export function ballOverlap(mine, theirs, mineKeep = () => true, theirsKeep = () => true) {
  let depth = 0;
  const bySegment = new Map();
  mine.balls.forEach((ball, a) => {
    if (!mineKeep(ball)) return;
    theirs.balls.forEach((other, b) => {
      if (!theirsKeep(other)) return;
      const into = ball.radius + other.radius - mine.at[a].distanceTo(theirs.at[b]);
      if (into <= 0) return;
      depth = Math.max(depth, into);
      bySegment.set(other.segment, Math.max(bySegment.get(other.segment) ?? 0, into));
    });
  });
  return {depth, bySegment};
}
