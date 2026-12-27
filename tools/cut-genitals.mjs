// Cut the male genital model for the `genitals` figure prop (B-29): the genitals of the Hyborian man (the CC0
// MakeHuman base mesh shown as the proxy "Simple penis", community asset 1376, CC0), found as the part of his body that
// stands off his plain twin built --no-genitals (game-engine tools/aether/make_body.py). The prop gets bones of its own:
// a root at the shaft's base, a middle and a tip along the shaft, and the scrotum on the root. It also writes, into the
// man's own model, which of his points are the genitals and where each lies on the plain body, so the prop can hide
// them. Rerunnable; the model is never committed (dist/models/, like the bodies).
// Usage: node tools/cut-genitals.mjs [models folder]  (reads hyborian-man.* and hyborian-man-plain.*, writes genitals.*)
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readModel} from '../dist/skinned.js';

const GROIN = {x: 0.1, low: 0.7, high: 1.1, back: -0.02};   // the box the genitals are looked for in (the man's own metres)
const SINK = 0.004;     // metres the prop's rim is pushed into the body, so no gap shows at the seam
const SHAFT_RADIUS = 0.024;   // metres from the shaft's axis within which a point belongs to the shaft
export const BONES = ['GenitalBase', 'ShaftRoot', 'ShaftMiddle', 'ShaftTip', 'Scrotum'];
const HEADS = [0.12, 0.5, 0.85];   // where the shaft's root, middle and tip bones stand along it (0 its base, 1 its tip)

/** A model's .json and .bin from a folder. */
function load(folder, stem) {
  const bytes = readFileSync(join(folder, `${stem}.bin`));
  const info = JSON.parse(readFileSync(join(folder, `${stem}.json`), 'utf8'));
  return {info, ...readModel(info, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))};
}

/** For each point of `positions` in the box, the nearest point of `plain` (index and distance), by a 1 cm grid. */
function nearestOnPlain(positions, plain) {
  const cell = 0.01, grid = new Map(), key = (a, b, c) => `${a},${b},${c}`, inBox = (x, y, z) => Math.abs(x) < GROIN.x + 0.05 && y > GROIN.low - 0.05 && y < GROIN.high + 0.05;
  for (let i = 0; i < plain.length / 3; i++) {
    const [x, y, z] = plain.subarray(i * 3, i * 3 + 3);
    if (!inBox(x, y, z)) continue;
    const k = key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    (grid.get(k) ?? grid.set(k, []).get(k)).push(i);
  }
  const found = new Map();
  for (let i = 0; i < positions.length / 3; i++) {
    const [x, y, z] = positions.subarray(i * 3, i * 3 + 3);
    if (Math.abs(x) > GROIN.x || y < GROIN.low || y > GROIN.high || z < GROIN.back) continue;
    let best = {at: -1, distance: Infinity};
    const [a, b, c] = [x, y, z].map(v => Math.floor(v / cell));
    for (let da = -3; da <= 3; da++) for (let db = -3; db <= 3; db++) for (let dc = -3; dc <= 3; dc++) {
      for (const p of grid.get(key(a + da, b + db, c + dc)) ?? []) {
        const distance = Math.hypot(plain[p * 3] - x, plain[p * 3 + 1] - y, plain[p * 3 + 2] - z);
        if (distance < best.distance) best = {at: p, distance};
      }
    }
    found.set(i, best);
  }
  return found;
}

/** The genital points: the pieces (joined by triangle edges) of points standing at least CORE off the plain body that
 * lie near the body's middle, the shaft and the scrotum (the proxy's body differs from the plain one by up to two
 * centimetres over the thighs too, in pieces of their own off the middle), then ROOT_RINGS rings of their neighbours,
 * whatever they stand off, so the root meets the body. */
