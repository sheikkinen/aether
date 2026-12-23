// A hand's contact points, measured (B-27 addendum): on a hand with finger bones (a skinned body's, or the B-26 hand
// prop on that wrist), found by structure from its finger chains (fingers.js fingerChains) in the posed bones and skin:
// the palm (the middle of the skin owned by the hand bone and every bone under it that is not a finger chain: Conan's
// hand bone, the Nefertitis' metacarpals), the middle fingertip, the thumb tip, the heel of the palm, the palm's normal,
// the middle finger's line and the palm's thickness. A hand without finger bones (the mannequin, the Angel) has none.
import * as T from './vendor/three.module.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** The hand that draws a figure's side: the hand prop on that wrist, else the body's own skin; null without fingers. */
function handSource(rig, side) {
  const piece = rig.propNodes?.find(each => each.hand && each.joint === 'wrist' + side);
  if (piece) return partsOf(piece.hand, piece.node.getObjectByName('Hand prop'), piece.hand.bones, piece.hand.chain);
  const own = rig.handChains?.[side];
  return own ? partsOf(own, own.mesh, own.mesh.skeleton.bones, own.chain) : null;
}

/** The skin vertices whose heaviest bone is one of `wanted` (bone indices). */
function ownedVertices(mesh, wanted) {
  const {skinIndex, skinWeight} = mesh.geometry.attributes, picked = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    if (wanted.has(skinIndex.getComponent(i, best))) picked.push(i);
  }
  return picked;
}

/** A hand's bones and the skin each point is measured on, found once and kept on `holder`. */
function partsOf(holder, mesh, bones, chain) {
  if (!mesh || !chain) return null;
  if (holder.handParts?.mesh === mesh) return holder.handParts;
  const roots = new Set([chain.thumb, ...chain.fingers].map(i => bones[i])), palm = new Set();
  const walk = bone => { palm.add(bones.indexOf(bone)); bone.children.forEach(child => child.isBone && !roots.has(child) && walk(child)); };
  walk(bones[chain.hand]);
  const middle = chain.chains[chain.fingers[2]], thumb = chain.chains[chain.thumb];
  const sign = Math.sign(chain.palm.dot(chain.normal)) || 1;   // the palm's side of the measured normal, as at rest
  const step = list => list.filter((_, k) => k % Math.max(1, Math.floor(list.length / 300)) === 0);
  return holder.handParts = {mesh, bones, chain, middle, thumb, sign, palm: step(ownedVertices(mesh, palm)),
    middleTip: ownedVertices(mesh, new Set([middle[2]])), thumbTip: ownedVertices(mesh, new Set([thumb[2]]))};
}

/** A hand's frame in the world from its posed bones, whatever its grip: `fingers` from the wrist to the knuckles (the
 * four finger roots), `normal` the palm's, square to the line across the knuckles. */
function axesOf(parts) {
  const at = i => parts.bones[i].getWorldPosition(V()), {chain} = parts;
  const knuckles = chain.fingers.reduce((sum, i) => sum.add(at(i)), V()).divideScalar(4), fingers = knuckles.sub(at(chain.hand)).normalize();
  const across = at(chain.fingers[3]).sub(at(chain.fingers[0]));
  return {normal: across.cross(fingers).normalize().multiplyScalar(parts.sign), fingers};
}

/** The world point of a finger chain's tip: its last bone's farthest skin along that bone, else the bone run on. */
function tipOf(parts, bonesOf, vertices) {
  const at = i => parts.bones[i].getWorldPosition(V()), last = at(bonesOf[2]), way = last.clone().sub(at(bonesOf[1]));
  let best = null, reach = -Infinity;
  for (const i of vertices) {
    const point = parts.mesh.getVertexPosition(i, V()).applyMatrix4(parts.mesh.matrixWorld), along = point.clone().sub(last).dot(way);
    if (along > reach) { reach = along; best = point; }
  }
  return best ?? last.add(way);
}

/** A hand's frame in the world (`normal`, `fingers` toward the knuckles; axesOf), or null for a hand without finger
 * bones: what palm and finger words turn, the same in any grip. */
export function handAxes(rig, side) {
  const parts = handSource(rig, side);
  if (!parts) return null;
  rig.actor.updateMatrixWorld(true);
  return axesOf(parts);
}

/** A hand's measured points in the world: palm, fingertips, heel, thumb, with its finger line (heel to the middle
 * fingertip: the line two hands pressed flat lay together), its palm's normal square to that line, and the palm's
 * thickness along the normal (metres), and every finger's end (`tips`); null for a hand without finger bones. */
export function handPoints(rig, side) {
  const parts = handSource(rig, side);
  if (!parts || !parts.palm.length) return null;
  rig.actor.updateMatrixWorld(true);
  const bones = axesOf(parts), skin = parts.palm.map(i => parts.mesh.getVertexPosition(i, V()).applyMatrix4(parts.mesh.matrixWorld));
  const palm = skin.reduce((sum, p) => sum.add(p), V()).divideScalar(skin.length);
  const length = parts.bones[parts.middle[0]].getWorldPosition(V()).distanceTo(parts.bones[parts.chain.hand].getWorldPosition(V()));
  const heel = palm.clone().addScaledVector(bones.fingers, -length / 2), fingertips = tipOf(parts, parts.middle, parts.middleTip);
  const fingers = fingertips.clone().sub(heel).normalize(), normal = bones.normal.clone().addScaledVector(fingers, -bones.normal.dot(fingers)).normalize();
  const depth = skin.map(p => p.dot(normal));
  const tips = parts.chain.fingers.map(root => fingerEnd(parts, parts.chain.chains[root]));   // every finger's end, as posed
  return {palm, normal, fingers, fingertips, heel, thumb: tipOf(parts, parts.thumb, parts.thumbTip), tips, thickness: Math.max(...depth) - Math.min(...depth)};
}

/** A finger's end in the world: its last bone run on by that bone's length (a pointing index reaches past the rest). */
function fingerEnd(parts, bonesOf) {
  const last = parts.bones[bonesOf[2]].getWorldPosition(V());
  return last.clone().add(last.clone().sub(parts.bones[bonesOf[1]].getWorldPosition(V())));
}

/** A hand's axes as two hands pressed flat lay them together, in its wrist joint's frame (as palmAxes gives them):
 * `fingers` from the heel to the middle fingertip, `palm` its normal; null for a hand without finger bones. */
export function pressAxes(rig, side) {
  const hand = handPoints(rig, side);
  if (!hand) return null;
  const toWrist = rig.joints['wrist' + side].getWorldQuaternion(new T.Quaternion()).invert();
  return {fingers: hand.fingers.clone().applyQuaternion(toWrist), palm: hand.normal.clone().applyQuaternion(toWrist)};
}

/** The named hand points this module measures: point name → [side, the field of handPoints]. */
export const HAND_POINTS = Object.freeze({
  leftHand: ['L', 'palm'], rightHand: ['R', 'palm'], leftFingertips: ['L', 'fingertips'], rightFingertips: ['R', 'fingertips'],
  leftHeel: ['L', 'heel'], rightHeel: ['R', 'heel'], leftThumb: ['L', 'thumb'], rightThumb: ['R', 'thumb'],
});
