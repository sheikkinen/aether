// A skinned body (brief 947, 2026-12-20): a rigged mesh made in Blender (tools/export-human.py) and posed by Aether's
// own joints. Each named bone takes its joint's turn from rest, after one fixed turn that lays the bone along Aether's
// segment at rest (the model's arms hang at another angle than Aether's); its skin follows by the weights painted in
// Blender, so hips, waist and shoulders bend as one surface. Bones without a joint follow their parent;
// fingers fan out a little (FINGER_SPREAD), so a render shows five digits rather than fingers lying behind each other.
import {SECOND_SHOULDER, withSecondArms} from './second-arms.js';

/** Aether's joint for each model bone; a side's names end in .L or .R in the model and L or R in Aether. */
const BONE_JOINT = {Pelvis: 'root', Spine: 'spine', Chest: 'chest', Neck: 'neck', Head: 'head'};
const SEGMENT_END = {};   // a bone laid along its joint's segment at rest: the joint at the segment's end
for (const side of ['L', 'R']) {
  Object.assign(BONE_JOINT, {[`UpperArm.${side}`]: 'shoulder' + side, [`Forearm.${side}`]: 'elbow' + side, [`Hand.${side}`]: 'wrist' + side,
    [`Thigh.${side}`]: 'hip' + side, [`Shin.${side}`]: 'knee' + side, [`Foot.${side}`]: 'ankle' + side});
  Object.assign(BONE_JOINT, {[`UpperArm2.${side}`]: 'shoulder2' + side, [`Forearm2.${side}`]: 'elbow2' + side, [`Hand2.${side}`]: 'wrist2' + side});
  Object.assign(SEGMENT_END, {[`UpperArm2.${side}`]: 'elbow2' + side, [`Forearm2.${side}`]: 'wrist2' + side});
  Object.assign(SEGMENT_END, {[`UpperArm.${side}`]: 'elbow' + side, [`Forearm.${side}`]: 'wrist' + side,
    [`Thigh.${side}`]: 'knee' + side, [`Shin.${side}`]: 'ankle' + side});
}
const STRAIGHT_ON = {Hand: 'Forearm', Hand2: 'Forearm2'};   // a hand goes on straight from its forearm
const FINGER_SPREAD = 15, THUMB_SPREAD = 22;   // degrees each finger turns per finger away from the middle one; the thumb's

/** Each finger root's turn in the model's rest frame, fanning a hand's fingers about its palm's normal; others none. A
 * finger is a three-bone chain under a hand; the one whose root is nearest the wrist is the thumb. */
function fingerSpreads(T, bones) {
  const at = i => new T.Vector3(...bones[i].head), spreads = bones.map(() => new T.Quaternion());
  const kids = bones.map((_, i) => bones.flatMap((b, j) => b.parent === i ? [j] : []));
  const chainEnd = i => kids[i].length === 1 && kids[kids[i][0]].length === 1 && !kids[kids[kids[i][0]][0]].length;
  bones.forEach((hand, h) => {
    if (!/^Hand2?\./.test(hand.name)) return;
    const roots = [], walk = i => kids[i].forEach(k => chainEnd(k) ? roots.push(k) : walk(k));
    walk(h);
    if (roots.length !== 5) return;
    const wrist = at(h), tip = i => at(kids[kids[i][0]][0]);
    roots.sort((a, b) => at(a).distanceTo(wrist) - at(b).distanceTo(wrist));
    const [thumb, ...fingers] = roots, forward = new T.Vector3();
    fingers.forEach(i => forward.add(tip(i).sub(at(i))));
    const across = at(fingers[0]).sub(at(fingers[3])), normal = across.clone().cross(forward).normalize();
    fingers.sort((a, b) => at(a).dot(across) - at(b).dot(across));   // little finger first, index last
    const middle = fingers[2];
    const away = (i, degrees) => {   // the turn about the normal that takes finger i away from the middle finger
      const q = new T.Quaternion().setFromAxisAngle(normal, degrees * Math.PI / 180), dir = tip(i).sub(at(i)), mid = tip(middle).sub(at(middle));
      return dir.clone().applyQuaternion(q).angleTo(mid) > dir.angleTo(mid) ? q : q.invert();
    };
    fingers.forEach((i, n) => { if (i !== middle) spreads[i] = away(i, FINGER_SPREAD * Math.abs(n - 2)); });
    spreads[thumb] = away(thumb, THUMB_SPREAD);
  });
  return spreads;
}


