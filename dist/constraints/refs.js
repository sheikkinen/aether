// The `constraints:` list of a scene (B-18): what may be written, checked when the scene is read, and the references
// in it (`conan`, `octavia.leftShoulder`, `horse.head`, `prop:triceratops.skull`, `[x, y, z]`) turned into the
// entities they name. A constraint says where things are and what touches what; the solver (solve.js) turns it into
// joints, positions and turns.
import {JOINTS} from '../rig.js';
import {jointIdsOfRig} from '../animal-rig.js';
import {ANIMALS} from '../animals.js';
import {contactPoint, propPoints} from '../scene-props.js';
import {checkFingerWord, checkHandWords, BEND_WORDS} from './hands.js';
import {HOLD_WORDS} from './hold.js';

export const MAX_CONSTRAINTS = 32;
const HAND_WORDS = ['elbow', 'knee', 'palm'];

/** Each kind: the keys it takes besides its own, and which of them are required. */
export const KINDS = Object.freeze({
  pose: {required: ['base'], optional: []},
  on_ground: {required: [], optional: ['feet']},
  distance: {required: ['metres'], optional: []},
  left_of: {required: [], optional: ['from', 'gap']},
  face: {required: ['toward'], optional: []},
  look_at: {required: ['target'], optional: ['offset']},
  reach: {required: ['target'], optional: ['offset', ...HAND_WORDS]},   // B-25: elbow, knee and palm words
  contact: {required: [], optional: ['at', 'offset', 'gap', 'fingers', ...HAND_WORDS]},   // B-27: fingers up, forward or down
  attach: {required: ['to'], optional: ['gap']},
  sag: {required: ['strength'], optional: ['side']},       // B-21 pose qualities, each on one figure with a strength 0-1
  twist: {required: ['strength', 'side'], optional: []},
  arch: {required: ['strength'], optional: []},
  slump: {required: ['strength'], optional: []},
  sit_on: {required: ['on'], optional: []},                 // B-23: astride an animal, or on a prop's (rest) point
  hold_hands: {required: [], optional: ['grip', 'at', 'offset', 'elbow', 'fingers']},   // B-25: two hands holding, or a hand round a wrist
});
const QUALITY = new Set(['sag', 'twist', 'arch', 'slump']);
const COMMON = ['within'];

/** The named points of a figure besides its joint ids: [joint, offset in metres at the Angel's size, frame joint]. */
export const FIGURE_POINTS = Object.freeze({
  head: ['head', [0, 0.09, 0.03]], face: ['head', [0, 0.085, 0.13]], neck: ['neck', [0, 0.05, 0]],
  chest: ['chest', [0, 0.13, 0.13]], back: ['chest', [0, 0.13, -0.12]], pelvis: ['root', [0, 0, 0]], belly: ['spine', [0, 0.05, 0.14]],
  leftShoulder: ['shoulderL', [0, 0.06, 0], 'chest'], rightShoulder: ['shoulderR', [0, 0.06, 0], 'chest'],
  leftElbow: ['elbowL', [0, 0, 0]], rightElbow: ['elbowR', [0, 0, 0]],
  leftHand: ['wristL', [0, -0.07, 0]], rightHand: ['wristR', [0, -0.07, 0]],
  leftFingertips: ['wristL', [0, -0.17, 0]], rightFingertips: ['wristR', [0, -0.17, 0]],   // B-27: measured on a hand with
  leftHeel: ['wristL', [0, -0.035, 0]], rightHeel: ['wristR', [0, -0.035, 0]],                // finger bones (hand-points.js);
  leftThumb: ['wristL', [0.03, -0.08, 0.01]], rightThumb: ['wristR', [-0.03, -0.08, 0.01]],   // these on one without
  leftHip: ['hipL', [0, 0, 0]], rightHip: ['hipR', [0, 0, 0]], leftKnee: ['kneeL', [0, 0, 0.06]], rightKnee: ['kneeR', [0, 0, 0.06]],
  leftFoot: ['ankleL', [0, -0.105, 0.06]], rightFoot: ['ankleR', [0, -0.105, 0.06]],
  leftWrist: ['wristL', [0, 0, 0]], rightWrist: ['wristR', [0, 0, 0]], leftAnkle: ['ankleL', [0, 0, 0]], rightAnkle: ['ankleR', [0, 0, 0]],
  leftSole: ['ankleL', [0, -0.105, 0.06]], rightSole: ['ankleR', [0, -0.105, 0.06]],   // B-20: where a nail or a footrest meets the body
});

