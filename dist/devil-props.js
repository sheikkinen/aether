// The devil props (B-30): horns on any figure's head and a tail from the base of its spine. Both are models built in
// Blender (tools/make-devil-props.py), kept with the private bodies, never in git; without them the prop is skipped
// with one warning. Each is placed by measuring the figure's own surface, so one model fits the mannequin, the Angel,
// Conan, both Nefertitis, Yasmine and bodies from files: the horns at the temples where the skull rises, sized by the
// skull's width; the tail where the back meets the pelvis, sized by the legs. The tail is a chain of bones a word shapes
// (hang, curl, raise, wrap); the scene never gives an angle.
import * as T from './vendor/three.module.js';
import {readModel} from './skinned.js';
import {bodyShape} from './constraints/overlap.js';

export const DEVIL_FILES = {horns: ['models/horns.json', 'models/horns.bin'], tail: ['models/tail.json', 'models/tail.bin']};
export const HORN_SHAPES = ['curved', 'ram', 'straight'];
export const TAIL_SHAPES = ['hang', 'curl', 'raise', 'wrap'];
export const TAIL_TIPS = ['spade', 'plain'];
export const DEVIL_RED = '#6b1512';
const MODELS = {horns: null, tail: null};
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const TEMPLE = V(0.6, 0.5, 0.75);   // from the skull's middle to the left temple above the hairline, in the head's frame

/** Load the horns and tail models by `read(path, kind)` (characters.js loadModels); a missing one leaves its prop unbuilt. */
export async function loadDevilModels(read) {
  for (const [kind, [json, bin]] of Object.entries(DEVIL_FILES)) {
    if (MODELS[kind]) continue;
    const [text, bytes] = await Promise.all([read(json, 'text'), read(bin, 'binary')]);
    if (text && bytes) setDevilModel(kind, {...JSON.parse(text), ...readModel(text, bytes)});
  }
}

/** Use a model already read (tests): its JSON fields with `bones` and `arrays`; null forgets it. */
export function setDevilModel(kind, model) {
  MODELS[kind] = model;
}

/** Whether the model of a devil prop (`horns`, `tail`) is loaded. */
export const hasDevilModel = kind => Boolean(MODELS[kind]);

const word = (value, words) => typeof value === 'string' && words.includes(value);

/** Check a horns or tail entry's own fields (shape, tip, color) and copy them onto `prop`. */
export function readDevilFields(raw, prop, what) {
  const shapes = raw.prop === 'horns' ? HORN_SHAPES : TAIL_SHAPES;
  if (raw.offset !== undefined || raw.turn !== undefined) throw Error(`${what}: ${raw.prop} take no offset or turn: they are placed on the body's own surface`);
  if (raw.joint !== undefined && raw.joint !== (raw.prop === 'horns' ? 'head' : 'root')) throw Error(`${what}: ${raw.prop} go on the ${raw.prop === 'horns' ? 'head' : 'root'} joint`);
  if (raw.shape !== undefined) { if (!word(raw.shape, shapes)) throw Error(`${what}: ${raw.prop} shape must be one of ${shapes.join(', ')}`); prop.shape = raw.shape; }
  if (raw.tip !== undefined) {
    if (raw.prop !== 'tail' || !word(raw.tip, TAIL_TIPS)) throw Error(`${what}: tip is a tail's, one of ${TAIL_TIPS.join(', ')}`);
    prop.tip = raw.tip;
  }
  if (raw.color !== undefined) { if (!/^#[0-9a-fA-F]{6}$/.test(raw.color)) throw Error(`${what}: color must be #rrggbb`); prop.color = raw.color; }
  return prop;
}

/** The quantile q (0..1) of numbers. */
function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))] : 0;
}

/** A joint's frame as props stand on it: the body's own bone when it has one, turned as the joint. */
function frameOf(rig, id) {
  const at = rig.keypoint ? rig.keypoint(id) : rig.joints[id].getWorldPosition(V());
  return {at, turn: rig.joints[id].getWorldQuaternion(new T.Quaternion())};
}

