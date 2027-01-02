// The terms of the constrained pose solve (978 round 3): what each figure may change (its place, its root's turn and
// its trunk, neck, head, arm and leg joints within the human range), and what must hold:
//   equalities   the mouths' fronts on each other, each supporting sole on the floor, a carried body on its supports;
//   bands        each embracing hand's palm on its partner's skin, wherever on the partner it fits (978-R5-01);
//   inequalities no ball of a body deeper than the one limit in another body or in its own apart parts, no followed
//                skin point the judge found deeper than it, the faces round the mouths (nose, cheeks, chin) out of
//                each other, the trunks of an embrace within a touch;
//   wishes       each unknown near its start, the lips' skin on each other.
// poseStages splits the solve into a few joints at a time, one kind of contact each.
// Lengths are read in millimetres, so a break of 1 is a millimetre. Readings are taken once per pose (`version`).
import * as T from '../vendor/three.module.js';
import {HUMAN_LIMITS} from '../joint-limits.js';
import {elbowRoom} from './elbow-room.js';
import {LIMIT, partOverlaps, placedBody} from './body-overlap.js';
import {faceGuard, lipPatches, lowestOf, patchMiddle, skinMesh, solePatches, vertexAt} from './contact-patches.js';
import {groundAt} from './ground.js';
import {kissState} from './kiss.js';
import {trunkDepth} from './pair-place.js';
import {foldExcess, livePoint} from './skin-report.js';
import {skinDepth, skinFor} from './skin-distance.js';
import {standsOnFeet, soleHeights, supportingSoles} from './soles.js';
import {measure, toleranceOf} from './measure.js';
import {PAIR_KINDS} from './pairs.js';
import {declaredTouches} from './pairs.js';
import {armOf} from './lay-hand.js';
import {handPatch} from './contact-patches.js';
import {handRest, partRest, skinGap as gapToSkin} from './hand-rest.js';
import {handJobs, handParts} from './embrace.js';

const MM_PER_METRE = 1000;
const READ = 0.08;          // metres: how far out a contact point reads the partner's skin
const BALL_NEAR = 0.02;     // metres: parts this near are watched for overlap
const TILT = 8;             // degrees: the least tilt a kissing head shows
const PALM_REST = 3;        // mm: a palm point this near the partner's skin rests on it
const PALM_HOLD = 10;       // mm: a hand laid further off than PALM_REST is held no further off than it was laid, nor than this
const FINGERS_REST = 15;    // mm: and the nearest finger pad this near (a hand with its fingers flared off is not holding)
const FINGERS_HOLD = 25;    // mm: the fingers' like PALM_HOLD
const KEPT_SLACK = 1;       // mm (or degrees) a met word may drift in a solve
const PLACE_MOVE = 30;      // cm: a figure's place may move this far from where the solve starts
const LEG_MOVE = 20;        // degrees: a standing figure's leg joint may turn this far from where the solve found it (978 round 5: pass by pass a solve
                            // swung a standing leg up to the side to clear the skin, the foot then no longer standing nor held)
const LEGS = /^(hip|knee|ankle)[LR]$/;
const ELBOWS = /^elbow[LR]$/;
const ROOT_TURN = 10;       // degrees: the root may turn this far from where it started
const SKIN_ROOM = 2;        // mm: a followed skin point is held this far inside the limit
const DIFFERENCE = 0.2;     // degrees or cm each unknown is moved to read a slope: wide enough to read past a skin's facets
const STILL = 0.03;         // the wish to stay put, per degree or cm moved
const MOVED = ['spine', 'chest', 'neck', 'head', ...['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'].flatMap(joint => [joint + 'L', joint + 'R'])];

/** The study's tighter ranges where the rig's own are wider than a body (docs/research/aether-joint-limits): the ankle
 * had none, the hip swung too far back and out, the head took the whole neck's range, the spine most of the twist. The
 * elbow stays a hinge here: its forearm twist is left where the words set it (a reach keeps a pure hinge). */
