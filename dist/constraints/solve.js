// The constraint solve (B-18): a scene's `constraints:` turned into its figures' and animals' joints, positions and
// turns, written back with the constraints kept (drawn again it is solved again; posed.yaml, written beside it, has
// none and draws unchanged, 978-R1-07); then `constraint_report:`, one line per constraint. The order is
// fixed: start poses, then whole-entity placement, then limbs, then heads, then standing on the floor again. Within
// a phase constraints go in file order, and none may break one already met: a step that would is undone, and the
// later constraint is reported as missed. The same file gives the same joints on every machine.
import {entityNames, resolveConstraint} from './refs.js';
import {readAsPosed} from './skin-distance.js';
import {measure, reportLine} from './measure.js';
import {entryOf, placeAtDistance, placeFacing, placeLeftOf, placeOnGround} from './placement.js';
import {lookWith, poleFor, pressHands, reachWith} from './limbs.js';
import {lookAnimal, reachAnimal} from './animal-ik.js';
import {builtOf, pointIn} from './points.js';
import {anchorLines} from './anchor-report.js';
import {defaultState, JOINTS, PRESETS} from '../rig.js';
import {placeFigure} from '../scene.js';
import {placeAnimal} from '../animals.js';
import {placeSceneProp} from '../scene-props.js';
import {attachParts, restParts} from './attach.js';
import {fitBodies} from './settle.js';
import {collisionLines} from './collide.js';
import {applyQuality, QUALITIES} from './qualities.js';
import {landmarks, watched} from './readable.js';
import {sitOn} from './seat.js';
import {skinLines} from './skin-report.js';
import {BEND_WORDS, bendPole, reachFigure} from './hands.js';
import {bothHands, handsHeld, pressGap, pressedMiss, pressedWay} from './praying.js';
import {holdGrips, holdHands} from './hold.js';
import {clearScene} from './clearing.js';
import {solvePose} from './pose-solve.js';
import {holdEmbraces, PAIR_KINDS, pairPhases, pairStage} from './pairs.js';
import {withLeans} from './embrace.js';

/** After the words: the paired figures cleared of each other (round 2) and then solved for their contacts (the lips,
 * the soles), else each figure the judge finds in its own body solved alone (978 round 3, R2-05); the judge's reading
 * of the result. */
function settleScene(world, list, kept, paired) {
  if (paired.length) {
    world.lowestFoot = true;   // the clearing pass keeps round 2's floor reading: held to the soles' 1 mm it kept worse poses (b33-embrace-only 28 mm)
    try { clearScene(world, kept.filter(c => !c.lean), paired); } finally { world.lowestFoot = false; }   // an embrace's own lean is free here (the skin may need it straighter); the contact solve then holds it within its tolerance
    return solvePose(world, list, kept, paired);
  }
  const judged = skinLines(world.state, world.rigs, list), own = [...new Set(judged.faults.filter(fault => fault.own).map(fault => fault.figures[0]))];
  return own.length ? solvePose(world, list, kept, own) : judged;
}

const PHASES = [['pose'], ['on_ground', 'distance', 'left_of', 'face', 'pair_place'], ['sit_on'], ['fit'], ['reach', 'contact', 'attach', 'hold_hands', 'pair_limbs'],
  ['rest'], QUALITIES, ['look_at', 'pair_heads'], ['on_ground']];   // B-32: the pair words' stages (pairs.js)
const SHARES = [1, 0.75, 0.5, 0.25];   // a pose quality that would break a met constraint is tried this much weaker (B-21)
const HELD_THROUGH = new Set([...QUALITIES, 'look_at', 'kiss', 'on_ground']);   // B-33: what an embrace is held again after

/** The phases a constraint is met in: a rest attach after the limbs (B-20), a pair word in each of its stages (B-32),
 * every other by its kind. */
const phasesOf = c => c.kind === 'attach' && c.how === 'rest' ? ['rest'] : PAIR_KINDS.includes(c.kind) ? pairPhases(c) : [c.kind];

/** The world a solve works in: the scene state, its built rigs, animals and props, and how to re-pose one entity. */
export function solveWorld(state, {rigs, animals = [], props = []}, halo = false) {
  const world = {state, rigs, animals, props};
  let list = null;
  Object.defineProperty(world, 'list', {get: () => list ??= withLeans(resolvedConstraints(state)), set: value => { list = value; }});   // 978: an embrace's lean solved as a word
  world.refresh = ({kind, index}) => {
    if (kind === 'figure') placeFigure(rigs[index], state.figures[index], halo);
    else if (kind === 'animal') placeAnimal(animals[index], state.animals[index]);
    else placeSceneProp(props[index], state.props[index]);
  };
  return world;
}