/** The limb each end point moves: root joint, hinge joint and end joint of the chain. */
export const LIMB_OF = Object.freeze({
  leftHand: ['shoulderL', 'elbowL', 'wristL'], rightHand: ['shoulderR', 'elbowR', 'wristR'],
  leftGrip: ['shoulderL', 'elbowL', 'wristL'], rightGrip: ['shoulderR', 'elbowR', 'wristR'],   // B-27: hold.js only (points.js GRIP_POINTS)
  leftFoot: ['hipL', 'kneeL', 'ankleL'], rightFoot: ['hipR', 'kneeR', 'ankleR'],
  wristL: ['shoulderL', 'elbowL', 'wristL'], wristR: ['shoulderR', 'elbowR', 'wristR'],
  ankleL: ['hipL', 'kneeL', 'ankleL'], ankleR: ['hipR', 'kneeR', 'ankleR'],
  leftWrist: ['shoulderL', 'elbowL', 'wristL'], rightWrist: ['shoulderR', 'elbowR', 'wristR'],
  leftAnkle: ['hipL', 'kneeL', 'ankleL'], rightAnkle: ['hipR', 'kneeR', 'ankleR'],
  leftSole: ['hipL', 'kneeL', 'ankleL'], rightSole: ['hipR', 'kneeR', 'ankleR'],
  ...Object.fromEntries(['Fingertips', 'Heel', 'Thumb'].flatMap(part => [['left' + part, ['shoulderL', 'elbowL', 'wristL']], ['right' + part, ['shoulderR', 'elbowR', 'wristR']]])),   // B-27
});

const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const isPoint = value => Array.isArray(value) && value.length === 3 && value.every(n => number(n, -30, 30));
function demand(ok, message) { if (!ok) throw Error(message); }

/** The names a scene's entities answer to: figures by name (any case), by character when only one figure has it, or
 * as figure1..; animals by model when only one has it, or as animal1..; props as prop:<model> or prop1... */
export function entityNames(scene) {
  const names = new Map(), add = (key, entity) => { if (!names.has(key)) names.set(key, entity); };
  (scene.figures || []).forEach((figure, index) => add('figure' + (index + 1), {kind: 'figure', index}));
  (scene.animals || []).forEach((animal, index) => add('animal' + (index + 1), {kind: 'animal', index}));
  (scene.props || []).forEach((prop, index) => add('prop' + (index + 1), {kind: 'prop', index}));
  (scene.figures || []).forEach((figure, index) => add(String(figure.name).toLowerCase(), {kind: 'figure', index}));
  for (const [list, kind, key, prefix] of [[scene.figures || [], 'figure', f => f.character, ''], [scene.animals || [], 'animal', a => a.model, ''],
    [scene.props || [], 'prop', p => p.model, 'prop:']]) {
    list.forEach((item, index) => { if (list.filter(other => key(other) === key(item)).length === 1) add(prefix + key(item), {kind, index}); });
  }
  names.scene = scene;
  return names;
}

/** An entity reference (`conan`, `horse`, `prop:triceratops`): {kind, index}; throws naming the choices. */
export function entityOf(names, text, who) {
  demand(typeof text === 'string', `${who}: expected a figure, animal or prop name`);
  const entity = names.get(text.toLowerCase());
  demand(entity, `${who}: no figure, animal or prop called ${text}; names are ${[...names.keys()].join(', ')}`);
  return entity;
}

/** The point names an entity offers: a figure its named points and joint ids, an animal its joint ids, a prop its
 * named points; every entity also offers centre and top (of its box). */
