// Contact patches (978 round 3): the few skin vertices that make a contact, picked once from the pose a solve starts
// in and then followed as the body moves. A kiss meets on the lips' surfaces, not on one landmark with an allowance
// (R3-01: the faces met at the base of the nose with the lips 7 mm apart), with the face round each mouth kept out of
// the other; a hand rests with its palm and finger pads on the partner (978-R5-01); a standing figure's support is its
// soles' lowest points (R3-02). A body without skin has no patches: the solve then has no such term.
import * as T from '../vendor/three.module.js';
import {drawnVertices} from '../characters.js';
import {partnerPoint} from './partner-points.js';
import {palmAxes} from './points.js';

const LIP_REACH = 0.02;        // metres round the lips' landmark a lip vertex may lie
const LIP_MIDDLE = 0.008;      // metres either side of the face's middle
const LIP_SPLIT = 0.002;       // metres above or below the landmark that tell the upper lip from the lower
const LIP_KEEP = 3;            // the most forward vertices kept for each lip
const FACE_REACH = 0.045;      // metres round the lips' landmark the face guard reaches (nose, cheeks, chin)
const FACE_CLEAR = 0.006;      // metres from the lips inside which the face guard leaves the skin to the lips
const FACE_KEEP = 14;          // points the face guard keeps, spread by farthest-point sampling
const PALM_BANDS = [[0, 0.35], [0.35, 0.7], [0.7, 1.01]];   // shares along the palm's own skin from the wrist: heel, middle, knuckles
const FINGER_BAND = [0.65, 0.9];                 // shares along the whole hand: the fingers' pads
const SOLE_KEEP = 400;         // the lowest vertices of each foot kept for its support (a turned ankle brings others lowest)

/** A rig's skinned body mesh, or null. */
export function skinMesh(rig) {
  if (rig.patchSkin !== undefined) return rig.patchSkin;
  let found = null;
  rig.actor.traverse(node => { if (!found && node.isSkinnedMesh && node.name === 'Skin') found = node; });
  return rig.patchSkin = found;
}

/** A skin vertex in the world now (a new vector). */
export const vertexAt = (mesh, i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld);

/** The middle of some skin vertices in the world now (a new vector). */
export const patchMiddle = (mesh, list) => list.reduce((sum, i) => sum.add(vertexAt(mesh, i)), new T.Vector3()).divideScalar(list.length);

/** The heaviest bone of a skin vertex. */
function heaviestBone(mesh, i) {
  const {skinIndex, skinWeight} = mesh.geometry.attributes;
  let heaviest = 0;
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, heaviest)) heaviest = k;
  return mesh.skeleton.bones[skinIndex.getComponent(i, heaviest)];
}


/** The lips of a figure: its upper and lower lip, each the few most forward skin vertices by the lips' landmark,
 * in the head's frame ({upper: [i], lower: [i]}), or null on a body without skin or without lips. */
export function lipPatches(rig) {
  const mesh = skinMesh(rig), landmark = mesh && partnerPoint(rig, 'lips');
  if (!landmark) return null;
  rig.actor.updateMatrixWorld(true);
  const head = rig.joints.head.matrixWorld, toHead = head.clone().invert(), centre = landmark.clone().applyMatrix4(toHead);
  const near = drawnVertices(mesh.geometry).map(i => ({i, at: vertexAt(mesh, i).applyMatrix4(toHead)}))
    .filter(({at}) => at.distanceTo(centre) < LIP_REACH && Math.abs(at.x - centre.x) < LIP_MIDDLE);
  const forward = list => list.sort((a, b) => b.at.z - a.at.z).slice(0, LIP_KEEP).map(({i}) => i);
  const upper = forward(near.filter(({at}) => at.y > centre.y + LIP_SPLIT)), lower = forward(near.filter(({at}) => at.y < centre.y - LIP_SPLIT));
  return upper.length && lower.length ? {upper, lower} : null;
}

/** The face round a mouth that a kiss must keep out of the other face (R3-01: nose, cheeks and chin free): up to
 * FACE_KEEP forward-facing skin vertices within FACE_REACH of the lips, none within FACE_CLEAR of a lip vertex, spread
 * evenly; or null. */
export function faceGuard(rig, lips) {
  const mesh = skinMesh(rig), landmark = mesh && partnerPoint(rig, 'lips');
  if (!landmark || !lips) return null;
  rig.actor.updateMatrixWorld(true);
  const toHead = rig.joints.head.matrixWorld.clone().invert(), centre = landmark.clone().applyMatrix4(toHead);
  const lipAt = [...lips.upper, ...lips.lower].map(i => vertexAt(mesh, i).applyMatrix4(toHead));
  const near = drawnVertices(mesh.geometry).map(i => ({i, at: vertexAt(mesh, i).applyMatrix4(toHead)}))
    .filter(({at}) => at.distanceTo(centre) < FACE_REACH && at.z > centre.z - FACE_REACH / 2 && lipAt.every(lip => lip.distanceTo(at) > FACE_CLEAR));
  if (!near.length) return null;
  const kept = [near.reduce((best, each) => (each.at.z > best.at.z ? each : best))];   // the most forward first: the nose tip
  while (kept.length < FACE_KEEP && kept.length < near.length) {
    kept.push(near.reduce((best, each) => {
      const gap = Math.min(...kept.map(k => k.at.distanceTo(each.at)));
      return gap > best.gap ? {...each, gap} : best;
    }, {gap: -1}));
  }
  return kept.map(({i}) => i);
}

