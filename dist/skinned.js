// A skinned body (brief 947, 2026-12-20): a rigged mesh made in Blender (tools/export-human.py) and posed by Aether's
// own joints. Each named bone takes its joint's turn from rest, after one fixed turn that lays the bone along Aether's
// segment at rest (the model's arms hang at another angle than Aether's); its skin follows by the weights painted in
// Blender, so hips, waist and shoulders bend as one surface. Bones without a joint follow their parent;
// fingers fan out a little, so a render shows five digits rather than fingers lying behind each other, and take the
// figure's grip (B-25, fingers.js).
import {SECOND_SHOULDER, withSecondArms} from './second-arms.js';
import {fingerChains, fingerTurns} from './fingers.js';
import {addMouth} from './mouth.js';
import {deepestCrossing} from './constraints/finger-report.js';

const THUMB_SHARES = [1, 0.85, 0.7, 0.55, 0.4, 0.25, 0];   // a thumb's curl, as a share of its grip's, tried in turn (978-R5-05)
const THUMB_REST = 0.003;   // metres: a thumb no deeper than this in another finger rests on it (the one limit less room)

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

/** The body's hand bones for the finger finder (fingers.js): each bone whose joint is a wrist, with its side. */
export const handRoots = bones => bones.flatMap((bone, i) => /^wrist2?[LR]$/.test(BONE_JOINT[bone.name]) ? [{bone: i, side: BONE_JOINT[bone.name].slice(-1)}] : []);
/** A lit (Lambert) material wearing a baked skin ({width, height, data}, RGBA rows from the top) in the body's UV map, with
 * the CPU renderer's lookup of it. */
export function bakedMaterial(T, skin) {
  const {width: w, height: h, data} = skin, rows = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) rows.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);   // the texture's first row is v = 0
  const map = new T.DataTexture(rows, w, h, T.RGBAFormat);
  map.colorSpace = T.SRGBColorSpace; map.magFilter = T.LinearFilter; map.minFilter = T.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  const material = new T.MeshLambertMaterial({map});   // lit like the bare look: the baked skin holds colour only, no shading
  material.userData.paint = (geometry, corners, weights, pixels, j, mesh, camera, light = [1, 1, 1]) => {   // light: one number a channel (B-34)
    const uv = geometry.attributes.uv.array;
    let u = 0, v = 0;
    corners.forEach((corner, c) => { u += uv[corner * 2] * weights[c]; v += uv[corner * 2 + 1] * weights[c]; });
    const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h))), i = (y * w + x) * 4;
    pixels[j] = Math.min(255, data[i] * light[0]); pixels[j + 1] = Math.min(255, data[i + 1] * light[1]); pixels[j + 2] = Math.min(255, data[i + 2] * light[2]);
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
  return {bones: info.bones, arrays, ...(info.genitals ? {genitals: info.genitals} : {})};
}

/** Let a genital prop hide the body's own genitals (B-29): the model marks their points and where each lies on the body
 * without them (tools/cut-genitals.mjs); hiding moves the points there, in this body's own copy of the points. */