export function pointNames(scene, {kind, index}) {
  const own = kind === 'figure' ? [...Object.keys(FIGURE_POINTS), ...JOINTS.map(([id]) => id)]
    : kind === 'animal' ? jointIdsOfRig(ANIMALS[scene.animals[index].model].rig) : Object.keys(propPoints(scene.props[index]));
  return [...own, 'centre', 'top'];
}

/** A point reference: a world point [x, y, z], an entity (its root), or entity.point; {kind, index, point} or {kind: 'world', at}. */
export function pointOf(names, value, who) {
  if (isPoint(value)) return {kind: 'world', at: value.slice()};
  demand(!Array.isArray(value), `${who}: one point here, not a list (${JSON.stringify(value).slice(0, 80)}): write one constraint per point`);
  demand(typeof value === 'string' && value.length <= 120, `${who}: a point is [x, y, z] or a name such as conan.rightHand`);
  const dot = value.lastIndexOf('.'), whole = names.get(value.toLowerCase());
  if (whole || dot < 0) return {...entityOf(names, value, who), point: null};
  const entity = entityOf(names, value.slice(0, dot), who), point = value.slice(dot + 1), known = pointNames(names.scene, entity);
  demand(known.includes(point), `${who}: ${value.slice(0, dot)} has no point ${point}; its points are ${known.join(', ')}`);
  return {...entity, point};
}

/** The kind of a raw constraint: its one key naming a kind. */
export function kindOf(raw) {
  const kinds = Object.keys(raw).filter(key => Object.hasOwn(KINDS, key));
  return kinds.length === 1 ? kinds[0] : null;
}

/** A pair of references written as [a, b]. */
function pairOf(value, who) {
  demand(Array.isArray(value) && value.length === 2, `${who}: expected [a, b]`);
  return value;
}

/** Check one constraint's own fields (not its references); `who` names it in messages. */
function checkFields(raw, kind, who) {
  const allowed = new Set([kind, ...KINDS[kind].required, ...KINDS[kind].optional, ...COMMON]);
  for (const key of Object.keys(raw)) demand(allowed.has(key), `${who}: ${kind} takes no ${key}`);
  for (const key of KINDS[kind].required) demand(raw[key] !== undefined, `${who}: ${kind} needs ${key}`);
  demand(raw.within === undefined || number(raw.within, 0, 100), `${who}: within is cm or degrees, 0-100`);
  demand(raw.offset === undefined || isPoint(raw.offset), `${who}: offset must be [x, y, z] metres`);
  demand(raw.gap === undefined || number(raw.gap, 0, 5), `${who}: gap must be 0-5 metres`);
  demand(raw.metres === undefined || number(raw.metres, 0, 10), `${who}: metres must be 0-10`);
  demand(raw.feet === undefined || ['both', 'any'].includes(raw.feet), `${who}: feet must be both or any`);
  demand(raw.from === undefined || raw.from === 'camera', `${who}: left_of is seen from the camera`);
  demand(raw.strength === undefined || number(raw.strength, 0, 1), `${who}: strength must be 0-1`);
  demand(raw.side === undefined || ['left', 'right'].includes(raw.side), `${who}: side must be left or right (the figure's own)`);
}

/** The kinds whose references resolve in one line each, by the kind's name. */
const ONE_LINE = {
  face: (raw, {point, entity}) => ({who: entity(raw.face), toward: point(raw.toward)}),
  look_at: (raw, {point, entity}) => ({who: entity(raw.look_at), target: point(raw.target)}),
  reach: (raw, {point, who}) => ({end: limbEnd(point(raw.reach), who), target: point(raw.target)}),
  sit_on: (raw, {point, entity, names, who}) => ({who: figureOnly(entity(raw.sit_on), who, 'sit_on'), on: seatRef(point(raw.on), names.scene, who)}),
};