/** The body's surface points carried by a joint, in world space: a skin's from the overlap samples, a body of shapes'
 * from the shapes hanging on that joint (not the halo, not another joint's). */
function surfaceOf(rig, joint) {
  if (rig.keypoint) return bodyShape(rig).points.filter(p => p.segment === (joint === 'head' ? 'head' : 'pelvis')).map(p => p.at);
  const joints = new Set(Object.values(rig.joints)), out = [];
  const visit = node => {
    if (!node.visible || /halo/i.test(node.name)) return;
    const position = node.isMesh && node.geometry?.attributes?.position;
    if (position) for (let i = 0; i < position.count; i += Math.max(1, Math.floor(position.count / 400))) out.push(V().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld));
    node.children.forEach(child => { if (!joints.has(child)) visit(child); });
  };
  rig.actor.updateMatrixWorld(true);
  rig.joints[joint].children.forEach(child => { if (!joints.has(child)) visit(child); });
  return out;
}

/** Points into a frame's own coordinates. */
const into = (frame, points) => {
  const back = frame.turn.clone().invert();
  return points.map(p => p.clone().sub(frame.at).applyQuaternion(back));
};

/** Where the left horn stands in the head's frame (the right mirrors it), from the head's surface points there: the
 * skull's surface seen from its middle along the temple's direction (up, out and forward), leaning out as the skull
 * does there; and the skull's half-width. */
export function hornPlace(points) {
  const above = points.filter(p => p.y > 0), top = quantile(above.map(p => p.y), 0.98);
  const band = above.filter(p => p.y > 0.55 * top && p.y < 0.85 * top);
  const half = quantile(band.map(p => Math.abs(p.x)), 0.95), back = quantile(band.map(p => p.z), 0.03), front = quantile(band.map(p => p.z), 0.97);
  const centre = V(0, 0.55 * top, (back + front) / 2), toward = TEMPLE.clone().normalize();
  const seen = above.filter(p => p.clone().sub(centre).normalize().dot(toward) > Math.cos(T.MathUtils.degToRad(12)));
  const far = seen.reduce((best, p) => p.distanceTo(centre) > best.distanceTo(centre) ? p : best, centre.clone().add(toward.clone().multiplyScalar(half)));
  const base = far.clone(), lean = base.clone().sub(centre).normalize().add(V(0, 1.4, 0)).normalize();
  return {base, lean, half};
}

/** Where the tail grows in the root's frame, from the pelvis's surface points: on the midline of the back, a third of
 * the way from the hips up to the spine; and the legs' length, which sizes it. */
export function tailPlace(points, rig) {
  const root = frameOf(rig, 'root'), [hipL, hipR, kneeL, ankleL, spine] = ['hipL', 'hipR', 'kneeL', 'ankleL', 'spine'].map(id => into(root, [frameOf(rig, id).at])[0]);
  const leg = hipL.distanceTo(kneeL) + kneeL.distanceTo(ankleL), hips = (hipL.y + hipR.y) / 2, y = hips + 0.3 * (spine.y - hips);
  const near = points.filter(p => Math.abs(p.x) < 0.05 * leg && Math.abs(p.y - y) < 0.06 * leg && p.z < 0);
  const z = near.length ? Math.min(...near.map(p => p.z)) : -0.12 * leg;
  return {base: V(0, y, z), leg};
}

/** A plain flat material in the prop's colour. */
const flat = color => new T.MeshStandardMaterial({color: new T.Color(color), roughness: 0.55, metalness: 0.05});

/** Geometry of the model's triangles whose first corner is on one of `bones`, mirrored across x when `mirror`. */
function geometryOf(model, bones, mirror = false, skinned = false) {
  const {arrays} = model, keep = new Set(bones), index = [];
  for (let t = 0; t < arrays.index.length; t += 3) {
    if (!keep.has(arrays.skinIndex[arrays.index[t] * 4])) continue;
    const [a, b, c] = [arrays.index[t], arrays.index[t + 1], arrays.index[t + 2]];
    index.push(...(mirror ? [a, c, b] : [a, b, c]));
  }
  const flip = (array, width) => mirror ? array.map((value, i) => i % width === 0 ? -value : value) : array;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(flip(arrays.position, 3), 3));
  geometry.setAttribute('normal', new T.BufferAttribute(flip(arrays.normal, 3), 3));
  if (skinned) {
    geometry.setAttribute('skinIndex', new T.BufferAttribute(arrays.skinIndex, 4));
    geometry.setAttribute('skinWeight', new T.BufferAttribute(arrays.skinWeight, 4));
  }
  geometry.setIndex(index);
  return geometry;
}

