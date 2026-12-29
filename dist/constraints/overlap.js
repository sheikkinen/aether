// The overlap report (B-25): after the constraint lines, one `overlap:` line for each pair of figures (clear, a touch,
// or how deep one body goes into the other and where), and one for a figure whose forearm or hand passes into its own
// trunk. Reported, never solved; separate from the constraint lines, so `nothing missed` can stand beside an overlap.
// Each body is read as capsules round its segments (pelvis to spine, upper arm, forearm, ...), each as thick as the
// middle of the body's own surface points round it; a point of another body inside a capsule is inside that body.
import * as T from '../vendor/three.module.js';
import {figurePoint, jointPoint} from './points.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const SAMPLES = 3000;   // surface points read per body, at most
const CLEAR = 0.005;    // metres: shallower than this is clear
const TOUCH = 0.02;     // metres: up to this deep is a touch
const OWN_TOUCH = 0.04; // metres: a forearm resting on its own trunk (a round capsule round a flat trunk) is a touch up to this
const TAIL_ROOT = 0.15;   // the share of a tail's bones, from its root, that grows out of the body (B-30)
export const STRICT_DEPTH = 3;   // cm: deeper than this fails a --strict render

/** Each segment: its start joint, its end (a joint or a named point), the joints whose surface it carries, its name. */
const SEGMENTS = [
  ['pelvis', 'root', 'spine', ['root'], 'hips'], ['belly', 'spine', 'chest', ['spine'], 'waist'], ['chest', 'chest', 'neck', ['chest'], 'chest'],
  ['head', 'neck', 'head', ['neck', 'head'], 'head'],
  ...['L', 'R'].flatMap(side => {
    const word = side === 'L' ? 'left' : 'right';
    return [[`upperArm${side}`, 'shoulder' + side, 'elbow' + side, ['shoulder' + side], `${word} upper arm`],
      [`forearm${side}`, 'elbow' + side, 'wrist' + side, ['elbow' + side], `${word} forearm`],
      [`hand${side}`, 'wrist' + side, word + 'Hand', ['wrist' + side], `${word} hand`],
      [`thigh${side}`, 'hip' + side, 'knee' + side, ['hip' + side], `${word} thigh`],
      [`shin${side}`, 'knee' + side, 'ankle' + side, ['knee' + side], `${word} shin`],
      [`foot${side}`, 'ankle' + side, word + 'Foot', ['ankle' + side], `${word} foot`]];
  }),
].map(([id, from, to, carries, name]) => ({id, from, to, carries, name}));
export const SEGMENT_IDS = Object.freeze(SEGMENTS.map(segment => segment.id));
const BY_JOINT = Object.fromEntries(SEGMENTS.flatMap(segment => segment.carries.map(joint => [joint, segment.id])));
export const TRUNK = new Set(['pelvis', 'belly', 'chest']);
const OWN_REACH = new Set(['forearmL', 'forearmR', 'handL', 'handR']);
const SKIN_JOINT = {Pelvis: 'root', Spine: 'spine', Chest: 'chest', Neck: 'neck', Head: 'head', UpperArm: 'shoulder', Forearm: 'elbow', Hand: 'wrist',
  Thigh: 'hip', Shin: 'knee', Foot: 'ankle', Clavicle: 'chest'};

/** The body joint a skin bone carries: its own, else its parent's (fingers ride on the hand, spine_02 on the spine);
 * none for a second arm's bone. */
function boneJoint(bone, fingers = true) {
  for (let node = bone; node?.isBone; node = node.parent) {
    const [kind, side] = node.name.split('.'), joint = SKIN_JOINT[kind];
    if (/2$/.test(kind) && (!fingers || SKIN_JOINT[kind.slice(0, -1)])) return null;   // the second arms (UpperArm2 and below) share the skin's list, unseen without the arms prop; finger1-2 is a finger (B-35), except for the solve's samples until B-37 phase 2   // the second arms (UpperArm2 and below) share the skin's list, unseen without the arms prop; finger1-2 is a finger
    if (joint) return ['root', 'spine', 'chest', 'neck', 'head'].includes(joint) ? joint : joint + side;
  }
  return null;
}