/** The references of a constraint, resolved: {kind, ...}; throws on an unknown name or a point that is not a limb's end. */
export function resolveConstraint(raw, names, poseKeys, who = 'Constraint') {
  demand(raw && typeof raw === 'object' && !Array.isArray(raw), `${who}: not a constraint`);
  const kind = kindOf(raw);
  demand(kind, `${who}: name one kind of ${Object.keys(KINDS).join(', ')}`);
  checkFields(raw, kind, who);
  const point = value => pointOf(names, value, who), entity = value => entityOf(names, value, who);
  const extra = {offset: raw.offset ?? [0, 0, 0], within: raw.within};
  if (kind === 'pose') {
    demand(raw.base === 'rest' || poseKeys.includes(raw.base), `${who}: base must be rest or one of ${poseKeys.join(', ')}`);
    return {kind, who: figureOnly(entity(raw.pose), who), base: raw.base, ...extra};
  }
  if (QUALITY.has(kind)) return {kind, who: figureOnly(entity(raw[kind]), who, kind), strength: raw.strength, side: raw.side ?? null, ...extra};
  if (kind === 'on_ground') return {kind, who: entity(raw.on_ground), feet: raw.feet ?? 'any', ...extra};
  if (kind === 'distance' || kind === 'left_of') {
    const [a, b] = pairOf(raw[kind], who).map(point);
    return {kind, a, b, metres: raw.metres, gap: raw.gap ?? 0.25, ...extra};
  }
  if (kind === 'reach') return withHandWords(raw, {kind, ...ONE_LINE.reach(raw, {point, who}), ...extra}, [limbEnd(point(raw.reach), who)], point, who);
  if (kind in ONE_LINE) return {kind, ...ONE_LINE[kind](raw, {point, entity, names, who}), ...extra};
  if (kind === 'attach') return attachOf(raw, names, point, who, extra);
  if (kind === 'hold_hands') return holdOf(raw, point, who, extra);
  return contactOf(raw, point, who, extra);
}

/** A contact: two points, one a hand or foot, meeting at `at` (else halfway), with its hand words. */
function contactOf(raw, point, who, extra) {
  const [a, b] = pairOf(raw.contact, who).map(point);
  demand(isLimbEnd(a) || isLimbEnd(b), `${who}: contact needs a hand or foot on one side`);
  const c = {kind: 'contact', a, b, at: raw.at === undefined ? null : point(raw.at), gap: raw.gap ?? 0.03, ...extra};
  return withHandWords(raw, c, [a, b], point, who);
}

/** A reach or contact with its hand words (B-25), checked against the figure ends it moves: elbow, knee, palm (a word or
 * {toward: <point>} resolved). */
function withHandWords(raw, c, ends, point, who) {
  checkHandWords(raw, ends.filter(end => end.kind === 'figure'), who);
  checkFingerWord(raw, ends, who);
  const palm = raw.palm?.toward !== undefined ? {toward: point(raw.palm.toward)} : raw.palm;
  return {...c, elbow: raw.elbow ?? null, knee: raw.knee ?? null, palm: palm ?? null, fingers: raw.fingers ?? null};
}

/** A hold_hands (B-25): two figure hands (or wrists), each on its own arm; the grip one of clasp, interlaced, wrist. */
function holdOf(raw, point, who, extra) {
  const [a, b] = pairOf(raw.hold_hands, who).map(point);
  const hand = ref => ref.kind === 'figure' && /^(left|right)(Hand|Wrist)$|^wrist[LR]$/.test(ref.point ?? '');
  demand(hand(a) && hand(b), `${who}: hold_hands joins two hands, such as [seraph.leftHand, conan.rightHand]`);
  demand(a.index !== b.index || /^left|L$/.test(a.point) !== /^left|L$/.test(b.point), `${who}: hold_hands needs two different hands`);
  demand(raw.grip === undefined || HOLD_WORDS.includes(raw.grip), `${who}: grip is one of ${HOLD_WORDS.join(', ')}`);
  demand(raw.elbow === undefined || BEND_WORDS.includes(raw.elbow), `${who}: elbow is one of ${BEND_WORDS.join(', ')}`);
  checkFingerWord(raw, [a, b], who);
  return {kind: 'hold_hands', a, b, grip: raw.grip ?? 'clasp', at: raw.at === undefined ? null : point(raw.at), elbow: raw.elbow ?? null, fingers: raw.fingers ?? null, ...extra};
}