const CORE = 0.009, ROOT_RINGS = 2, PIECE = 40, MIDDLE_PIECE = 0.02;   // a piece of the genitals has PIECE points or more, centred within MIDDLE_PIECE of the middle (the thighs' pieces are not)
function genitalPoints(arrays, nearest) {
  // the exported mesh is split where its skin map is cut: points at one place (to 0.1 mm) are joined as one
  const spot = new Map(), twins = new Map(), place = i => [0, 1, 2].map(k => Math.round(arrays.position[i * 3 + k] * 1e4)).join(',');
  for (const i of nearest.keys()) { const key = place(i); (spot.get(key) ?? spot.set(key, []).get(key)).push(i); }
  for (const list of spot.values()) for (const i of list) twins.set(i, list);
  const neighbours = new Map(), add = (a, b) => { for (const x of twins.get(a) ?? [a]) for (const y of twins.get(b) ?? [b]) (neighbours.get(x) ?? neighbours.set(x, new Set()).get(x)).add(y); };
  for (let t = 0; t < arrays.index.length; t += 3) {
    const [a, b, c] = arrays.index.subarray(t, t + 3);
    add(a, b); add(b, a); add(b, c); add(c, b); add(a, c); add(c, a);
  }
  const off = i => (nearest.get(i)?.distance ?? 0) > CORE, seen = new Set(), inside = new Set();
  for (const start of nearest.keys()) {
    if (seen.has(start) || !off(start)) continue;
    const piece = [start], queue = [start];
    seen.add(start);
    while (queue.length) for (const n of neighbours.get(queue.pop()) ?? []) if (!seen.has(n) && off(n)) { seen.add(n); piece.push(n); queue.push(n); }
    const middle = piece.reduce((sum, i) => sum + arrays.position[i * 3], 0) / piece.length;
    const y = piece.reduce((sum, i) => sum + arrays.position[i * 3 + 1], 0) / piece.length, z = piece.reduce((sum, i) => sum + arrays.position[i * 3 + 2], 0) / piece.length;
    const most = Math.max(...piece.map(i => nearest.get(i).distance));
    if (process.env.CUT_DEBUG && piece.length >= 10) console.log('piece', piece.length, middle.toFixed(3), y.toFixed(3), z.toFixed(3), most.toFixed(3));
    if (piece.length >= PIECE && Math.abs(middle) < MIDDLE_PIECE) piece.forEach(i => inside.add(i));
  }
  for (let ring = 0; ring < ROOT_RINGS; ring++) for (const i of [...inside]) for (const n of neighbours.get(i) ?? []) if (nearest.has(n)) inside.add(n);
  return inside;
}

const sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = list => [0, 1, 2].map(k => list.reduce((sum, p) => sum + p[k], 0) / list.length);

/** The shaft's axis and the scrotum's centre: the tip is the most forward point, the root the middle of the points
 * along the shaft's top, the scrotum the points away from the axis. */
function anatomy(points) {
  const tip = points.reduce((best, p) => p[2] > best[2] ? p : best);
  const front = points.filter(p => p[2] > tip[2] - 0.06), top = Math.max(...front.map(p => p[1]));
  const root = mean(front.filter(p => p[1] > top - 0.02));
  const axis = sub(tip, root), length = Math.hypot(...axis), along = axis.map(v => v / length);
  const place = p => { const t = dot(sub(p, root), along) / length, foot = root.map((v, k) => v + axis[k] * t); return {t, off: Math.hypot(...sub(p, foot))}; };
  const onShaft = p => { const {t, off} = place(p); return t > -0.05 && t < 1.1 && off < SHAFT_RADIUS; };
  const scrotum = mean(points.filter(p => !onShaft(p)));
  return {root, tip, along, length, place, onShaft, scrotum};
}

/** The weights of a point as [[bone, weight]]: the rim (`rim`, where the cut meets the body) and the shaft's base
 * stay on the fixed base; shaft points blend the base, root, middle and tip along the axis; the rest is the scrotum's. */
function weightsOf(p, shape, rim) {
  if (rim) return [[0, 1]];
  if (!shape.onShaft(p)) return [[4, 1]];
  const t = shape.place(p).t, stops = [0, ...HEADS];   // bone k is full at stops[k]
  if (t <= 0) return [[0, 1]];
  for (let k = 0; k < stops.length - 1; k++) {
    if (t <= stops[k + 1]) { const w = (t - stops[k]) / (stops[k + 1] - stops[k]); return [[k, 1 - w], [k + 1, w]]; }
  }
  return [[3, 1]];
}

const MIDDLE = 0.03;   // metres either side of the body's middle where a hidden point may be laid on the plain body
/** Where a hidden point is laid: the nearest point of the plain body within MIDDLE of the middle, so the scrotum lies
 * flat on the perineum, not stretched out to a thigh. */
function middleOf(plain, p) {
  let best = 0, distance = Infinity;
  for (let i = 0; i < plain.length / 3; i++) {
    const x = plain[i * 3], y = plain[i * 3 + 1], z = plain[i * 3 + 2];
    if (Math.abs(x) > MIDDLE || y < GROIN.low || y > GROIN.high) continue;
    const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
    if (d < distance) { distance = d; best = i; }
  }
  return [...plain.subarray(best * 3, best * 3 + 3)];
}

