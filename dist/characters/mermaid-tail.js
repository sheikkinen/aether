// The mermaid's fish tail (B-39), made from the body it hangs on: a tube lofted from the hips down to the ankles, where it
// bends back into a flat fluke with two lobes. Its size is measured on the body's hips, its course on the body's bones,
// so it fits any skinned body with the MakeHuman bone names. Every ring hangs from both legs' bones, half each, blended
// down the chain pelvis - thigh - shin - foot: the legs' pose bends it, as one, and the feet flick the fluke's end.
// Everything is in the model's own units and frame (y up, the body facing +z).
import {boneHead} from './lower-body.js';

export const RING = 20;               // points round each ring
const COVER = 1.06;                   // the top ring a little wider than the hips, so the hips' cut stays inside
const BAND = 0.14;                    // metres below the hips' joints measured for the tail's top width
const TOP_LIFT = 0.07;                // metres above the hips' joints where the tail starts
const BEND = 0.05;                    // the radius of the bend at the ankles, metres
const FLUKE = 0.3;                    // the fluke's length behind the bend, metres
const FLUKE_SPAN = 1.45;              // the fluke's half span against the hips' half width
const LOBE = 0.09;                    // how far the fluke's lobes reach past its middle, metres
const BODY_BONES = /^(Pelvis|Spine|Thigh\.[LR])$/;

/** The tail's width against the hips' (x) and depth against the hips' (z), down the leg (t from the hips 0 to the ankles 1). */
const PROFILE = [[0, 1, 1], [0.12, 0.98, 0.98], [0.35, 0.76, 0.84], [0.6, 0.52, 0.6], [0.85, 0.3, 0.34], [1, 0.2, 0.22]];

/** A value of a profile column at t, straight between its stations. */
function profileAt(t, column) {
  const k = Math.max(1, PROFILE.findIndex(row => row[0] >= t));
  const [t0, ...a] = PROFILE[k - 1], [t1, ...b] = PROFILE[Math.min(k, PROFILE.length - 1)];
  const share = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
  return a[column] + (b[column] - a[column]) * share;
}

/** The hips' middle (x, z) and half width and half depth, from the body's points near the hips that hang from the pelvis,
 * spine or thighs, between `low` and `high` (model units). */
export function measureHips(model, low, high) {
  const {arrays, bones} = model, ids = new Set(bones.flatMap((bone, i) => BODY_BONES.test(bone.name) ? [i] : []));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let v = 0; v < arrays.position.length / 3; v++) {
    const y = arrays.position[v * 3 + 1];
    if (y < low || y > high || !ids.has(arrays.skinIndex[v * 4])) continue;
    const x = arrays.position[v * 3], z = arrays.position[v * 3 + 2];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  if (!Number.isFinite(minX)) throw Error('the body has no hips to hang a tail on');
  return {x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: (maxX - minX) / 2, depth: (maxZ - minZ) / 2};
}

/** The height of the tail's top ring, model units: a little above the hips' joints. */
export function tailTop(model) {
  return (boneHead(model, 'Thigh.L')[1] + boneHead(model, 'Thigh.R')[1]) / 2 + TOP_LIFT;
}

/** The tail's course: stations of {at, along (unit tangent), width, depth, p} where p runs 0 (hips) - 1 (ankles) - 2 (the
 * fluke's end), down to the ankles, round the bend and back along the fluke. */
export function tailCourse(model) {
  const thighs = [boneHead(model, 'Thigh.L'), boneHead(model, 'Thigh.R')], feet = [boneHead(model, 'Foot.L'), boneHead(model, 'Foot.R')];
  const hipY = (thighs[0][1] + thighs[1][1]) / 2, top = tailTop(model);
  const hips = measureHips(model, hipY - BAND, top);
  const ankle = [(feet[0][0] + feet[1][0]) / 2, (feet[0][1] + feet[1][1]) / 2, (feet[0][2] + feet[1][2]) / 2];
  const stations = [];
  const down = 24;
  for (let k = 0; k <= down; k++) {
    const t = k / down, at = [hips.x + (ankle[0] - hips.x) * t, top + (ankle[1] - top) * t, hips.z + (ankle[2] - hips.z) * t];
    stations.push({at, along: null, width: hips.width * COVER * profileAt(t, 0), depth: hips.depth * COVER * profileAt(t, 1), p: t});
  }
  const end = stations[stations.length - 1], arc = 6;
  for (let k = 1; k <= arc; k++) {
    const angle = (k / arc) * Math.PI / 2;
    stations.push({at: [ankle[0], ankle[1] - BEND * (1 - Math.cos(angle)), ankle[2] - BEND * Math.sin(angle)],
      along: null, width: end.width, depth: end.depth * (1 - 0.3 * k / arc), p: 1 + 0.1 * k / arc});
  }
  const bend = stations[stations.length - 1], fluke = 12;
  for (let k = 1; k <= fluke; k++) {
    const s = k / fluke, spread = Math.sin(Math.min(1, s / 0.85) * Math.PI / 2);
    stations.push({at: [bend.at[0], bend.at[1], bend.at[2] - FLUKE * s], along: null,
      width: end.width + (hips.width * FLUKE_SPAN - end.width) * spread, depth: bend.depth * (1 - 0.6 * s), p: 1.1 + 0.9 * s, lobe: s > 0.6 ? (s - 0.6) / 0.4 : 0});
  }
  stations.forEach((station, k) => {
    const before = stations[Math.max(0, k - 1)].at, after = stations[Math.min(stations.length - 1, k + 1)].at;
    const d = after.map((v, i) => v - before[i]), length = Math.hypot(...d) || 1;
    station.along = d.map(v => v / length);
  });
  return {stations, hips, knee: (boneHead(model, 'Shin.L')[1] + boneHead(model, 'Shin.R')[1]) / 2, top, ankle};
}