const WORN_GOWN = 'Draped gown';   // the mannequin's open skirt (rig.js), not marked as clothing

/** The meshes that are the body, each with its segment when the whole mesh hangs on one joint (a shape, a hand prop):
 * props, wings, the halo and the second arms are not the body; `worn: false` leaves out clothing too. A rigged body
 * hides the mannequin's shapes it stands on. */
export function bodyMeshes(rig, {worn = true} = {}) {
  const joints = new Map(Object.entries(rig.joints).map(([id, node]) => [node, id])), meshes = [];
  rig.actor.traverseVisible(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position || node.name === 'Second arms' || node.userData.devilProp) return;
    if (!worn && (node.material?.userData?.clothing || node.name === WORN_GOWN)) return;   // B-37: the skin judge reads the body, not what it wears
    if (node.userData.handProp) return meshes.push({mesh: node, segment: BY_JOINT['wrist' + node.userData.handProp]});   // a hand prop (B-26)
    if (node.isSkinnedMesh) return meshes.push({mesh: node});
    let at = node.parent;
    while (at && at !== rig.actor && !joints.has(at)) at = at.parent;
    const segment = BY_JOINT[joints.get(at)];
    if (segment) meshes.push({mesh: node, segment});
  });
  return meshes;
}

/** The segment a skin vertex belongs to, by its heaviest bone; null for a second arm's vertex or a bone of no joint. */
export function skinSegment(mesh, i, fingers = true) {
  const {skinIndex, skinWeight} = mesh.geometry.attributes;
  let best = 0;
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
  return BY_JOINT[boneJoint(mesh.skeleton.bones[skinIndex.getComponent(i, best)], fingers)] ?? null;
}

/** Which segment each sampled surface point of a body belongs to, read once per rig. */
function bodySamples(rig, count = SAMPLES) {
  rig.overlapSamples ??= {};
  if (rig.overlapSamples[count]) return rig.overlapSamples[count];
  const meshes = bodyMeshes(rig), out = [];
  const total = meshes.reduce((sum, {mesh}) => sum + mesh.geometry.attributes.position.count, 0), step = Math.max(1, Math.ceil(total / count));
  for (const {mesh, segment} of meshes) {
    const vertices = mesh.geometry.attributes.position.count;
    for (let i = 0; i < vertices; i += step) {
      const own = segment ?? skinSegment(mesh, i, false);   // B-37 phase 0: the solve's samples as on main
      if (own) out.push({mesh, i, segment: own});
    }
  }
  return rig.overlapSamples[count] = out;
}

/** A tail prop's surface points as posed (B-30), segment `tail`; those on its first bones, where it grows from the
 * body, are marked `root` and left out of the figure's own check. */
function tailPoints(rig) {
  const out = [];
  for (const piece of rig.propNodes ?? []) {
    if (piece.devil !== 'tail') continue;
    const {mesh, bones} = piece, {skinIndex} = mesh.geometry.attributes, count = mesh.geometry.attributes.position.count, rooted = TAIL_ROOT * (bones.length - 1);
    for (let i = 0; i < count; i += 4) out.push({segment: 'tail', root: skinIndex.getX(i) < rooted, at: mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld)});
  }
  return out;
}

