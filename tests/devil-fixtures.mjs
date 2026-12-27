// Small horns and tail models for the devil-prop tests (B-30): CI has no models, so these stand in for the Blender ones
// (tools/make-devil-props.py) in the same form readModel gives: bones, arrays, and the JSON's own fields.

/** A model from points [[x, y, z]], their bones and triangles. */
function modelOf(points, bones, triangles, weights, extra) {
  const n = points.length, skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  weights.forEach((pairs, v) => pairs.forEach(([bone, weight], k) => { skinIndex[v * 4 + k] = bone; skinWeight[v * 4 + k] = weight; }));
  return {...extra, bones, arrays: {position: new Float32Array(points.flat()), normal: new Float32Array(n * 3).fill(0.577),
    skinIndex, skinWeight, index: new Uint32Array(triangles.flat())}};
}

/** Horns: three shapes, each a four-sided cone from its base at the origin to its tip, on a root bone of its own. */
export function smallHorns() {
  const tips = {curved: [0.03, 0.1, 0], ram: [0.05, -0.02, -0.08], straight: [0.02, 0.09, -0.015]};
  const points = [], triangles = [], weights = [];
  Object.values(tips).forEach((tip, bone) => {
    const base = points.length;
    points.push([0.012, 0, 0], [0, 0, 0.012], [-0.012, 0, 0], [0, 0, -0.012], tip);
    for (let k = 0; k < 4; k++) triangles.push([base + k, base + (k + 1) % 4, base + 4]);
    for (let k = 0; k < 5; k++) weights.push([[bone, 1]]);
  });
  const bones = Object.entries(tips).map(([name, tip]) => ({name, parent: -1, head: [0, 0, 0], tail: tip}));
  return modelOf(points, bones, triangles, weights, {side: 'L', head: 0.07, shapes: Object.keys(tips)});
}

/** A tail: a square tube 0.75 m along +y on ten bones, blended between their middles, and a spade on its own bone. */
export function smallTail() {
  const length = 0.75, count = 10, step = length / count, rings = 31, points = [], triangles = [], weights = [];
  for (let r = 0; r < rings; r++) {
    const y = length * r / (rings - 1), place = Math.min(Math.max(y / step - 0.5, 0), count - 1), low = Math.floor(place), high = Math.min(low + 1, count - 1);
    for (const [x, z] of [[0.015, 0], [0, 0.015], [-0.015, 0], [0, -0.015]]) { points.push([x, y, z]); weights.push([[low, 1 - (place - low)], [high, place - low]]); }
    if (r) for (let k = 0; k < 4; k++) {
      const [a, b, c, d] = [(r - 1) * 4 + k, (r - 1) * 4 + (k + 1) % 4, r * 4 + k, r * 4 + (k + 1) % 4];
      triangles.push([a, b, d], [a, d, c]);
    }
  }
  const spade = points.length;
  points.push([-0.04, length, 0], [0.04, length, 0], [0, length + 0.1, 0]);
  weights.push([[count, 1]], [[count, 1]], [[count, 1]]);
  triangles.push([spade, spade + 1, spade + 2]);
  const bones = [...Array(count).keys()].map(i => ({name: `Tail.${i}`, parent: i - 1, head: [0, i * step, 0], tail: [0, (i + 1) * step, 0]}));
  bones.push({name: 'Spade', parent: count - 1, head: [0, length, 0], tail: [0, length + 0.1, 0]});
  return modelOf(points, bones, triangles, weights, {length, spade: count});
}