/** The bones a station hangs from as [[name without side, weight]], by p down the chain; each is split half to each leg.
 * The blends are wide, so the tail curves instead of kinking at the knees; the fluke rides the shins and only its end
 * the feet, so a pointed foot (a swim kick) flicks it without folding it back over the tail. */
export function stationBones(p, kneeT) {
  const keys = [[0, 'Pelvis'], [0.3, 'Thigh'], [kneeT - 0.18, 'Thigh'], [kneeT + 0.18, 'Shin'], [1.4, 'Shin'], [2.0, 'Foot']];
  const k = keys.findIndex(([at]) => at >= p);
  if (k <= 0) return [[keys[k < 0 ? keys.length - 1 : 0][1], 1]];
  const [p0, a] = keys[k - 1], [p1, b] = keys[k], share = (p - p0) / Math.max(1e-6, p1 - p0), smooth = share * share * (3 - 2 * share);
  return a === b ? [[a, 1]] : [[a, 1 - smooth], [b, smooth]].filter(([, weight]) => weight > 0);
}

/** Bone name for a side: the MakeHuman rig names thighs, shins and feet `Thigh.L`. */
const sided = (name, side) => name === 'Pelvis' ? name : `${name}.${side}`;

/** One station's four bone slots and weights: `boneIndex(name)` gives a skeleton index. */
function stationWeights(p, kneeT, boneIndex) {
  const slots = [];
  for (const [name, weight] of stationBones(p, kneeT)) {
    if (name === 'Pelvis') slots.push([boneIndex('Pelvis'), weight]);
    else for (const side of ['L', 'R']) slots.push([boneIndex(sided(name, side)), weight / 2]);
  }
  while (slots.length < 4) slots.push([0, 0]);
  return slots.slice(0, 4);
}

/** The tail's arrays in the model's units: points, bone slots, weights and triangles, closed at the fluke's end.
 * `boneIndex(name)` maps a bone name to the skeleton's index. */
export function tailArrays(model, boneIndex) {
  const {stations, top, ankle, knee} = tailCourse(model), kneeT = (top - knee) / (top - ankle[1]);
  const count = stations.length * RING + 1, position = new Float32Array(count * 3), skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  stations.forEach((station, k) => {
    const side = [1, 0, 0], t = station.along, normal = [t[1] * side[2] - t[2] * side[1], t[2] * side[0] - t[0] * side[2], t[0] * side[1] - t[1] * side[0]];
    const slots = stationWeights(station.p, kneeT, boneIndex);
    for (let r = 0; r < RING; r++) {
      const angle = (r / RING) * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), lobe = (station.lobe ?? 0) * LOBE * c * c;
      const v = k * RING + r;
      for (let i = 0; i < 3; i++) position[v * 3 + i] = station.at[i] + side[i] * station.width * c + normal[i] * station.depth * s + t[i] * lobe;
      slots.forEach(([bone, weight], j) => { skinIndex[v * 4 + j] = bone; skinWeight[v * 4 + j] = weight; });
    }
  });
  const last = stations[stations.length - 1], tip = count - 1;
  for (let i = 0; i < 3; i++) position[tip * 3 + i] = last.at[i];
  stationWeights(last.p, kneeT, boneIndex).forEach(([bone, weight], j) => { skinIndex[tip * 4 + j] = bone; skinWeight[tip * 4 + j] = weight; });
  const index = [];
  for (let k = 0; k + 1 < stations.length; k++) for (let r = 0; r < RING; r++) {
    const a = k * RING + r, b = k * RING + (r + 1) % RING, c = a + RING, d = b + RING;
    index.push(a, c, b, b, c, d);
  }
  for (let r = 0; r < RING; r++) index.push((stations.length - 1) * RING + r, tip, (stations.length - 1) * RING + (r + 1) % RING);
  return {position, skinIndex, skinWeight, index: Uint32Array.from(index)};
}
