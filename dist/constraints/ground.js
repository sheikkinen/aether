// The ground under a point (B-21): the floor at y 0, or the surface of a terrain prop (the hill) where one lies below.
// on_ground stands a figure, animal or prop on it, and its measure reads it, so a cross set on_ground over the hill
// stands on the slope and the bodies held on the cross follow it.
import * as T from '../vendor/three.module.js';
import {SCENE_PROPS} from '../scene-props.js';
import {builtOf, entityRoot} from './points.js';

const ABOVE = 60;   // metres above the floor a ray starts down from

/** The terrain props of the world (their index), the one in `skip` left out. */
function terrains(world, skip) {
  return (world.state.props ?? []).map((entry, index) => ({entry, index}))
    .filter(({entry, index}) => SCENE_PROPS[entry.model]?.terrain && !(skip?.kind === 'prop' && skip.index === index));
}

/** The ground's height under a world point: the highest terrain surface straight below it, else the floor (0). */
export function groundAt(world, point, skip = null) {
  const ray = new T.Raycaster(new T.Vector3(point.x, ABOVE, point.z), new T.Vector3(0, -1, 0));
  let top = 0;
  for (const {index} of terrains(world, skip)) {
    const prop = builtOf(world, {kind: 'prop', index});
    prop.actor.updateMatrixWorld(true);
    const hit = ray.intersectObjects(prop.meshes, false)[0];
    if (hit) top = Math.max(top, hit.point.y);
  }
  return top;
}

/** The ground under an entity: under its root (a figure's pelvis, an animal's or prop's foot point). */
export const groundUnder = (world, ref) => groundAt(world, entityRoot(world, ref), ref);
