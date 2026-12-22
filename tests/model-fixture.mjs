// A made-up skinned body for tests: a skeleton in the exporter's shape (Y up, facing +Z, arms slanting down as a
// MakeHuman body rests), with one point on each bone's head held by that bone alone; its .json text and .bin bytes.
const B = (name, parent, head, tail) => ({name, parent, head, tail});
export const bones = [B('Pelvis', -1, [0, .92, 0], [0, 1.05, 0]), B('Spine', 0, [0, 1.05, 0], [0, 1.2, 0]), B('Chest', 1, [0, 1.2, 0], [0, 1.42, 0]),
  B('Neck', 2, [0, 1.42, 0], [0, 1.52, 0]), B('Head', 3, [0, 1.52, 0], [0, 1.7, 0])];
for (const [side, s] of [['L', 1], ['R', -1]]) {
  const at = name => bones.findIndex(b => b.name === name);
  bones.push(B('Clavicle.' + side, 2, [.02 * s, 1.4, 0], [.17 * s, 1.38, 0]));
  bones.push(B('UpperArm.' + side, at('Clavicle.' + side), [.17 * s, 1.38, 0], [.35 * s, 1.2, 0]));
  bones.push(B('Forearm.' + side, at('UpperArm.' + side), [.35 * s, 1.2, 0], [.5 * s, 1.03, 0]));
  bones.push(B('Hand.' + side, at('Forearm.' + side), [.5 * s, 1.03, 0], [.56 * s, .96, 0]));
  bones.push(B('Thigh.' + side, 0, [.1 * s, .9, 0], [.11 * s, .5, 0]));
  bones.push(B('Shin.' + side, at('Thigh.' + side), [.11 * s, .5, 0], [.12 * s, .08, 0]));
  bones.push(B('Foot.' + side, at('Shin.' + side), [.12 * s, .08, 0], [.12 * s, .02, .15]));
}
export const n = bones.length, triangles = 1;
const arrays = [new Float32Array(bones.flatMap(b => b.head)), new Float32Array(n * 3).fill(0), new Uint16Array(bones.flatMap((b, i) => [i, 0, 0, 0])),
  new Float32Array(bones.flatMap(() => [1, 0, 0, 0])), new Uint32Array([0, 1, 2])];
export const bytes = new Uint8Array(arrays.reduce((sum, a) => sum + a.byteLength, 0));
arrays.reduce((at, a) => { bytes.set(new Uint8Array(a.buffer), at); return at + a.byteLength; }, 0);

/** The made-up body's .json text, as the exporter writes it. */
export const modelJson = () => JSON.stringify({points: n, triangles, bones});