/** A body as posed: its surface points with their segments, and its capsules {segment, a, b, radius}. */
export function bodyShape(rig, count = SAMPLES) {
  rig.actor.updateMatrixWorld(true);
  const points = bodySamples(rig, count).map(({mesh, i, segment}) => ({segment,
    at: (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, V()) : V().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld)}));
  const end = name => rig.joints[name] ? jointPoint(rig, name) : figurePoint(rig, name), line = new T.Line3();
  const trunk = SEGMENTS.filter(segment => TRUNK.has(segment.id)).map(segment => ({id: segment.id, axis: new T.Line3(jointPoint(rig, segment.from), end(segment.to))}));
  const nearestTrunk = at => trunk.reduce((best, each) => {
    const gap = each.axis.closestPointToPoint(at, true, V()).distanceTo(at);
    return gap < best.gap ? {id: each.id, gap} : best;
  }, {id: null, gap: Infinity}).id;
  bodySamples(rig, count).forEach(({mesh, segment}, k) => {   // a body of shapes may hang its whole trunk on one joint (Yasmine's
    if (!mesh.isSkinnedMesh && TRUNK.has(segment)) points[k].segment = nearestTrunk(points[k].at);   // shell): split it by height
  });
  points.push(...tailPoints(rig));   // B-30: the tail is checked, but carries no capsule of its own
  const capsules = SEGMENTS.map(segment => {
    const a = jointPoint(rig, segment.from), b = end(segment.to), gaps = points.filter(p => p.segment === segment.id)
      .map(p => line.set(a, b).closestPointToPoint(p.at, true, V()).distanceTo(p.at)).sort((x, y) => x - y);
    return {...segment, a, b, radius: gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0};
  });
  return {points, capsules};
}

/** How deep a point is inside a capsule, metres (negative: outside). */
export const depthIn = (capsule, p) => capsule.radius - new T.Line3(capsule.a, capsule.b).closestPointToPoint(p, true, V()).distanceTo(p);

/** The deepest point of `points` inside any of `capsules`: {depth, part (the point's segment), into (the capsule)};
 * `apart(part, capsule)` says a pair not to count (two hands held on purpose). */
export function deepest(points, capsules, apart = () => false) {
  let worst = {depth: -Infinity, part: null, into: null};
  for (const p of points) for (const capsule of capsules) {
    if (apart(p.segment, capsule.id)) continue;
    const depth = depthIn(capsule, p.at);
    if (depth > worst.depth) worst = {depth, part: p.segment, into: capsule};
  }
  return worst;
}

const nameOf = id => SEGMENTS.find(segment => segment.id === id)?.name ?? id;   // the tail has no segment

/** A segment's name in a report line: `left forearm`, `waist`. */
export const segmentName = nameOf;

/** One pair's line: clear, a touch, or the deeper way in; `held` and `asked` name segment pairs not counted here. */
function pairLine(nameA, nameB, shapeA, shapeB, held = new Set(), asked = new Set()) {
  const apart = pair => held.has(pair) || asked.has(pair);
  const ab = deepest(shapeA.points, shapeB.capsules, (own, other) => apart(`${own}|${other}`));
  const ba = deepest(shapeB.points, shapeA.capsules, (own, other) => apart(`${other}|${own}`));
  const [worst, who, whom] = ab.depth >= ba.depth ? [ab, nameA, nameB] : [ba, nameB, nameA], cm = (Math.max(0, worst.depth) * 100).toFixed(1);
  if (worst.depth < CLEAR) return {line: `overlap: ${nameA} and ${nameB}: ${held.size ? 'hands held, otherwise clear' : 'clear'}`, depth: 0};
  if (worst.depth <= TOUCH) return {line: `overlap: ${nameA} and ${nameB}: touch near ${whom}'s ${worst.into.name} (${cm} cm)`, depth: worst.depth * 100};
  return {line: `overlap: ${who}'s ${nameOf(worst.part)} is ${cm} cm inside ${whom} near the ${worst.into.name}`, depth: worst.depth * 100};
}

/** How far a figure's own forearm or hand (`segments`) passes into its own trunk past resting on it (metres; 0 when it
 * rests or is clear): what laying a hand lowers besides the partner (B-33). */
export function ownDepth(shape, segments) {
  const worst = deepest(shape.points.filter(p => OWN_REACH.has(p.segment) && segments.includes(p.segment)), shape.capsules.filter(capsule => TRUNK.has(capsule.id)));
  return Math.max(0, worst.depth - OWN_TOUCH);
}

