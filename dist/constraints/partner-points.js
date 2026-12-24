// Partner points (B-32): the places one body touches another in a kiss, an embrace or a carry: `lips`, `leftCheek`,
// `rightCheek`, `nape`, `leftWaist`, `rightWaist`, `lowerBack`, `buttocks`, `leftThigh`, `rightThigh` (and `nose`, which
// the kiss keeps clear). On a skinned body each is measured on the skin like the hand points (B-27): the skin the named
// bones own is read in a joint's own frame, and the point is the middle of the few vertices farthest out along a ray
// from inside the body (the waist's side, the back of the neck), or found from the nose (the lips: the most forward skin
// a little below the nose tip). The vertices are picked once per body and then followed as the body is posed, so the
// point stays on the same skin. A body without skin (the mannequin, the Angel) uses its joint plus an offset
// (figure-points.js FIGURE_POINTS). No imports but three.js: points.js asks this module, never the other way round.
import * as T from '../vendor/three.module.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const KEEP = 8;   // vertices averaged for one point
const TRUNK = ['Pelvis', 'Spine', 'Chest'];   // a waist's skin may hang on any of them

/** Each ray-found point: the bones whose skin it lies on, the joint whose frame gives the ray's direction, the ray's
 * start (between two joints, a share of the way), its direction in that frame, and how far from the ray a vertex may lie
 * (metres). Left and right are the figure's own: +x is its left. */
const RAYS = Object.freeze({
  nape: {bones: ['Neck'], frame: 'neck', from: ['neck', 'head', 0.45], way: [0, 0, -1], radius: 0.025},
  leftWaist: {bones: TRUNK, frame: 'spine', from: ['spine', 'chest', 0.4], way: [1, 0, 0], radius: 0.03},
  rightWaist: {bones: TRUNK, frame: 'spine', from: ['spine', 'chest', 0.4], way: [-1, 0, 0], radius: 0.03},
  lowerBack: {bones: TRUNK, frame: 'spine', from: ['spine', 'chest', 0.3], way: [0, 0, -1], radius: 0.03},
  buttocks: {bones: ['Pelvis', 'Thigh.L', 'Thigh.R'], frame: 'root', from: ['hipL', 'hipR', 0.5], way: [0, 0, -1], radius: 0.05},
  leftThigh: {bones: ['Thigh.L'], frame: 'hipL', from: ['hipL', 'kneeL', 0.45], way: [0, 0, 1], radius: 0.03},
  rightThigh: {bones: ['Thigh.R'], frame: 'hipR', from: ['hipR', 'kneeR', 0.45], way: [0, 0, 1], radius: 0.03},
});

/** The face points, found from the nose tip in the head's frame: [vertical band below the nose (m), forward band behind
 * it (m), which way is outward]. */
const FACE = Object.freeze({
  nose: null,
  lips: {below: [0.015, 0.05], behind: [-0.01, 0.04], out: [0, 0, 1], middle: 0.015},
  leftCheek: {below: [0.005, 0.035], behind: [0.035, 0.09], out: [1, 0, 0]},
  rightCheek: {below: [0.005, 0.035], behind: [0.035, 0.09], out: [-1, 0, 0]},
});

/** Every point this module measures. */
export const PARTNER_POINT_NAMES = Object.freeze([...Object.keys(FACE), ...Object.keys(RAYS)]);

/** A rig's skinned body mesh, or null. */
function skinOf(rig) {
  if (rig.partnerSkin !== undefined) return rig.partnerSkin;
  let found = null;
  rig.actor.traverse(node => { if (!found && node.isSkinnedMesh && node.name === 'Skin') found = node; });
  return rig.partnerSkin = found;
}

const NAMED = /^(Pelvis|Spine|Chest|Neck|Head|Clavicle|UpperArm|Forearm|Hand|Thigh|Shin|Foot)(2)?(\.[LR])?$/;

/** The named bones with every unnamed bone under them (Conan's spine_02 under his Spine), stopping at a named one. */
function boneSet(bones, names) {
  const wanted = new Set(), add = bone => {
    wanted.add(bones.indexOf(bone));
    bone.children.forEach(child => child.isBone && !NAMED.test(child.name) && add(child));
  };
  names.forEach(name => { const bone = bones.find(each => each.name === name); if (bone) add(bone); });
  return wanted;
}

/** The skin vertices whose heaviest bone is one of the named bones (or an unnamed bone under one). */
function ownedBy(mesh, names) {
  const wanted = boneSet(mesh.skeleton.bones, names);
  const {skinIndex, skinWeight} = mesh.geometry.attributes, picked = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    if (wanted.has(skinIndex.getComponent(i, best))) picked.push(i);
  }
  return picked;
}

/** Vertices in a joint's own frame about an origin: [{i, at}] with `at` turned into the frame (metres, unscaled). */
function inFrame(rig, mesh, list, frame, origin) {
  const back = rig.joints[frame].getWorldQuaternion(new T.Quaternion()).invert();
  return list.map(i => ({i, at: mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld).sub(origin).applyQuaternion(back)}));
}

/** The KEEP vertices farthest along `way` among those within `radius` of the ray (or all, with no radius). */
const farthest = (local, way, radius = Infinity) => local
  .filter(({at}) => at.dot(way) > 0 && at.clone().sub(way.clone().multiplyScalar(at.dot(way))).length() <= radius)
  .sort((p, q) => q.at.dot(way) - p.at.dot(way)).slice(0, KEEP).map(({i}) => i);

/** A ray point's vertices: the skin out along its ray from between its two joints. */
function rayVertices(rig, mesh, spec) {
  const [a, b, share] = spec.from, origin = rig.keypoint(a).lerp(rig.keypoint(b), share);
  return farthest(inFrame(rig, mesh, ownedBy(mesh, spec.bones), spec.frame, origin), V(...spec.way), spec.radius);
}

/** A face point's vertices: the nose tip (the head's most forward skin near the middle), then the point's band below and
 * behind it, farthest out its way (the lips forward near the middle, a cheek to its side). */
function faceVertices(rig, mesh, name) {
  const local = inFrame(rig, mesh, ownedBy(mesh, ['Head']), 'head', rig.keypoint('head'));
  const middle = local.filter(({at}) => Math.abs(at.x) < 0.015), nose = middle.reduce((best, p) => p.at.z > best.at.z ? p : best, middle[0]);
  if (!nose) return [];
  const spec = FACE[name];
  if (!spec) return [nose.i];
  const band = local.filter(({at}) => {
    const below = nose.at.y - at.y, behind = nose.at.z - at.z;
    return below >= spec.below[0] && below <= spec.below[1] && behind >= spec.behind[0] && behind <= spec.behind[1] && (!spec.middle || Math.abs(at.x) < spec.middle);
  });
  return farthest(band, V(...spec.out));
}

/** A partner point measured on a figure's skin, in the world; null on a body without skin or without that skin. */
export function partnerPoint(rig, name) {
  if (!PARTNER_POINT_NAMES.includes(name)) return null;
  const mesh = skinOf(rig);
  if (!mesh || !rig.keypoint) return null;
  rig.actor.updateMatrixWorld(true);
  rig.partnerVertices ??= {};
  const picked = rig.partnerVertices[name] ??= RAYS[name] ? rayVertices(rig, mesh, RAYS[name]) : faceVertices(rig, mesh, name);
  if (!picked.length) return null;
  return picked.reduce((sum, i) => sum.add(mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld)), V()).divideScalar(picked.length);
}