/** The prop model, its points relative to the man's pelvis bone; and the man's hiding data. */
export function cutGenitals(man, plain) {
  const nearest = nearestOnPlain(man.arrays.position, plain.arrays.position), inside = genitalPoints(man.arrays, nearest);
  const {position, normal, index} = man.arrays, at = i => [...position.subarray(i * 3, i * 3 + 3)];
  const triangles = [];
  const outside = new Set();   // points of the cut on a triangle that leaves it: the rim, pushed into the body
  for (let t = 0; t < index.length; t += 3) {
    const corners = [...index.subarray(t, t + 3)], kept = corners.filter(v => inside.has(v));
    if (kept.length === 3) triangles.push(...corners);
    else kept.forEach(v => outside.add(v));   // the proxy's long triangles out to the thighs stay with the body
  }
  const used = [...new Set(triangles)], slot = new Map(used.map((v, j) => [v, j])), rim = new Set(used.filter(v => outside.has(v)));
  const shape = anatomy([...inside].map(at)), pelvis = man.info.bones.find(b => b.name === 'Pelvis').head;
  const n = used.length, out = {position: new Float32Array(n * 3), normal: new Float32Array(n * 3), skinIndex: new Uint16Array(n * 4),
    skinWeight: new Float32Array(n * 4), index: Uint32Array.from(triangles.map(v => slot.get(v)))};
  used.forEach((v, j) => {
    const sink = rim.has(v) ? SINK : 0, p = at(v);
    for (let k = 0; k < 3; k++) { out.position[j * 3 + k] = p[k] - normal[v * 3 + k] * sink - pelvis[k]; out.normal[j * 3 + k] = normal[v * 3 + k]; }
    weightsOf(p, shape, rim.has(v)).forEach(([bone, weight], k) => { out.skinIndex[j * 4 + k] = bone; out.skinWeight[j * 4 + k] = weight; });
  });
  const local = p => p.map((v, k) => +(v - pelvis[k]).toFixed(5)), point = t => shape.root.map((v, k) => v + shape.along[k] * shape.length * t);
  const bones = [{name: BONES[0], parent: -1, head: local(shape.root)}, ...HEADS.map((t, k) => ({name: BONES[k + 1], parent: k, head: local(point(t))})),
    {name: BONES[4], parent: 0, head: local(shape.scrotum)}];
  const head = name => man.info.bones.find(b => b.name === name).head;
  const hide = {points: [...inside], flat: [...inside].flatMap(i => middleOf(plain.arrays.position, at(i)))};
  return {model: {bones, arrays: out, leg: +Math.hypot(...sub(head('Thigh.L'), head('Foot.L'))).toFixed(5),
    shaft: {along: shape.along.map(v => +v.toFixed(4)), length: +shape.length.toFixed(4)}}, hide, rim: rim.size};
}

/** The prop's .json text and .bin bytes. */
export function genitalFiles(model) {
  const {arrays} = model, parts = [arrays.position, arrays.normal, arrays.skinIndex, arrays.skinWeight, arrays.index];
  const json = {points: arrays.position.length / 3, triangles: arrays.index.length / 3, uv: false, leg: model.leg, shaft: model.shaft,
    source: 'the genitals of the CC0 MakeHuman body shown as the CC0 proxy "Simple penis" (asset 1376), tools/cut-genitals.mjs', bones: model.bones};
  return {json: JSON.stringify(json, null, 1), bin: Buffer.concat(parts.map(part => Buffer.from(part.buffer, part.byteOffset, part.byteLength)))};
}

if (process.argv[1]?.endsWith('cut-genitals.mjs')) {
  const folder = process.argv[2] ?? fileURLToPath(new URL('../dist/models/', import.meta.url));
  const man = load(folder, 'hyborian-man'), plain = load(folder, 'hyborian-man-plain');
  const {model, hide, rim} = cutGenitals(man, plain), {json, bin} = genitalFiles(model);
  writeFileSync(join(folder, 'genitals.json'), json);
  writeFileSync(join(folder, 'genitals.bin'), bin);
  writeFileSync(join(folder, 'hyborian-man.json'), JSON.stringify({...man.info, genitals: hide}));
  console.log(`genitals: ${model.arrays.position.length / 3} points (${rim} on the rim), ${model.arrays.index.length / 3} triangles, shaft ${model.shaft.length} m;`,
    `bones ${model.bones.map(b => b.name).join(', ')}; ${hide.points.length} of the man's points marked to hide`);
}