const LEFT_RANGES = {elbow: [[-155, 0], [0, 0], [0, 0]], ankle: [[-20, 40], [-15, 15], [-30, 18]], hip: [[-135, 25], [-40, 40], [-30, 45]], shoulder: [[-180, 60], [-90, 90], [-50, 180]]};
const mirrored = ([x, [y0, y1], [z0, z1]]) => [x, [-y1, -y0], [-z1, -z0]];
const SOLVE_RANGES = {
  ...Object.fromEntries(Object.entries(LEFT_RANGES).flatMap(([joint, row]) => [[joint + 'L', row], [joint + 'R', mirrored(row)]])),
  spine: [[-30, 45], [-15, 15], [-25, 25]], head: [[-15, 15], [-35, 35], [-10, 10]],
};

/** A joint axis's range for the solve: the study's where it has one, within the rig's, widened to take in where the
 * scene set it (an angle the scene set outside the range stays reachable). */
function rangeOf(joint, axis, now) {
  const rig = HUMAN_LIMITS[joint]?.[axis] ?? [-180, 180], study = SOLVE_RANGES[joint]?.[axis] ?? rig;
  const low = Math.max(rig[0], study[0]), high = Math.min(rig[1], study[1]);
  return [Math.min(low, now), Math.max(high, now)];
}

/** The unknowns of the moved figures: [{index, kind: 'place'|'joint', joint?, axis, low, high, start}]. A place is in
 * cm, a joint in degrees; a joint with no range on an axis (a hinge's other axes) is left out; a standing figure's leg
 * joint keeps within LEG_MOVE of its start. */
function unknownsOf(world, figures) {
  const out = [];
  for (const index of figures) {
    const figure = world.state.figures[index];
    figure.position.forEach((value, axis) => out.push({index, kind: 'place', axis, start: value * 100, low: value * 100 - PLACE_MOVE, high: value * 100 + PLACE_MOVE}));
    (figure.joints?.root ?? [0, 0, 0]).forEach((value, axis) => out.push({index, kind: 'joint', joint: 'root', axis, start: value, low: value - ROOT_TURN, high: value + ROOT_TURN}));
    for (const joint of MOVED) for (const axis of [0, 1, 2]) {
      const now = figure.joints?.[joint]?.[axis] ?? 0, [least, most] = rangeOf(joint, axis, now), leg = LEGS.test(joint) && !!world.solveStart?.get(index)?.soles;   // a standing figure's legs only (a hung body's sag is free)
      const from = world.solveStart?.get(index)?.joints?.[joint]?.[axis] ?? now;   // where the whole solve found it (pose-solve.js), not this stage
      const elbow = ELBOWS.test(joint) && axis === 0 ? -elbowRoom(world, index, joint.slice(-1), figure.joints?.[joint]?.[1] ?? 0) : -Infinity;   // 978-R7-03: no further than its room
      const low = leg ? Math.min(now, Math.max(least, from - LEG_MOVE)) : Math.max(least, Math.min(now, elbow)), high = leg ? Math.max(now, Math.min(most, from + LEG_MOVE)) : most;
      if (high - low > 1e-6) out.push({index, kind: 'joint', joint, axis, start: now, low, high});
    }
  }
  return out;
}

const ELBOW_MM = 0.5;   // mm of fold a degree past the elbow's room makes, about (elbow-room.js: 90 degrees folded 5.8 mm, 80 0.8)

/** Each skinned elbow of the moved figures held within its room at its twist as posed now (978-R7-03: a hand laid with
 * its elbow folded kept the fold; the room is a limit the solve can unbend or untwist into), in mm of fold past it. */