/** The scene's constraints resolved against its entities. */
export function resolvedConstraints(state) {
  const names = entityNames(state), poseKeys = Object.keys(PRESETS);
  return (state.constraints ?? []).map((raw, i) => resolveConstraint(raw, names, poseKeys, `Constraint ${i + 1}`));
}

/** Set a figure to a start pose: a pose file's joints and root height, or every joint at rest. */
function startPose(world, c) {
  const figure = entryOf(world, c.who), pose = c.base === 'rest' ? null : defaultState(c.base);
  figure.joints = Object.fromEntries(JOINTS.map(([id]) => [id, pose ? pose.joints[id].slice() : [0, 0, 0]]));
  figure.position = [figure.position[0], pose ? pose.rootY : 0.99, figure.position[2]];
  world.refresh(c.who);
}

/** Bring a limb end (a figure's hand or foot, an animal's foot) to a world point; a figure's limb bends and its palm
 * turns as the constraint's words say (B-25, hands.js). */
function reachTo(world, end, target, c = {}) {
  const built = builtOf(world, end), entry = entryOf(world, end), refresh = () => world.refresh(end);
  if (end.kind === 'figure') reachFigure(world, c, end, target, refresh);
  else reachAnimal(built, entry, end.point, target, refresh);
}

/** Press a figure's own two hands together (B-27, praying): each elbow lean tried from the same start until the hands
 * meet flat with the fingers as asked and the wrists above the elbows, else the closest is kept (praying.js). */
function pressBest(world, c, middle, rightward) {
  const entry = entryOf(world, c.a), start = structuredClone(entry.joints), way = pressedWay(world, c);
  let best = null;
  for (const lean of pressLeans(c)) {
    entry.joints = structuredClone(start);
    world.refresh(c.a);
    pressHands(builtOf(world, c.a), entry, middle, rightward, () => world.refresh(c.a), lean, way);
    const found = pressedMiss(world, c), held = found.miss <= (c.within ?? found.tolerance) && handsHeld(found);
    const score = (held ? 0 : 1000) + found.miss + (found.palms + found.fingers + found.parallel) / 10 + found.tips / 2 + Math.max(0, found.thumbs ?? 0) + found.low + found.high;
    if (!best || score < best.score) best = {score, joints: structuredClone(entry.joints)};
    if (held) break;
  }
  entry.joints = best.joints;
  world.refresh(c.a);
}

/** The elbow leans a press tries: its word's, then less of it, then none; with no word the default, then each word. */
function pressLeans(c) {
  if (c.elbow) return [1, 0.75, 0.5, 0.25, 0].map(share => root => bendPole(root, c.elbow).lerp(poleFor(root), 1 - share));
  return [null, ...BEND_WORDS.map(word => root => bendPole(root, word))];
}

/** Bring two points together: each limb end moves to the meeting point (`at`, else halfway), `gap` apart. */
function meet(world, c) {
  const a = pointIn(world, c.a), b = pointIn(world, c.b), isEnd = ref => ref.kind !== 'world' && ref.kind !== 'prop' && reachable(ref);
  const middle = c.at ? pointIn(world, c.at, c.offset) : a.clone().lerp(b, 0.5), across = b.clone().sub(a);
  if (across.lengthSq() < 1e-10) across.set(1, 0, 0);
  across.normalize().multiplyScalar(c.gap / 2);
  if (bothHands(c)) pressBest(world, c, middle, across.normalize().multiplyScalar(Math.max(0.002, pressGap(builtOf(world, c.a))) / 2 * (c.a.point === 'leftHand' ? 1 : -1)));   // B-27: a palm's thickness apart
  else if (isEnd(c.a) && isEnd(c.b)) {
    reachTo(world, c.a, middle.clone().sub(across), c);
    reachTo(world, c.b, middle.clone().add(across), c);
  } else if (isEnd(c.a)) reachTo(world, c.a, c.at ? middle : b, c);
  else reachTo(world, c.b, c.at ? middle : a, c);
}

const reachable = ref => /^(left|right)(Hand|Foot|Wrist|Ankle|Sole|Fingertips|Heel|Thumb)$|^(wrist|ankle)[LR]$|Foot[LR]$/.test(ref.point ?? '');   // every limb end LIMB_OF names (B-23: a wrist moves too)

/** Turn a figure's or animal's head toward a point (a prop has none). */
function lookTo(world, c) {
  if (c.who.kind === 'prop') return;
  const built = builtOf(world, c.who), entry = entryOf(world, c.who), target = pointIn(world, c.target, c.offset), refresh = () => world.refresh(c.who);
  if (c.who.kind === 'figure') lookWith(built, entry, target, refresh);
  else lookAnimal(built, entry, target, refresh);
}