/** A figure's forearms and hands passing into its own trunk: a line, else none (resting on it is not reported). */
function selfLine(name, shape) {
  const worst = deepest(shape.points.filter(p => OWN_REACH.has(p.segment)), shape.capsules.filter(capsule => TRUNK.has(capsule.id)));
  if (worst.depth <= OWN_TOUCH) return null;   // resting on its own trunk is not passing through it
  const cm = (worst.depth * 100).toFixed(1);
  return {line: `overlap: ${name}'s ${nameOf(worst.part)} is ${cm} cm inside its own ${worst.into.name}`, depth: worst.depth * 100};
}

const HAND = /^(left|right)(Hand|Wrist)$|^wrist[LR]$/;
const handSegment = point => `hand${/^left|L$/.test(point) ? 'L' : 'R'}`;

/** A figure's tail passing into its own body, past where it grows (B-30): a line, else none. */
function tailLine(name, shape) {
  const worst = deepest(shape.points.filter(p => p.segment === 'tail' && !p.root), shape.capsules);
  if (worst.depth <= TOUCH) return null;
  return {line: `overlap: ${name}'s tail is ${(worst.depth * 100).toFixed(1)} cm inside its own ${worst.into.name}`, depth: worst.depth * 100};
}

/** The hands a scene joins on purpose (hold_hands, contact between two figures' hands): "a:b" figure pairs to the set of
 * segment pairs not counted between them: hand and hand, and each hand against the other's forearm (its wrist). */
export function heldHands(list) {
  const held = new Map();
  for (const c of list.filter(each => each.kind === 'hold_hands' || each.kind === 'contact')) {
    const {a, b} = c;
    if (a.kind !== 'figure' || b.kind !== 'figure' || a.index === b.index || !HAND.test(a.point ?? '') || !HAND.test(b.point ?? '')) continue;
    const [first, second] = a.index < b.index ? [a, b] : [b, a], key = `${first.index}:${second.index}`;
    if (!held.has(key)) held.set(key, new Set());
    const [one, other] = [handSegment(first.point), handSegment(second.point)];
    for (const pair of [`${one}|${other}`, `${one}|forearm${other.slice(-1)}`, `forearm${one.slice(-1)}|${other}`]) held.get(key).add(pair);   // a hand at the other's wrist too
  }
  return held;
}

/** A pair's line with its asked contact (B-32, asked.js `askedLine`): a contact pressed past the skin's give, or a fault
 * elsewhere, whichever is deeper; else the asked contact when nothing else is deeper than a touch. */
function withAsked(plain, contact) {
  if (!contact) return plain;
  if (contact.depth > 0 || plain.depth > TOUCH * 100) return contact.depth > plain.depth ? contact : plain;
  return {line: contact.line, depth: plain.depth};
}

/** The overlap lines of a scene's figures (`rigs` built and posed): each pair, then each figure's own; with the deepest
 * overlap in cm, for --strict. `held` (heldHands) names the hands held on purpose; `asked` (B-32, asked.js
 * askedContacts) the segment pairs a pair word asks to touch, judged by `askedLine` against the skin. */
export function overlapLines(figures, rigs, held = new Map(), asked = new Map(), askedLine = null) {
  const shapes = rigs.map(rig => bodyShape(rig)), found = [];
  figures.forEach((a, i) => figures.slice(i + 1).forEach((b, k) => {
    const j = i + 1 + k, key = `${i}:${j}`, plain = pairLine(a.name, b.name, shapes[i], shapes[j], held.get(key), asked.get(key));
    found.push(asked.has(key) && askedLine ? withAsked(plain, askedLine([a.name, b.name], [rigs[i], rigs[j]], [shapes[i], shapes[j]], asked.get(key))) : plain);
  }));
  figures.forEach((figure, i) => { for (const own of [selfLine(figure.name, shapes[i]), tailLine(figure.name, shapes[i])]) if (own) found.push(own); });
  if (figures.length === 1 && !found.length) found.push({line: `overlap: ${figures[0].name}: clear`, depth: 0});   // B-27: a lone figure says so too
  return {lines: found.map(entry => entry.line), deepest: Math.max(0, ...found.map(entry => entry.depth))};
}