function elbowTerms(world, figures) {
  return figures.flatMap(index => ['L', 'R'].filter(side => Number.isFinite(elbowRoom(world, index, side, 0))).map(side => ({key: `elbow ${index}${side}`, kind: 'ineq', who: [index],
    value: () => { const [bend, twist] = world.state.figures[index].joints?.['elbow' + side] ?? [0, 0]; return (-bend - elbowRoom(world, index, side, twist)) * ELBOW_MM; }})));
}

/** Write one unknown's value into its figure's scene entry. */
function write(world, unknown, value) {
  const figure = world.state.figures[unknown.index];
  if (unknown.kind === 'place') { figure.position[unknown.axis] = value / 100; return; }
  const angles = (figure.joints ??= {})[unknown.joint]?.slice() ?? [0, 0, 0];
  angles[unknown.axis] = value;
  figure.joints[unknown.joint] = angles;
}

/** The contact patches of the pair words, picked once from the start pose. */
function patchesOf(world, list, figures) {
  const kisses = list.filter(c => c.kind === 'kiss').map(c => ({c, lips: [lipPatches(world.rigs[c.a.index]), lipPatches(world.rigs[c.b.index])], guards: [c.a, c.b].map(ref => faceGuard(world.rigs[ref.index], lipPatches(world.rigs[ref.index])))}));
  const soles = figures.flatMap(index => {
    const ref = {kind: 'figure', index}, heights = soleHeights(world, ref);
    if (!list.some(c => c.kind === 'on_ground' && c.who.index === index) || !standsOnFeet(world, ref, heights)) return [];
    const patch = solePatches(world.rigs[index]), standing = world.solveStart?.get(index)?.soles ?? supportingSoles(heights);   // the feet standing when the whole solve began
    return patch ? standing.map(side => ({index, side, list: patch[side]})) : [];
  });
  const hands = list.filter(c => c.kind === 'embrace').flatMap(c => handJobs(world, c)).map(job => ({index: job.hand.index, side: job.hand.point.startsWith('left') ? 'L' : 'R', on: job.on.index, parts: handParts(job)}))
    .filter(hand => figures.includes(hand.index) && handPatch(world.rigs[hand.index], hand.side));
  return {kisses, soles, hands};
}

const PAIR_WORDS = new Set(['embrace', 'carry', 'kiss']);   // words whose arms belong to the pair, left where the word laid them

/** The arms the words name a point of ('index side', as '0L'): a reach, contact or hold on a hand, elbow or arm. */
function placedArms(list) {
  const out = new Set(), visit = value => {
    if (!value || typeof value !== 'object' || value.isVector3) return;
    const side = value.kind === 'figure' && /^(left|right)(Hand|Elbow|Wrist|Arm|Forearm|Shoulder|Palm|Thumb|Index|Fingers?)/.exec(value.point ?? '');
    if (side) out.add(`${value.index}${side[1] === 'left' ? 'L' : 'R'}`);
    Object.values(value).forEach(visit);
  };
  list.forEach(visit);
  return out;
}

/** The stages of a solve, each a few joints for one kind of contact (978 round 3, after the whole-body solve proved
 * too slow to converge): a figure alone, its arms out of its own body; the lips by the heads and backs; the soles by the
 * legs and the place; in a pair, an arm whose upper arm is in its own trunk (`folds`). Each holds the contacts of the stages before it. [{name, moves(unknown), contacts(key)}]. */