/** A lit (Lambert) material wearing a baked skin ({width, height, data}, RGBA rows from the top) in the body's UV map, with
 * the CPU renderer's lookup of it. */
export function bakedMaterial(T, skin) {
  const {width: w, height: h, data} = skin, rows = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) rows.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);   // the texture's first row is v = 0
  const map = new T.DataTexture(rows, w, h, T.RGBAFormat);
  map.colorSpace = T.SRGBColorSpace; map.magFilter = T.LinearFilter; map.minFilter = T.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  const material = new T.MeshLambertMaterial({map});   // lit like the bare look: the baked skin holds colour only, no shading
  material.userData.paint = (geometry, corners, weights, pixels, j, mesh, camera, light = 1) => {
    const uv = geometry.attributes.uv.array;
    let u = 0, v = 0;
    corners.forEach((corner, c) => { u += uv[corner * 2] * weights[c]; v += uv[corner * 2 + 1] * weights[c]; });
    const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h))), i = (y * w + x) * 4;
    pixels[j] = Math.min(255, data[i] * light); pixels[j + 1] = Math.min(255, data[i + 1] * light); pixels[j + 2] = Math.min(255, data[i + 2] * light);
  };
  return material;
}

/** A model read from its .json text and .bin bytes (an ArrayBuffer). */
export function readModel(json, bytes) {
  const info = typeof json === 'string' ? JSON.parse(json) : json, n = info.points;
  let at = 0;
  const take = (Kind, count) => { const a = new Kind(bytes.slice(at, at + count * Kind.BYTES_PER_ELEMENT)); at += count * Kind.BYTES_PER_ELEMENT; return a; };
  const arrays = {position: take(Float32Array, n * 3), normal: take(Float32Array, n * 3), skinIndex: take(Uint16Array, n * 4),
    skinWeight: take(Float32Array, n * 4), index: take(Uint32Array, info.triangles * 3)};
  if (info.uv) arrays.uv = take(Float32Array, n * 2);
  if (at !== bytes.byteLength) throw Error(`The model's arrays (${at} bytes) do not match its .bin (${bytes.byteLength} bytes)`);
  return {bones: info.bones, arrays};
}

/** Each joint's turn and place in the actor's own frame. */
function jointFrames(T, rig) {
  rig.actor.updateMatrixWorld(true);
  const toActor = rig.actor.matrixWorld.clone().invert(), m = new T.Matrix4(), out = {};
  for (const [id, joint] of Object.entries(rig.joints)) {
    const q = new T.Quaternion(), p = new T.Vector3();
    m.multiplyMatrices(toActor, joint.matrixWorld).decompose(p, q, new T.Vector3());
    out[id] = {q, p};
  }
  return out;
}

/** The fixed rest turn of each bone: laying it along its Aether segment, or none. */
function restTurns(T, bones, rest) {
  const byName = Object.fromEntries(bones.map((b, i) => [b.name, i]));
  const head = name => new T.Vector3(...bones[byName[name]].head);
  const turns = bones.map(b => {
    const end = SEGMENT_END[b.name];
    if (!end) return new T.Quaternion();
    const next = bones.find(c => BONE_JOINT[c.name] === end);
    const from = head(next.name).sub(head(b.name)).normalize(), to = rest[end].p.clone().sub(rest[BONE_JOINT[b.name]].p).normalize();
    return new T.Quaternion().setFromUnitVectors(from, to);
  });
  bones.forEach((b, i) => { const [kind, side] = b.name.split('.'); if (STRAIGHT_ON[kind]) turns[i] = turns[byName[`${STRAIGHT_ON[kind]}.${side}`]]; });
  return turns;
}

