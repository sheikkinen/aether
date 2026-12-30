// Part axes (B-37): each body part's axis (two ends in its bone's frame) and reach (the farthest of its surface points
// from the axis), read once off the body shape (overlap.js), for fitting the ball bodies (balls.js).
import * as T from '../vendor/three.module.js';
import {bodyShape} from './overlap.js';

/** Each body part with a shape: {id, node, a, b, reach}, its ends in the frame of the bone it hangs on. */
export function partAxes(rig) {
  rig.actor.updateMatrixWorld(true);
  const shape = bodyShape(rig);
  return shape.capsules.filter(capsule => capsule.radius > 0).map(capsule => {
    const node = rig.boneOf?.[capsule.carries[0]] ?? rig.joints[capsule.carries[0]], back = node.matrixWorld.clone().invert();
    const axis = new T.Line3(capsule.a, capsule.b), own = shape.points.filter(p => p.segment === capsule.id);
    const reach = Math.max(capsule.radius, ...own.map(p => axis.closestPointToPoint(p.at, true, new T.Vector3()).distanceTo(p.at)));
    return {id: capsule.id, node, reach, a: capsule.a.clone().applyMatrix4(back), b: capsule.b.clone().applyMatrix4(back)};
  });
}