export function poseStages(world, list, figures, folds = []) {
  const patches = patchesOf(world, list, figures), out = [], done = [];
  const stage = (name, moves, own) => { const held = [...done]; done.push(own); out.push({name, moves, contacts: key => own(key) || held.some(test => test(key))}); };
  const placed = placedArms(list);   // an arm a word placed stays where the word placed it
  if (!list.some(c => PAIR_WORDS.has(c.kind))) stage('arms', unknown => ['shoulder', 'elbow', 'wrist'].includes(unknown.joint?.slice(0, -1)) && !placed.has(`${unknown.index}${unknown.joint.slice(-1)}`), () => false);   // a figure alone: its arms out of its own body (R2-05)
  const folded = new Set(folds.filter(fold => fold.part.startsWith('upperArm') && foldExcess(fold, LIMIT * MM_PER_METRE - SKIN_ROOM) > 0).map(fold => `${fold.figure}${fold.part.slice(-1)}`));
  if (folded.size && list.some(c => PAIR_WORDS.has(c.kind))) stage('folds', unknown => ['shoulder', 'elbow', 'wrist'].includes(unknown.joint?.slice(0, -1)) && folded.has(`${unknown.index}${unknown.joint.slice(-1)}`), () => false);   // an upper arm in its own trunk (978-R4-01): that arm moves, every word held
  const holding = new Set(patches.hands.map(hand => `${hand.index}${hand.side}`));   // 978-R5-01: the embracing arms find the partner again, the
  if (holding.size) stage('hands', unknown => ['shoulder', 'elbow', 'wrist'].includes(unknown.joint?.slice(0, -1)) && holding.has(`${unknown.index}${unknown.joint.slice(-1)}`), key => key.startsWith('hand '));   // hand sliding to where it fits
  if (patches.kisses.length) stage('lips', unknown => ['spine', 'chest', 'neck', 'head'].includes(unknown.joint), key => key.startsWith('kiss'));
  stage('support', unknown => unknown.kind === 'place' || ['hip', 'knee', 'ankle'].includes(unknown.joint?.slice(0, -1)), key => /^(sole|carry|trunks|hold) /.test(key));
  return out;
}

/** The heads a kiss brings into touch ('index head|index head'): their balls, near the lips' skin, may meet as the
 * lips do, held to the one limit. Every other pair of parts keeps its balls apart: a ball lies inside the skin, so
 * balls 5 mm into each other put the skins deeper (carry-cradle: a finger 17 mm into a thigh). */
function meantTouches(world, list) {
  const out = new Set();
  for (const touch of declaredTouches(world, list.filter(c => c.kind === 'kiss'))) {
    const sides = touch.parts ? null : [touch.a, touch.b];
    if (!sides) { const [[i, a], [j, b]] = touch.parts; out.add(`${i} ${a}|${j} ${b}`); continue; }
    for (const a of sides[0][1]) for (const b of sides[1][1]) out.add(`${sides[0][0]} ${a}|${sides[1][0]} ${b}`);
  }
  return out;
}

/** The other words already met that move with these figures (a pose quality, a look, a reach): each held no worse
 * than it reads when the solve starts, plus KEPT_SLACK, and never past its tolerance; read by its own measure (a cm
 * counts 10, a degree 1). A reach met to a millimetre stays met to a millimetre, not to its 2 cm tolerance. */
function keptTerms(world, kept, figures) {
  const moves = c => [c.who, c.a, c.b, c.end, c.target, ...(c.parts ?? [])].some(ref => ref?.kind === 'figure' && figures.includes(ref.index));
  return kept.filter(c => !PAIR_KINDS.includes(c.kind) && c.kind !== 'on_ground' && moves(c)).map((c, n) => {
    if (!world.keptStart?.has(c)) (world.keptStart ??= new Map()).set(c, measure(world, c));   // read once per solve (solvePose clears it), not per stage
    const first = world.keptStart.get(c), most = c.lean ? (first.tolerance ?? toleranceOf(c)) :   // an embrace's own lean bends within its tolerance
      Math.min(first.tolerance ?? toleranceOf(c), first.miss + (first.unit === 'cm' ? KEPT_SLACK / 10 : KEPT_SLACK));
    return {key: `kept ${n} ${c.kind}`, kind: 'ineq', value: () => { const now = measure(world, c); return (now.miss - most) * (now.unit === 'cm' ? 10 : 1); }};
  });
}