/** A pair of horns of a shape: two meshes in one group, placed on the head when posed. */
function buildHorns(given) {
  const model = MODELS.horns, bone = model.shapes.indexOf(given.shape ?? 'curved'), material = flat(given.color ?? DEVIL_RED);
  const node = new T.Group();
  for (const side of [1, -1]) {
    const mesh = new T.Mesh(geometryOf(model, [bone], side < 0), material);
    mesh.name = side > 0 ? 'Left horn' : 'Right horn';
    mesh.userData.devilProp = 'horns';
    mesh.userData.side = side;
    node.add(mesh);
  }
  return {node, devil: 'horns', joint: 'head', fit: null};
}

/** A tail: a skinned mesh on its own chain of bones, the spade on a bone of its own unless `tip: plain`. */
function buildTail(given) {
  const model = MODELS.tail, chain = model.bones.map((_, i) => i).filter(i => i !== model.spade);
  const geometry = geometryOf(model, given.tip === 'plain' ? chain : [...chain, model.spade], false, true);
  const bones = model.bones.map(bone => Object.assign(new T.Bone(), {name: bone.name}));
  model.bones.forEach((bone, i) => {
    const parent = bone.parent >= 0 ? model.bones[bone.parent].head : [0, 0, 0];
    bones[i].position.set(...bone.head.map((value, k) => value - parent[k]));
    if (bone.parent >= 0) bones[bone.parent].add(bones[i]);
  });
  const node = new T.Group(), mesh = new T.SkinnedMesh(geometry, flat(given.color ?? DEVIL_RED));
  mesh.name = 'Tail'; mesh.frustumCulled = false; mesh.userData.devilProp = 'tail';
  node.add(bones[0], mesh);
  node.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  return {node, devil: 'tail', joint: 'root', shape: given.shape ?? 'hang', bones, mesh, fit: null};
}

let warned = {};
/** A horns or tail piece for a figure, or none (with one warning a kind) when its model is not loaded. */
export function devilPiece(rig, given) {
  if (!MODELS[given.prop]) {
    if (!warned[given.prop]) console.warn(`warning: the ${given.prop} prop needs ${DEVIL_FILES[given.prop].join(' and ')} (blender -b --python tools/make-devil-props.py); it is skipped`);
    warned[given.prop] = true;
    return [];
  }
  const piece = given.prop === 'horns' ? buildHorns(given) : buildTail(given);
  piece.node.name = given.prop === 'horns' ? 'Horns' : 'Tail prop';
  piece.node.matrixAutoUpdate = false;
  piece.scale = given.scale ?? 1;
  rig.actor.add(piece.node);
  return [piece];
}

// The tail's words: the root's lean (degrees from the root's +y about its x: -90 points straight back, more negative
// down) and each bone's bend up (+) or down, and sideways to the figure's left (-) or right. `wrap` measures its arc.
const TAIL_WORDS = {
  hang: {lean: -120, pitch: [-10, -12, -12, -8, -4, 0, 6, 10, 14, 16]},
  raise: {lean: -80, pitch: [20, 22, 18, 12, 6, 0, -8, -14, -18, -20]},
  curl: {lean: -100, pitch: [0, 4, 10, 18, 26, 34, 42, 50, 56, 60], yaw: [0, 0, 0, -3, -3, -4, -4, -5, -5, -5]},
  wrap: {lean: -100, pitch: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], arc: true},
};

/** Each of `count` tail bones' turn for a word: the word's ten bends spread smoothly over the chain; `wrap` bends round
 * the hips on a circle of `radius` (metres; `segment` is a bone's length). */