/** Build the model's skinned mesh on a rig; returns the function that poses it after the rig's joints move. */
export function makeSkinnedBody(T, rig, model, material) {
  const rest = jointFrames(T, rig), bare = model.bones, at = name => new T.Vector3(...bare.find(b => b.name === name).head);
  const scale = rest.hipL.p.distanceTo(rest.ankleL.p) / at('Thigh.L').distanceTo(at('Foot.L'));
  const {bones: info, arrays, secondIndex} = withSecondArms(model, side => [SECOND_SHOULDER[0] * side / scale, SECOND_SHOULDER[1] / scale, SECOND_SHOULDER[2] / scale]);
  const byName = Object.fromEntries(info.map((b, i) => [b.name, i]));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(arrays.position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(arrays.normal, 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(arrays.skinIndex, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(arrays.skinWeight, 4));
  if (arrays.uv) geometry.setAttribute('uv', new T.BufferAttribute(arrays.uv, 2));
  geometry.setIndex(new T.BufferAttribute(arrays.index, 1));
  const bones = info.map(b => Object.assign(new T.Bone(), {name: b.name}));
  info.forEach((b, i) => {
    const parent = b.parent >= 0 ? info[b.parent].head : [0, 0, 0];
    bones[i].position.set(b.head[0] - parent[0], b.head[1] - parent[1], b.head[2] - parent[2]);
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  const body = new T.Group(), mesh = new T.SkinnedMesh(geometry, material);
  body.name = 'Skinned body'; mesh.name = 'Skin'; mesh.frustumCulled = false;
  body.add(bones[0], mesh);
  body.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  const arms = new T.BufferGeometry();   // the second arms: the same points, their own triangles (second-arms.js)
  for (const name of Object.keys(geometry.attributes)) arms.setAttribute(name, geometry.attributes[name]);
  arms.setIndex(new T.BufferAttribute(secondIndex, 1));
  const secondArms = new T.SkinnedMesh(arms, material);
  secondArms.name = 'Second arms'; secondArms.frustumCulled = false; secondArms.visible = false; secondArms.userData.skin = true;
  body.add(secondArms);
  secondArms.bind(mesh.skeleton, mesh.bindMatrix);
  rig.secondArms = secondArms;
  rig.actor.add(body);
  const turns = restTurns(T, info, rest), spreads = fingerSpreads(T, info);
  const head = name => new T.Vector3(...info[byName[name]].head);
  const thighs = head('Thigh.L').add(head('Thigh.R')).multiplyScalar(0.5), hips = rest.hipL.p.clone().add(rest.hipR.p).multiplyScalar(0.5);
  const pelvisFromRoot = head('Pelvis').sub(thighs).multiplyScalar(scale).add(hips).sub(rest.root.p);   // where the pelvis sits against the root joint
  body.scale.setScalar(scale);
  const fromRest = id => now => now[id].q.clone().multiply(rest[id].q.clone().invert());
  const boneOf = Object.fromEntries(Object.entries(BONE_JOINT).map(([bone, joint]) => [joint, bones[byName[bone]]]));
  // OpenPose keypoints on the skin, not on Aether's joints: a joint's bone, or a face point (`offset`, in Aether's head
  // frame) from the head bone.
  rig.keypoint = (id, offset) => offset ? boneOf.head.localToWorld(new T.Vector3(...offset).divideScalar(scale)) : boneOf[id].getWorldPosition(new T.Vector3());
  return function poseSkinnedBody() {
    const now = jointFrames(T, rig), world = [];
    info.forEach((b, i) => {
      const joint = BONE_JOINT[b.name] ?? (b.name.startsWith('Clavicle.') ? 'chest' : null);   // a collarbone rides on the chest
      world[i] = joint ? fromRest(joint)(now).multiply(turns[i]) : world[b.parent].clone().multiply(spreads[i]);
      bones[i].quaternion.copy(b.parent >= 0 ? world[b.parent].clone().invert().multiply(world[i]) : world[i]);
    });
    bones[0].position.copy(pelvisFromRoot.clone().applyQuaternion(fromRest('root')(now)).add(now.root.p).divideScalar(scale));
    body.updateMatrixWorld(true);
  };
}