/** The constrained solve's problem for `figures` (indexes) under `list`, holding the met words `kept`, with the judge's
 * followed points `spots`, the parts it found clipped in their own body at the start (`clipped`, 'index a|b') and the
 * folds held out of their own body (`folds`, skin-report.js creaseSamples): {start, lower, upper, set, terms, done, unknowns} for solveConstrained.
 * With a `stage` ({moves(unknown), contacts(key)}), only the unknowns it moves are solved and only the contact terms it
 * names are asked for; every clearance, kept word and followed point stays. */
export function poseProblem(world, list, figures, kept = [], spots = [], clipped = new Set(), stage = null, folds = []) {
  const unknowns = unknownsOf(world, figures).filter(unknown => !stage || stage.moves(unknown)), patches = patchesOf(world, list, figures);
  let version = 0, reading = null, readAt = -1;
  const posed = new Map(figures.map(index => [index, 0])), bodies = new Map();   // each figure's own version, and its placed balls
  const refreshAll = () => figures.forEach(index => { world.refresh({kind: 'figure', index}); posed.set(index, posed.get(index) + 1); });
  const set = (values, only) => {
    if (only === undefined) { unknowns.forEach((unknown, k) => write(world, unknown, values[k])); refreshAll(); }
    else { const index = unknowns[only].index; write(world, unknowns[only], values[only]); world.refresh({kind: 'figure', index}); posed.set(index, posed.get(index) + 1); }
    version++;
  };
  const bodyOf = index => {
    const kept = bodies.get(index);
    if (kept?.at === posed.get(index)) return kept.body;
    const body = placedBody(world, index);
    bodies.set(index, {at: posed.get(index), body});
    return body;
  };
  const pairs = new Map();   // each pair of figures' part overlaps, kept while neither figure moved
  const pairOf = (i, j) => {
    const at = `${posed.get(i)}:${posed.get(j)}`, kept = pairs.get(`${i}:${j}`);
    if (kept?.at === at) return kept.found;
    const found = partOverlaps(bodyOf(i), bodyOf(j), i === j, BALL_NEAR);
    pairs.set(`${i}:${j}`, {at, found});
    return found;
  };
  const read = () => {
    if (readAt === version) return reading;
    const overlaps = [];
    for (const i of figures) for (const j of figures) if (j >= i) for (const [key, depth] of pairOf(i, j)) overlaps.push([`ball ${i}:${j} ${key}`, depth]);
    reading = {overlaps: new Map(overlaps)};
    readAt = version;
    return reading;
  };
  const memo = new Map();
  let memoAt = -1;
  const once = (key, reading) => {   // a reading shared by several terms, taken once per pose
    if (memoAt !== version) { memo.clear(); memoAt = version; }
    if (!memo.has(key)) memo.set(key, reading());
    return memo.get(key);
  };
  const meant = meantTouches(world, list);
  const allowed = new Map();   // between two bodies the balls may not meet (they lie inside the skin: skin clips before balls touch); within one
  for (const [key, depth] of read().overlaps) {   // body no deeper than the limit, or than at the start where the skin is clear there (a thick thigh's balls against the other's)
    const [, i, j, a, b] = key.match(/^ball (\d+):(\d+) (\S+)\|(\S+)$/);
    allowed.set(key, i !== j ? (meant.has(`${i} ${a}|${j} ${b}`) || meant.has(`${j} ${b}|${i} ${a}`) ? LIMIT : 0) : clipped.has(`${i} ${a}|${b}`) || clipped.has(`${i} ${b}|${a}`) ? LIMIT : Math.max(LIMIT, depth));
  }
  const terms = () => {
    const out = [], {overlaps} = read();
    for (const key of overlaps.keys()) {
      const [, i, j, part] = key.match(/^ball (\d+):(\d+) (\S+)$/);
      out.push({key, kind: 'ineq', who: [+i, +j], value: () => ((pairOf(+i, +j).get(part) ?? -BALL_NEAR) - (allowed.get(key) ?? LIMIT)) * MM_PER_METRE});
    }
    for (const spot of spots) out.push({key: `skin ${spot.key}`, kind: 'ineq', who: [spot.from, spot.into], value: () => skinDepth(skinFor(world.rigs[spot.into]), livePoint(spot.source, new T.Vector3()), spot.except, READ).depth * MM_PER_METRE - (LIMIT * MM_PER_METRE - SKIN_ROOM)});
    for (const fold of folds) out.push({key: fold.key, kind: 'ineq', who: [fold.figure], value: () => foldExcess(fold, LIMIT * MM_PER_METRE - SKIN_ROOM)});
    out.push(...elbowTerms(world, figures));
    const contacts = [...kissTerms(world, patches.kisses, bodyOf), ...handTerms(world, patches.hands, bodyOf, once), ...soleTerms(world, patches.soles), ...wordTerms(world, list)];
    out.push(...contacts.filter(term => !stage || stage.contacts(term.key)), ...keptTerms(world, kept, figures));
    unknowns.forEach((unknown, k) => out.push({key: `still ${k}`, kind: 'soft', who: [unknown.index], weight: STILL ** 2, value: () => current(world, unknown) - unknown.start}));
    return out;
  };
  return {
    unknowns, ownerOf: k => unknowns[k].index, difference: DIFFERENCE, start: unknowns.map(unknown => unknown.start), lower: unknowns.map(unknown => unknown.low), upper: unknowns.map(unknown => unknown.high), set, terms,
    done: list => list.every(term => term.kind === 'soft' || (term.kind === 'eq' ? Math.abs(term.value()) <= 1 : term.value() <= 0.5)),
  };
}