/** Each foot's lowest skin vertices now (its heaviest bone the foot, ball or toe), the ones a standing support rests
 * on ({L: [i], R: [i]}), or null. */
export function solePatches(rig) {
  const mesh = skinMesh(rig);
  if (!mesh) return null;
  rig.actor.updateMatrixWorld(true);
  const out = {};
  for (const side of ['L', 'R']) {
    const pattern = new RegExp(`^Foot\\.${side}$|^(ball|toe)_${side.toLowerCase()}$`, 'i');
    out[side] = drawnVertices(mesh.geometry).filter(i => pattern.test(heaviestBone(mesh, i)?.name ?? ''))
      .map(i => ({i, y: vertexAt(mesh, i).y})).sort((a, b) => a.y - b.y).slice(0, SOLE_KEEP).map(({i}) => i);
    if (!out[side].length) return null;
  }
  return out;
}

/** The lowest of some skin vertices now (a new vector). */
export function lowestOf(mesh, list) {
  let low = null;
  for (const i of list) { const at = vertexAt(mesh, i); if (!low || at.y < low.y) low = at; }
  return low;
}

/** Whether a bone is `root` or hangs under it. */
const under = (bone, root) => { for (let node = bone; node; node = node.parent) if (node === root) return true; return false; };

/** The hand's own pose ('L' or 'R'): its finger bones' turns under the wrist, rounded, as a key ('' for no hand). */
function handPose(mesh, side) {
  const hand = mesh?.skeleton.bones.find(bone => bone.name === `Hand.${side}`);
  if (!hand) return '';
  const turns = [];
  hand.traverse(bone => { if (bone !== hand) turns.push(...bone.quaternion.toArray().map(q => q.toFixed(4))); });
  return turns.join(',');
}

/** One hand's resting patch ('L' or 'R'): its palm points (the heel and the middle, each side of the hand) and its
 * finger pads, each the vertex farthest out along the palm's normal in its cell ({palm: [i], fingers: [i]}), or null.
 * Kept on the rig per hand pose: the patch is a function of the hand's own pose only, so a reopened scene reads the
 * points the solve read (978-R6-04: kept from whatever pose first asked, a reopened b33 palm read 1.3 cm for 0.9). */
export function handPatch(rig, side) {
  const mesh = skinMesh(rig), pose = handPose(mesh, side), kept = (rig.handPatches ??= {});
  if (kept[side]?.pose === pose) return kept[side].patch;
  const patch = handPatchNow(rig, mesh, side);
  kept[side] = {pose, patch};
  return patch;
}

/** handPatch read in the hand's present pose. */
function handPatchNow(rig, mesh, side) {
  const hand = mesh?.skeleton.bones.find(bone => bone.name === `Hand.${side}`);
  if (!hand) return null;
  rig.actor.updateMatrixWorld(true);
  const toWrist = rig.joints['wrist' + side].matrixWorld.clone().invert(), {fingers, palm} = palmAxes(rig, side);
  const across = fingers.clone().cross(palm).normalize();
  const palmBone = new RegExp(`^(hand2?|metacarpal\\d+)[._]${side}$`, 'i');   // the palm's own bones, not the fingers' (978-R5-01)
  const points = drawnVertices(mesh.geometry).map(i => ({i, bone: heaviestBone(mesh, i)})).filter(p => under(p.bone, hand)).map(({i, bone}) => {
    const at = vertexAt(mesh, i).applyMatrix4(toWrist);
    return {i, palm: palmBone.test(bone.name), along: at.dot(fingers), out: at.dot(palm), side: at.dot(across)};
  });
  if (points.length < 12) return null;
  const cells = (among, bands) => {   // in each band along `among`, each half across: its point furthest out on the palm side
    const low = Math.min(...among.map(p => p.along)), high = Math.max(...among.map(p => p.along)), middle = among.reduce((sum, p) => sum + p.side, 0) / among.length;
    return bands.flatMap(([from, to]) => [-1, 1].map(half => among.filter(p => {
      const share = (p.along - low) / (high - low);
      return share >= from && share < to && (half < 0 ? p.side < middle : p.side >= middle);
    }).reduce((best, p) => (!best || p.out > best.out ? p : best), null)?.i)).filter(i => i !== undefined);
  };
  const palmOnly = points.filter(p => p.palm), palmPoints = palmOnly.length >= 6 ? cells(palmOnly, PALM_BANDS) : [];
  const fingerPoints = cells(points, [FINGER_BAND]);
  return palmPoints.length >= 2 ? {palm: palmPoints, fingers: fingerPoints} : null;
}
