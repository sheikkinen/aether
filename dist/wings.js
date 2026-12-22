// The feathered wings (moved out of rig.js, 2026-12-21, so the Angel and the wings prop draw the same pair): one wing's
// feathers in its joint's frame, in four rows fanning from a common root at the shoulder blade, at the Angel's size.
import * as T from './vendor/three.module.js';

const shade = (color, metalness, roughness) => new T.MeshStandardMaterial({color, metalness, roughness});
const FEATHER = shade(0xd9e1e6, 0.05, 0.67), FEATHER_DARK = shade(0x9caab5, 0.03, 0.75), IVORY = shade(0xd6d0c3, 0.05, 0.79);
const FEATHER_SHAPE = new T.SphereGeometry(1, 12, 8);
const V = (x, y, z) => new T.Vector3(x, y, z);

/** Add one feather to `wing`: an ellipsoid w wide and th thick, laid from point a to point b. */
function feather(wing, a, b, w, th, material) {
  const start = V(...a), end = V(...b), along = end.clone().sub(start);
  const mesh = new T.Mesh(FEATHER_SHAPE, material);
  mesh.scale.set(w, along.length() / 2, th);
  mesh.position.copy(start).lerp(end, 0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), along.normalize());
  wing.add(mesh);
  return mesh;
}

/** Add one wing's feathers to `wing` (a joint or a group at the wing's root); side is 1 for the left, -1 for the right. */
export function addWingFeathers(wing, side) {
  const s = side;
  feather(wing, [0, 0, 0], [s * 0.52, 0.24, -0.12], 0.15, 0.095, FEATHER_DARK);
  feather(wing, [s * 0.22, 0.12, -0.07], [s * 0.88, 0.39, -0.18], 0.16, 0.085, FEATHER);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    feather(wing, [s * (0.15 + 0.69 * t), 0.02 + 0.34 * t, -0.09], [s * (0.42 + 0.99 * t), -0.67 + 1.02 * t, -0.15 - 0.10 * t],
      0.066 + 0.018 * t, 0.036, i % 3 === 0 ? FEATHER_DARK : FEATHER);
  }
  for (let i = 0; i < 11; i++) { const t = i / 10; feather(wing, [s * (0.035 + 0.64 * t), 0.025 + 0.29 * t, 0.015], [s * (0.25 + 0.83 * t), -0.35 + 0.72 * t, -0.055], 0.067, 0.048, FEATHER); }
  for (let i = 0; i < 8; i++) { const t = i / 7; feather(wing, [s * (0.02 + 0.48 * t), 0.055 + 0.20 * t, 0.045], [s * (0.18 + 0.62 * t), -0.15 + 0.43 * t, 0.012], 0.067, 0.04, IVORY); }
  return wing;
}

/** Where a wing's root sits on the Angel, in its chest joint's frame: 14 cm out, 13 cm back, near the shoulder top. */
export const WING_ROOT = [0.14, 0.12, -0.13];

const SHOULDER_DROP = 0.1, SHOULDER_SHARE = 0.12;    // the root 10 cm below the shoulder joints and 0.12 of their width out: the feathers taper to it, so the wing shows from the shoulder blade
const ANGEL_SHOULDER = 0.218;                          // the Angel's shoulder joint out from its middle: the wings' own size
const BAND = 0.03;                                     // half the height and width of the patch of back searched, at the Angel's size

/** Where a skinned body's left wing root sits in its chest joint's frame (Angel-sized units; the right mirrors it),
 * found once and kept: below and inside the shoulders, on the surface of the back there. The body's own bones
 * (`rig.keypoint`) give the shoulders; the posed skin gives the back. Also keeps `rig.wingFit`, the body's shoulder
 * width against the Angel's, so narrower shoulders carry smaller wings. */
export function bodyWingRoot(rig) {
  if (rig.wingRoot) return rig.wingRoot;
  rig.actor.updateMatrixWorld(true);
  const chestJoint = rig.joints.chest, size = chestJoint.getWorldScale(new T.Vector3()).x;
  const toChest = chestJoint.getWorldQuaternion(new T.Quaternion()).invert(), chest = rig.keypoint('chest');
  const local = point => point.sub(chest).applyQuaternion(toChest).divideScalar(size);
  const shoulder = local(rig.keypoint('shoulderL'));
  const x = SHOULDER_SHARE * Math.abs(shoulder.x), y = shoulder.y - SHOULDER_DROP;
  let back = Infinity;
  const point = new T.Vector3();
  rig.actor.traverseVisible(node => {
    if (!node.isSkinnedMesh) return;
    for (let i = 0; i < node.geometry.attributes.position.count; i++) {
      const at = local(node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld));
      if (Math.abs(at.y - y) < BAND && Math.abs(Math.abs(at.x) - x) < BAND && at.z < back) back = at.z;
    }
  });
  rig.wingRoot = [x, y, Number.isFinite(back) ? back : WING_ROOT[2]];
  rig.wingFit = Math.abs(shoulder.x) / ANGEL_SHOULDER;
  return rig.wingRoot;
}