/** The ways to meet a constraint (in a phase, `token`), tried in order until one keeps every constraint already met. */
function attemptsFor(world, c, token) {
  if (PAIR_KINDS.includes(c.kind)) return [pairStage(world, c, token)];   // B-32
  const ways = {
    pose: [() => startPose(world, c)], on_ground: [() => placeOnGround(world, c)],
    distance: [() => placeAtDistance(world, c, 0), () => placeAtDistance(world, c, 1)],
    left_of: [() => placeLeftOf(world, c, 0), () => placeLeftOf(world, c, 1)], face: [() => placeFacing(world, c)],
    reach: [() => reachTo(world, c.end, pointIn(world, c.target, c.offset), c)], contact: [() => meet(world, c)], look_at: [() => lookTo(world, c)],
    attach: [() => (c.how === 'rest' ? restParts : attachParts)(world, c)],
    sit_on: [() => sitOn(world, c)], hold_hands: [() => holdHands(world, c)],
    ...Object.fromEntries(QUALITIES.map(kind => [kind, SHARES.map(share => () => applyQuality(world, world.list, c, share))])),
  };
  return ways[c.kind];
}

/** What a solve may change: every figure's place and joints, every animal's and prop's place, turn and joints. */
function snapshot(state) {
  return structuredClone({figures: state.figures.map(({position, joints}) => ({position, joints})),
    animals: (state.animals ?? []).map(({position, turn, joints}) => ({position, turn, joints})), props: (state.props ?? []).map(({position, turn}) => ({position, turn}))});
}

/** Put a snapshot back and re-pose everything. */
function restore(world, saved) {
  for (const kind of ['figures', 'animals', 'props']) (world.state[kind] ?? []).forEach((entry, index) => {
    Object.assign(entry, structuredClone(saved[kind][index]));
    if (entry.joints === undefined) delete entry.joints;
    world.refresh({kind: kind.slice(0, -1), index});
  });
}

/** Try a constraint's ways in order: keep the first that meets it and leaves every constraint in `kept` met; when
 * none meets it, the one that comes closest without breaking any (or none at all). */
function meetOne(world, c, kept, token) {
  const start = snapshot(world.state);
  let best = null;
  for (const attempt of attemptsFor(world, c, token)) {
    restore(world, start);
    attempt();
    if (HELD_THROUGH.has(c.kind)) holdEmbraces(world, kept, c);
    if (!kept.every(other => measure(world, other).met)) continue;
    const result = measure(world, c);
    if (result.met) return;
    if (!best || result.miss < best.miss) best = {miss: result.miss, state: snapshot(world.state)};
  }
  restore(world, best?.state ?? start);
}

/** Solve a scene's constraints in place on its built entities; returns the report lines, how many were missed, and
 * the landmarks each look_at and pose quality moved (`moves`, for readable.js once a shot frames the scene). */
export function solveScene(state, built, {halo = false} = {}) {
  const world = solveWorld(state, built, halo), list = world.list, kept = [], moves = [];
  holdGrips(state, list);   // B-25: the holding hands take their grip before anything moves
  state.figures.forEach((figure, index) => world.refresh({kind: 'figure', index}));
  for (const phase of PHASES) {
    if (phase[0] === 'fit') fitBodies(world, list);   // B-20: held bodies placed and settled before their limbs
    list.forEach((c, i) => {
      const token = phase.find(each => phasesOf(c).includes(each));
      if (!token) return;
      const before = watched(c) ? landmarks(world, c) : null;
      meetOne(world, c, kept.filter(other => other !== c), token);
      if (before) moves.push({n: i + 1, c, before, after: landmarks(world, c)});
      if (measure(world, c).met && !kept.includes(c)) kept.push(c);
    });
  }
  const paired = [...new Set(list.filter(c => PAIR_KINDS.includes(c.kind)).flatMap(c => [c.a, c.b]).filter(ref => ref?.kind === 'figure').map(ref => ref.index))];
  const skin = settleScene(world, list, kept, paired);   // 978 round 3: clearing, the contact solves, then the judge
  const reported = reportScene(state, built, {halo, world});
  reported.report.push(...skin.lines);   // B-37: the real skin judges a solved scene (the one 0.5 cm limit)
  return {...reported, moves, skinPast: skin.past};
}

/** Measure a scene's constraints on its entities as posed, without solving: the report lines and the count missed. */
export function reportScene(state, built, {halo = false, world = solveWorld(state, built, halo)} = {}) {
  readAsPosed(world);   // 978-R5: the skin as posed, so a solved scene and its file read again report alike
  const results = resolvedConstraints(state).map(c => measure(world, c));
  const resolved = resolvedConstraints(state);
  state.constraint_report = [...results.map((result, i) => reportLine(i + 1, state.constraints[i], result)), ...collisionLines(world, resolved), ...anchorLines(world, resolved)];   // brief 954: anchor lines in mm
  return {report: state.constraint_report, missed: results.filter(result => !result.met).length};
}