/** An unknown's value as the scene entry holds it now (cm or degrees). */
const current = (world, unknown) => (unknown.kind === 'place' ? world.state.figures[unknown.index].position[unknown.axis] * 100 : world.state.figures[unknown.index].joints?.[unknown.joint]?.[unknown.axis] ?? 0);

/** A kiss: the mouths' fronts on each other (gap 0), lip skin near lip skin, the face round each mouth out of the other
 * other and each head tilted its way. */
function kissTerms(world, kisses, bodyOf) {
  return kisses.flatMap(({c, lips, guards}, n) => {
    const refs = [c.a, c.b], out = [], who = [c.a.index, c.b.index];
    if (lips[0] && lips[1]) {   // lip skin on lip skin (R3-01: a lip on the other face's philtrum is not a kiss), the mouths' middles together
      const meshes = [0, 1].map(k => skinMesh(world.rigs[refs[k].index])), verts = [0, 1].map(k => [...lips[k].upper, ...lips[k].lower]);
      const nearest = () => {
        const ours = verts[0].map(i => vertexAt(meshes[0], i)), theirs = verts[1].map(i => vertexAt(meshes[1], i));
        return Math.min(...ours.flatMap(p => theirs.map(q => p.distanceTo(q)))) * MM_PER_METRE;
      };
      out.push({key: `kiss ${n} lips`, kind: 'eq', who, value: () => kissState(world, c).lips * 10});   // the mouths' fronts on each other, with no allowance
      out.push({key: `kiss ${n} lip skin`, kind: 'soft', who, weight: 0.1, value: nearest});   // and their lip skin as near as the faces let it
    }
    guards.forEach((guard, k) => guard?.forEach((vertex, g) => out.push({key: `kiss ${n} face ${k}.${g}`, kind: 'ineq', who, value: () => -gapToSkin(world, refs[1 - k].index, vertexAt(skinMesh(world.rigs[refs[k].index]), vertex), bodyOf(refs[1 - k].index))})));
    const sign = c.tilt === 'left' ? -1 : 1;
    [0, 1].forEach(k => out.push({key: `kiss ${n} tilt ${k}`, kind: 'ineq', who: [refs[k].index], value: () => TILT - sign * kissState(world, c).tilts[k]}));
    return out;
  });
}

