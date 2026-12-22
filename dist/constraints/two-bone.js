// Two-bone inverse kinematics (B-18): the closed-form solve for a limb of two segments joined by a hinge (shoulder,
// elbow, hand; hip, knee, foot). Pure geometry on three.js vectors, so it is the same in the studio, the headless
// render and the tests. The hinge turns about its own X axis, as Aether's elbows and knees do.
import * as T from '../vendor/three.module.js';

const X = new T.Vector3(1, 0, 0);

/** The end of a limb in its root joint's frame: u (root to hinge) plus f (hinge to end, in the hinge's frame) turned by
 * the hinge angle theta (radians) about X. */
export function limbEnd(u, f, theta) {
  return u.clone().add(f.clone().applyAxisAngle(X, theta));
}

/** The hinge angles, within [lo, hi] radians, that put the limb's end at distance d from its root, nearest `prefer`
 * first; when d cannot be met, the bound (or turning point) that comes closest. */
export function hingeAngle(u, f, d, [lo, hi], prefer = 0) {
  // |u + Rx(theta) f|^2 = |u|^2 + |f|^2 + 2 (ux fx + A cos(theta) + B sin(theta))
  const a = u.y * f.y + u.z * f.z, b = u.z * f.y - u.y * f.z;
  const k = (d * d - u.lengthSq() - f.lengthSq()) / 2 - u.x * f.x, r = Math.hypot(a, b), phi = Math.atan2(b, a);
  const spread = r < 1e-9 ? 0 : Math.acos(Math.max(-1, Math.min(1, k / r)));
  const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  const candidates = [wrap(phi + spread), wrap(phi - spread), lo, hi].filter(angle => angle >= lo - 1e-9 && angle <= hi + 1e-9);
  const miss = angle => Math.abs(limbEnd(u, f, angle).length() - d);
  return candidates.reduce((best, angle) => {
    const better = miss(angle) < miss(best) - 1e-9 || (Math.abs(miss(angle) - miss(best)) <= 1e-9 && Math.abs(angle - prefer) < Math.abs(best - prefer));
    return better ? angle : best;
  });
}

/** The root joint's local turn that points `end` (root to limb end, in the root's own frame) along `toward` (in the
 * parent's frame), rolled about that line so that `middle` (the hinge, in the root's frame) leans toward `pole`. */
export function aimTurn(end, toward, middle, pole) {
  const axis = toward.clone().normalize(), swing = new T.Quaternion().setFromUnitVectors(end.clone().normalize(), axis);
  const flat = v => v.clone().sub(axis.clone().multiplyScalar(v.dot(axis)));
  const lean = flat(middle.clone().applyQuaternion(swing)), want = flat(pole);
  if (lean.lengthSq() < 1e-12 || want.lengthSq() < 1e-12) return swing;
  const roll = Math.atan2(axis.dot(lean.clone().cross(want)), lean.dot(want));
  return new T.Quaternion().setFromAxisAngle(axis, roll).multiply(swing);
}