export function tailTurns(shape, segment = 0.075, radius = 0.26, count = 10) {
  const words = TAIL_WORDS[shape], n = words.pitch.length, share = n / count;
  const step = -T.MathUtils.radToDeg(segment * share / radius);
  const yaw = words.arc ? [0, 0, -40, -50, ...Array(n - 4).fill(step)] : words.yaw ?? Array(n).fill(0);
  const along = (list, i) => {
    const x = Math.min(n - 1, Math.max(0, (i + 0.5) * share - 0.5)), k = Math.min(n - 2, Math.floor(x));
    return (list[k] + (list[k + 1] - list[k]) * (x - k)) * share;
  };
  return [...Array(count).keys()].map(i => new T.Quaternion().setFromEuler(new T.Euler(T.MathUtils.degToRad(along(words.pitch, i)), 0, T.MathUtils.degToRad(along(yaw, i)), 'XYZ')));
}

/** The tail's lean at its root for a word. */
export const tailLean = shape => new T.Quaternion().setFromAxisAngle(V(1, 0, 0), T.MathUtils.degToRad(TAIL_WORDS[shape].lean));

/** Measure where a piece goes on this figure, once per build: the horns' place and size, the tail's root and length. */
function fitOf(rig, piece) {
  if (piece.fit) return piece.fit;
  const frame = frameOf(rig, piece.joint), points = into(frame, surfaceOf(rig, piece.joint));
  if (piece.devil === 'horns') {
    const place = hornPlace(points), size = place.half / MODELS.horns.head;
    const sunk = place.base.clone().sub(place.lean.clone().multiplyScalar(0.006 * size));
    const tilt = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), place.lean);
    return piece.fit = {base: sunk, tilt, size};
  }
  const place = tailPlace(points, rig), size = 0.85 * place.leg / MODELS.tail.length;
  const count = MODELS.tail.bones.length - 1, radius = 0.26 * size, segment = MODELS.tail.length / count * size;
  return piece.fit = {base: place.base.clone().add(V(0, 0, 0.012 * size)), size, turns: tailTurns(piece.shape, segment, radius, count), lean: tailLean(piece.shape)};
}

/** Pose a devil piece on its joint: the horns at the temples, turned and tilted with the head; the tail from the back of
 * the pelvis, its bones bent by its word. */
export function poseDevilPiece(rig, piece, toActor) {
  const frame = frameOf(rig, piece.joint), fit = fitOf(rig, piece), size = fit.size * piece.scale;
  if (piece.devil === 'horns') {
    piece.node.matrix.copy(toActor.clone().multiply(new T.Matrix4().compose(frame.at, frame.turn, V(1, 1, 1))));
    for (const mesh of piece.node.children) {
      const side = mesh.userData.side, tilt = fit.tilt.clone();
      if (side < 0) { tilt.y = -tilt.y; tilt.z = -tilt.z; }   // the right horn's lean mirrored across x
      mesh.position.set(fit.base.x * side, fit.base.y, fit.base.z);
      mesh.quaternion.copy(tilt);
      mesh.scale.setScalar(size);
    }
    piece.node.children.forEach(mesh => mesh.updateMatrix());
  } else {
    const at = frame.at.clone().add(fit.base.clone().applyQuaternion(frame.turn));
    piece.node.matrix.copy(toActor.clone().multiply(new T.Matrix4().compose(at, frame.turn.clone().multiply(fit.lean), V().setScalar(size))));
    piece.bones.forEach((bone, i) => { if (fit.turns[i]) bone.quaternion.copy(fit.turns[i]); });
  }
  piece.node.updateMatrixWorld(true);
}

/** Points on a figure's horns in the world, so a shot that frames the crown frames the horns too (none without). */
export function hornPoints(rig) {
  const out = [];
  for (const piece of rig.propNodes ?? []) {
    if (piece.devil !== 'horns') continue;
    for (const mesh of piece.node.children) {
      const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
      for (let i = 0; i < index.count; i += 60) out.push(new T.Vector3().fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld));
    }
  }
  return out;
}

/** Forget the warnings (tests). */
export function resetDevilWarnings() {
  warned = {};
}