/** Each embracing hand resting on its partner (978-R5-01): its nearest palm point within PALM_REST of the partner's
 * skin where its word lays it (the trunk, a neck), or no further off than the solve found it, up to PALM_HOLD (pulling
 * every palm to 3 mm drove the arms through the partner: the canary's passes went from 0.4 to 5.6 cm in), its nearest
 * finger pad within FINGERS_REST (or as found, up to FINGERS_HOLD), and no point of it deeper
 * than the limit less SKIN_ROOM in any of the partner. The skin is read wherever on those parts is nearest, so a hand
 * moved for clearance slides along the partner. */
function handTerms(world, hands, bodyOf, once) {
  return hands.flatMap(({index, side, on, parts}) => {
    const key = `hand ${index}${side}`, who = [index, on], rest = () => once(key, () => handRest(world, index, side, on, parts, bodyOf(on)));
    const laid = (world.handStart ??= new Map()).get(key) ?? world.handStart.set(key, rest()).get(key);   // as the solve found it
    const palm = Math.max(PALM_REST, Math.min(laid.palm, PALM_HOLD)), fingers = Math.max(FINGERS_REST, Math.min(laid.fingers, FINGERS_HOLD));
    return [{key: `${key} palm`, kind: 'ineq', who, value: () => rest().palm - palm},
      {key: `${key} fingers`, kind: 'ineq', who, value: () => rest().fingers - fingers},
      {key: `${key} in`, kind: 'ineq', who, value: () => rest().depth - (LIMIT * MM_PER_METRE - SKIN_ROOM)}];
  });
}

/** Each supporting sole's lowest point on the ground under it (height 0). */
function soleTerms(world, soles) {
  return soles.map(({index, side, list}) => {
    const mesh = skinMesh(world.rigs[index]);
    return {key: `sole ${index}${side}`, kind: 'eq', who: [index], value: () => { const low = lowestOf(mesh, list); return (low.y - groundAt(world, low, {kind: 'figure', index})) * MM_PER_METRE; }};
  });
}

/** The other pair words' own holds: an embrace's trunks within a touch, a carried body on each of its supports (on the skin), two
 * held hands touching (978: touching, not inside each other, so a hold is kept by moving the figures, not opened). */
function wordTerms(world, list) {
  const out = [];
  list.forEach((c, n) => {
    if (c.kind === 'embrace') out.push({key: `trunks ${n}`, kind: 'ineq', who: [c.a.index, c.b.index], value: () => -trunkDepth(world, c.a, c.b) * MM_PER_METRE - 20});
    if (c.kind === 'carry') declaredTouches(world, [c]).forEach((touch, k) => out.push({key: `carry ${n} ${k}`, kind: 'eq', who: [c.a.index, c.b.index], value: () => partRest(world, touch.a[0], [...touch.a[1]], touch.b[0], [...touch.b[1]])}));   // on the skin (978-R5-04)
    if (c.kind === 'hold_hands' && [c.a, c.b].every(ref => ref?.kind === 'figure' && /Hand$/.test(ref.point ?? '')) && c.a.index !== c.b.index) {
      const touch = {a: [c.a.index, new Set([armOf(c.a.point)[2]])], b: [c.b.index, new Set([armOf(c.b.point)[2]])]};
      out.push({key: `hold ${n}`, kind: 'eq', who: [c.a.index, c.b.index], value: () => carryGap(world, touch) * MM_PER_METRE});
    }
  });
  return out;
}

/** How far a carried body's part is off its support, metres (negative: pressed in), on the ball bodies. */
function carryGap(world, {a, b}) {
  const mine = placedBody(world, a[0]), theirs = placedBody(world, b[0]);
  const depths = partOverlaps(mine, theirs, false, READ);
  let depth = -READ;
  for (const segment of a[1]) for (const other of b[1]) depth = Math.max(depth, depths.get(`${segment}|${other}`) ?? -READ);
  return -depth;
}

