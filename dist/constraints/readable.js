// Readable at this shot (B-21): a look_at or a pose quality can be met and still not show. While a scene is solved, the
// landmarks each one moves are kept before and after it (the face for a look; the head, chest, pelvis and knees for a
// quality); once a `camera.shot` (B-19) has framed the solved scene, each is projected through the scene camera at the
// output size, and the report warns when the largest move is under a share of the frame height. A warning, not a miss.
import {sceneCamera} from '../build-scene.js';
import {builtOf, figurePoint} from './points.js';
import {QUALITIES} from './qualities.js';
import {SHOT_SIZES} from '../camera/shots.js';

export const READABLE = 0.015;   // the least visible move, as a share of the frame's height
const LOOKS = ['face'];
const BODY = ['head', 'chest', 'pelvis', 'leftKnee', 'rightKnee'];

/** Whether a constraint is one whose effect should show: a figure's look_at or pose quality. */
export const watched = c => c.who?.kind === 'figure' && (c.kind === 'look_at' || QUALITIES.includes(c.kind));

/** The world landmarks a watched constraint moves, as its figure stands now. */
export function landmarks(world, c) {
  const rig = builtOf(world, c.who);
  return (c.kind === 'look_at' ? LOOKS : BODY).map(point => figurePoint(rig, point));
}

/** The words a warning uses for a constraint: what changes. */
const changeOf = c => c.kind === 'look_at' ? 'turn' : c.kind;

/** Warning lines for the moves kept by a solve ([{n, c, before, after}]), seen through the scene's solved camera; none
 * without a shot. */
export function readabilityLines(state, moves, share = READABLE) {
  if (!state.camera?.shot || !moves?.length) return [];
  const [w, h] = state.resolution, camera = sceneCamera(state.camera, w, h), least = share * h;
  const pixel = p => { const seen = p.clone().project(camera); return [(seen.x + 1) * w / 2, (1 - seen.y) * h / 2]; };
  return moves.flatMap(({c, before, after}) => {
    const moved = Math.max(...before.map((p, i) => Math.hypot(...pixel(p).map((v, k) => v - pixel(after[i])[k]))));
    if (moved >= least) return [];
    const who = state.figures[c.who.index].name, size = (SHOT_SIZES[state.camera.shot.size]?.label ?? state.camera.shot.size).toLowerCase();
    return [`readable: ${who} ${c.kind}: ${changeOf(c)} reads as ${Math.round(moved)} px at ${size} shot (under ${Math.round(least)} px); use a closer shot or a stronger ${changeOf(c)}`];
  });
}