export function hideableGenitals(rig, mesh, {points, flat}) {
  const attribute = mesh.geometry.attributes.position, own = attribute.array.slice();
  attribute.array = own;
  const kept = Float32Array.from(points.flatMap(p => [own[p * 3], own[p * 3 + 1], own[p * 3 + 2]]));
  mesh.userData.genitalPoints = points;
  rig.hideGenitals = hidden => {
    points.forEach((p, k) => own.set((hidden ? flat : kept).slice(k * 3, k * 3 + 3), p * 3));
    attribute.needsUpdate = true;
  };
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
  const showMouth = model.mouth ? addMouth(T, {mesh, shared: [secondArms], head: byName.Head}, model.mouth, arrays.position.length / 3) : null;   // mouth.js
  rig.mouthShown = Boolean(showMouth);
  rig.actor.add(body);
  const turns = restTurns(T, info, rest), chains = fingerChains(T, info, handRoots(info));
  let gripped = null, spreads = fingerTurns(T, info, null, chains);
  rig.fingerHands = chains.map(chain => chain.side);   // the sides whose fingers a grip can pose (B-25)
  rig.handChains = Object.fromEntries(chains.filter(chain => BONE_JOINT[info[chain.hand].name] === 'wrist' + chain.side).map(chain => [chain.side, {chain, mesh}]));   // B-27: the hand's points and axes, measured (hand-points.js)
  const head = name => new T.Vector3(...info[byName[name]].head);
  const thighs = head('Thigh.L').add(head('Thigh.R')).multiplyScalar(0.5), hips = rest.hipL.p.clone().add(rest.hipR.p).multiplyScalar(0.5);
  const pelvisFromRoot = head('Pelvis').sub(thighs).multiplyScalar(scale).add(hips).sub(rest.root.p);   // where the pelvis sits against the root joint
  body.scale.setScalar(scale);
  const fromRest = id => now => now[id].q.clone().multiply(rest[id].q.clone().invert());
  const boneOf = Object.fromEntries(Object.entries(BONE_JOINT).map(([bone, joint]) => [joint, bones[byName[bone]]]));
  // OpenPose keypoints on the skin, not on Aether's joints: a joint's bone, or a face point (`offset`, in Aether's head
  // frame) from the head bone.
  rig.hideHand = (joint, size) => boneOf[joint].scale.setScalar(size);   // a hand prop replaces this hand (B-26, hand-prop.js)
  if (model.genitals) hideableGenitals(rig, mesh, model.genitals);   // a genital prop replaces them (B-29, genital-prop.js)
  rig.keypoint = (id, offset) => offset ? boneOf.head.localToWorld(new T.Vector3(...offset).divideScalar(scale)) : boneOf[id].getWorldPosition(new T.Vector3());
  return function poseSkinnedBody(hands = null, mouth = null) {
    showMouth?.(mouth);
    const key = JSON.stringify(hands);
    const pose = () => {
      const now = jointFrames(T, rig), world = [];
      info.forEach((b, i) => {
        const joint = BONE_JOINT[b.name] ?? (b.name.startsWith('Clavicle.') ? 'chest' : null);   // a collarbone rides on the chest
        world[i] = joint ? fromRest(joint)(now).multiply(turns[i]) : world[b.parent].clone().multiply(spreads[i]);
        bones[i].quaternion.copy(b.parent >= 0 ? world[b.parent].clone().invert().multiply(world[i]) : world[i]);
      });
      bones[0].position.copy(pelvisFromRoot.clone().applyQuaternion(fromRest('root')(now)).add(now.root.p).divideScalar(scale));
      body.updateMatrixWorld(true);
    };
    if (key !== gripped) { spreads = restingThumbs(T, info, hands, chains, rig, pose, next => { spreads = next; }); gripped = key; }
    pose();
  };
}

/** The finger turns for a grip with each thumb closed no further than resting on the other fingers (978-R5-05: every
 * closing grip put the thumb 6 to 9 mm into the index or middle finger, on every body): each thumb's curl taken down
 * share by share (THUMB_SHARES) until it lies no deeper than THUMB_REST in any finger. Read once per grip, the hand's
 * own shape: the pose does not change it. `pose` poses the body with the turns `use` was last given. */
function restingThumbs(T, info, hands, chains, rig, pose, use) {
  const share = {};
  let turns = fingerTurns(T, info, hands, chains, share);
  for (const side of Object.keys(rig.handChains)) {
    for (const each of THUMB_SHARES) {
      share[side] = each;
      turns = fingerTurns(T, info, hands, chains, share);
      use(turns); pose();
      if (!deepestCrossing(rig.handChains[side], THUMB_REST, 0)) break;
    }
  }
  return turns;
}