/** What a figure sits on: an animal (its saddle), or a prop's point (its first rest point when none is named). */
function seatRef(ref, scene, who) {
  if (ref.kind === 'animal' && !ref.point) return ref;
  demand(ref.kind === 'prop', `${who}: sit_on is on an animal (horse) or a prop's point (prop:bench.seat)`);
  if (ref.point) return ref;
  const rest = Object.entries(propPoints(scene.props[ref.index])).find(([, spot]) => contactPoint(spot).kind === 'rest')?.[0];
  demand(rest, `${who}: ${scene.props[ref.index].model} has no rest point to sit on; name one of its points (on: prop:<model>.<point>)`);
  return {...ref, point: rest};
}

const figureOnly = (entity, who, what = 'a pose') => { demand(entity.kind === 'figure', `${who}: only a figure takes ${what}`); return entity; };
const isLimbEnd = ref => (ref.kind === 'figure' && Object.hasOwn(LIMB_OF, ref.point)) || (ref.kind === 'animal' && /Foot[LR]$/.test(ref.point ?? ''));

/** A reach's end: a figure's hand or foot, or an animal's foot. */
function limbEnd(ref, who) {
  demand(isLimbEnd(ref), `${who}: reach moves a hand or foot (leftHand, rightHand, leftFoot, rightFoot, or an animal's frontFootL...)`);
  return ref;
}

/** An attach (B-20): one figure's wrists, ankles, soles, hands or feet (one, or a list side by side) fixed to a point;
 * the point's kind (a prop's contact point: pin, rest or grip; else pin) says how. */
function attachOf(raw, names, point, who, extra) {
  const list = Array.isArray(raw.attach) ? raw.attach : [raw.attach];
  demand(list.length >= 1 && list.length <= 4, `${who}: attach names one body part or a list of up to 4`);
  const parts = list.map(point);
  for (const part of parts) demand(part.kind === 'figure' && Object.hasOwn(LIMB_OF, part.point ?? ''), `${who}: attach fixes a figure's wrist, ankle, sole, hand or foot (leftWrist, rightAnkle, leftSole, ...)`);
  demand(parts.every(part => part.index === parts[0].index), `${who}: the parts of one attach belong to one figure`);
  const to = point(raw.to), spot = to.kind === 'prop' ? contactPoint(propPoints(names.scene.props[to.index])[to.point] ?? [0, 0, 0]) : null;
  demand(raw.gap === undefined || raw.gap <= 0.5, `${who}: gap must be 0-0.5 metres`);
  return {kind: 'attach', parts, to, how: spot?.kind ?? 'pin', facing: spot?.facing ?? null, gap: raw.gap ?? 0.1, ...extra};
}

/** A figure takes each quality once, and not both arch and slump (one bends the trunk back, the other forward). */
function checkQualities(resolved, scene) {
  const seen = new Set();
  resolved.forEach((c, i) => {
    if (!QUALITY.has(c.kind)) return;
    const name = scene.figures[c.who.index].name, key = `${c.who.index}:${c.kind}`;
    demand(!seen.has(key), `Constraint ${i + 1}: ${name} already has a ${c.kind}`);
    const other = c.kind === 'arch' ? 'slump' : c.kind === 'slump' ? 'arch' : null;
    demand(!other || !seen.has(`${c.who.index}:${other}`), `Constraint ${i + 1}: ${name} cannot both arch and slump`);
    seen.add(key);
  });
}

/** Check a scene's constraints against its figures, animals and props; returns a copy as written. */
export function readConstraints(list, scene, poseKeys) {
  demand(Array.isArray(list) && list.length <= MAX_CONSTRAINTS, `constraints must be a list of at most ${MAX_CONSTRAINTS}`);
  const names = entityNames(scene), resolved = list.map((raw, i) => resolveConstraint(raw, names, poseKeys, `Constraint ${i + 1}`));
  checkQualities(resolved, scene);
  return structuredClone(list);
}
