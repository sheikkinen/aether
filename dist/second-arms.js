// A second pair of arms (2026-12-21, for a four-armed figure such as Kali): a skinned body's own arms copied onto a
// second set of arm bones, rooted a little below and just behind the first shoulders and posed by their own joints
// (shoulder2L, elbow2L, wrist2L and the right side's). The copy shares the body's skin, texture and weights; only the
// weights on arm bones move to the copied bones, so the shoulder edge still rides the chest. Hidden until the figure
// wears the `arms` prop (props.js).

/** Where the second shoulders sit against the first, in the Angel's units (x for the left side; the right mirrors it). */
export const SECOND_SHOULDER = [-0.013, -0.06, -0.01];
const ARM_SHARE = 0.35;   // a point belongs to an arm when at least this much of its weight is on that arm's bones

/** The copied bone's name: "UpperArm.L" becomes "UpperArm2.L". */
export const secondName = name => name.replace('.', '2.');

/** Every bone from `root` down (indices), in the model's order. */
function limbBones(info, root) {
  const inside = new Set([info.findIndex(b => b.name === root)]);
  info.forEach((b, i) => { if (inside.has(b.parent)) inside.add(i); });
  return inside;
}

/** The model with a second pair of arms: copied bones (shifted by `shift(side)` in the model's units) and copied arm
 * points appended, plus `secondIndex`, the triangles of the copied arms. */
export function withSecondArms(model, shift) {
  const {bones: info, arrays} = model, n = arrays.position.length / 3;
  const bones = info.slice(), copyOf = new Map(), sideOf = new Map();
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const limb = limbBones(info, 'UpperArm.' + side), d = shift(s);
    for (const i of limb) {
      const b = info[i], moved = p => p.map((v, k) => v + d[k]);
      copyOf.set(i, bones.length);
      sideOf.set(i, side);
      bones.push({...b, name: secondName(b.name), parent: copyOf.get(b.parent) ?? b.parent, head: moved(b.head), tail: b.tail && moved(b.tail)});
    }
  }
  const armOf = new Array(n), shares = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const weight = {L: 0, R: 0};
    for (let k = 0; k < 4; k++) { const side = sideOf.get(arrays.skinIndex[v * 4 + k]); if (side) weight[side] += arrays.skinWeight[v * 4 + k]; }
    armOf[v] = weight.L >= ARM_SHARE ? 'L' : weight.R >= ARM_SHARE ? 'R' : null;
    shares[v] = Math.max(weight.L, weight.R);
  }
  const newIndex = new Map(), added = [];
  const copyPoint = v => { if (!newIndex.has(v)) { newIndex.set(v, n + added.length); added.push(v); } return newIndex.get(v); };
  const triangles = [];
  for (let t = 0; t < arrays.index.length; t += 3) {
    const [a, b, c] = [arrays.index[t], arrays.index[t + 1], arrays.index[t + 2]];
    if (armOf[a] && armOf[a] === armOf[b] && armOf[a] === armOf[c]) triangles.push(copyPoint(a), copyPoint(b), copyPoint(c));
  }
  const grow = (array, width) => { const out = new array.constructor((n + added.length) * width); out.set(array); return out; };
  const out = {position: grow(arrays.position, 3), normal: grow(arrays.normal, 3), skinIndex: grow(arrays.skinIndex, 4), skinWeight: grow(arrays.skinWeight, 4), index: arrays.index};
  if (arrays.uv) out.uv = grow(arrays.uv, 2);
  added.forEach((v, j) => {
    const at = n + j, d = shift(armOf[v] === 'L' ? 1 : -1);
    for (let k = 0; k < 3; k++) { out.position[at * 3 + k] = arrays.position[v * 3 + k] + d[k]; out.normal[at * 3 + k] = arrays.normal[v * 3 + k]; }
    for (let k = 0; k < 4; k++) { const bone = arrays.skinIndex[v * 4 + k]; out.skinIndex[at * 4 + k] = copyOf.get(bone) ?? bone; out.skinWeight[at * 4 + k] = arrays.skinWeight[v * 4 + k]; }
    if (arrays.uv) { out.uv[at * 2] = arrays.uv[v * 2]; out.uv[at * 2 + 1] = arrays.uv[v * 2 + 1]; }
  });
  return {bones, arrays: out, secondIndex: Uint32Array.from(triangles)};
}
