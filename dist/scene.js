// The scene, version 2: up to four figures placed in x, y, z, one of them edited at a time (`active`), with the
// camera, output size and pictures. A version 1 file (one figure: character, rootY and joints at the top) reads as
// one figure at x = 0, z = 0.
import * as T from './vendor/three.module.js';
import {defaultState, JOINTS, PRESETS} from './rig.js';
import {CHARACTERS, characterBounds, characterFor, skinsOf} from './characters.js';
import {animalBounds, ANIMALS, MAX_ANIMALS} from './animals.js';
import {jointIdsOfRig} from './animal-rig.js';
import {attachProps, readProps} from './props.js';
import {hasContactPoints, MAX_SCENE_PROPS, readPropPoints, SCENE_PROP_LIST, SCENE_PROPS, scenePropBounds} from './scene-props.js';
import {isLocalName} from './import/local-names.js';
import {expectLocalProp} from './local-props.js';
import {readConstraints} from './constraints/refs.js';
import {readAnchors} from './constraints/anchors.js';
import {LENSES, MAX_ROLL, readCamera, readShot} from './camera/shots.js';
import {withDefaults} from './scene-defaults.js';
import {readBeats} from './beats.js';
import {readHands} from './grips.js';
import {readMouth} from './mouth.js';
import {readLights} from './lights.js';
import {HORSES} from './characters/centaur.js';

export const MAX_FIGURES = 4;
export const REACH = 5;           // metres from the centre a figure may stand, on x and z
export const MAX_HEIGHT = 3;      // the root's height above the floor, as version 1's rootY

/** A figure in the pose `key` (a pose file's id), as `character` (else the pose's own or the plain mannequin), standing at x, z. */
export function poseFigure(key, character, [x, z] = [0, 0]) {
  const pose = defaultState(key);
  return {character: character ?? pose.character ?? 'mannequin', preset: pose.preset, name: pose.name,
    ...(pose.description ? {description: pose.description} : {}), position: [x, pose.rootY, z], joints: pose.joints};
}

/** A new scene holding one figure in the pose `key`. */
export function newScene(key = 'standing', character) {
  const {version, preset, name, character: own, description, rootY, joints, ...rest} = defaultState(key);
  return {version: 2, figures: [poseFigure(key, character ?? own)], active: 0, ...rest};
}

/** The figure being edited. */
export const activeFigure = scene => scene.figures[scene.active];

/** Place a character rig where its figure stands, pose it and hang its props. */
export function placeFigure(rig, figure, halo) {
  rig.actor.position.set(figure.position[0], 0, figure.position[2]);
  rig.apply({rootY: figure.position[1], joints: figure.joints, halo, hands: figure.hands ?? null, mouth: figure.mouth ?? null, horse: figure.horse ?? null});
  attachProps(rig, figure.props, figure.hands ?? null);
}

/** The box around every figure's rig, every animal and every prop. */
export function sceneBounds(rigs, animals = [], props = []) {
  const box = new T.Box3();
  for (const rig of rigs) box.union(characterBounds(rig));
  for (const animal of animals) box.union(animalBounds(animal));
  for (const prop of props) box.union(scenePropBounds(prop));
  return box;
}

/** A new animal entry: the model in a clip at time 0, standing at x, z, turned to face the camera's right. */
export function newAnimal(model, clip, [x, z] = [0, 0]) {
  return {model, clip, time: 0, position: [x, 0, z], turn: 90, size: 1};
}

/** A new prop entry: the model standing at x, z, at its own size, unturned. */
export function newSceneProp(model, [x, z] = [0, 0]) {
  return {model, position: [x, 0, z], turn: 0, size: 1};
}

const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
function demand(ok, message) { if (!ok) throw Error(message); }

function readJoints(joints, who) {
  demand(joints && typeof joints === 'object', `${who}: missing joints`);
  return Object.fromEntries(JOINTS.map(([id]) => {
    const angles = joints[id] ?? [0, 0, 0];
    demand(Array.isArray(angles) && angles.length === 3 && angles.every(angle => number(angle, -180, 180)), `${who}: invalid rotation for ${id}`);
    return [id, angles.slice()];
  }));
}

/** A figure's look: absent means the mannequin, and is kept absent. */
function readLook(look, who) {
  if (look === undefined || look === 'mannequin') return {};
  demand(look === 'bare' || look === 'textured', `${who}: look must be mannequin, bare or textured`);
  return {look};
}

/** A figure's skin: one of its character's skin ids; absent means the default, and is kept absent. */
function readSkin(skin, character, who) {
  if (skin === undefined) return {};
  if (CHARACTERS[character].missing) return typeof skin === 'string' ? {skin: skin.slice(0, 40)} : {};   // checked once its file is open
  const ids = skinsOf(CHARACTERS[character]).map(entry => entry.id);
  demand(ids.includes(skin), ids.length ? `${who}: skin must be one of ${ids.join(', ')}` : `${who}: ${CHARACTERS[character].name} has no skins to choose`);
  return {skin};
}

function readFigure(raw, index, fallback) {
  const who = `Figure ${index + 1}`;
  demand(raw && typeof raw === 'object', `${who}: not a figure`);
  const position = raw.position;
  demand(Array.isArray(position) && position.length === 3 && number(position[0], -REACH, REACH) && number(position[1], 0, MAX_HEIGHT)
    && number(position[2], -REACH, REACH), `${who}: position must be [x, y, z] with x and z from -${REACH} to ${REACH} m and y from 0 to ${MAX_HEIGHT}`);
  const props = readProps(raw.props, who), motion = readMotionEntry(raw.motion, who), character = characterFor(raw, fallback);
  return {character, preset: PRESETS[raw.preset] ? raw.preset : 'custom', name: typeof raw.name === 'string' ? raw.name.slice(0, 100) : 'Figure',
    ...(typeof raw.description === 'string' ? {description: raw.description.slice(0, 2000)} : {}), ...readLook(raw.look, who), ...readSkin(raw.skin, character, who), position: position.slice(), joints: readJoints(raw.joints, who),
    ...(props ? {props} : {}), ...(motion ? {motion} : {}), ...readSettle(raw.settle, who), ...readHeight(raw.height, character, who), ...readHorse(raw.horse, character, who), ...readHands(raw.hands, who), ...readMouth(raw.mouth, who)};
}

/** A figure's own height in metres (B-24): only written when given; 1.4 to 2.1 m, or the character's own `heights`. */
function readHeight(height, character, who) {
  const [low, high] = CHARACTERS[character]?.heights ?? [1.4, 2.1];
  demand(height === undefined || number(height, low, high), `${who}: height must be ${low} to ${high} metres (the figure scales about the floor)`);
  return height === undefined ? {} : {height};
}

/** A centaur's horse (B-39): {model (horse or horse-white), clip, time, joints}; every key optional; only a centaur has one. */
function readHorse(raw, character, who) {
  if (raw === undefined || raw === null) return {};
  demand(CHARACTERS[character]?.animalOf, `${who}: only a centaur has a horse (character: centaur)`);
  demand(typeof raw === 'object' && !Array.isArray(raw), `${who}: horse must be {model, clip, time, joints}`);
  demand(raw.model === undefined || HORSES.includes(raw.model), `${who}: horse.model must be one of ${HORSES.join(', ')}`);
  demand(raw.clip === undefined || (typeof raw.clip === 'string' && raw.clip.length > 0 && raw.clip.length <= 100), `${who}: horse.clip must name one of the horse's clips`);
  demand(raw.time === undefined || number(raw.time, 0, 60), `${who}: horse.time must be 0�60 seconds`);
  const joints = readAnimalJoints(raw.joints, `${who}: horse`, jointIdsOfRig('quaternius'));
  return {horse: {...(raw.model ? {model: raw.model} : {}), ...(raw.clip ? {clip: raw.clip} : {}), ...(raw.time !== undefined ? {time: raw.time} : {}), ...(joints ? {joints} : {})}};
}

/** Whether a figure held by pins or resting settles under its weight (B-20): only `settle: false` is written. */
function readSettle(settle, who) {
  demand(settle === undefined || typeof settle === 'boolean', `${who}: settle must be true or false`);
  return settle === false ? {settle: false} : {};
}

/** A figure's motion: the file its joints were read from, the move in it (optional) and the moment in seconds. */
function readMotionEntry(raw, who) {
  if (raw === undefined || raw === null) return null;
  demand(typeof raw === 'object' && typeof raw.file === 'string' && raw.file.length > 0 && raw.file.length <= 200
    && /\.(bvh|gltf|glb)$/i.test(raw.file), `${who}: motion.file must name a .bvh, .gltf or .glb file`);
  demand(raw.clip === undefined || (typeof raw.clip === 'string' && raw.clip.length <= 100), `${who}: motion.clip must name a move`);
  demand(number(raw.time, 0, 600), `${who}: motion.time must be 0–600 seconds`);
  return {file: raw.file, ...(raw.clip !== undefined ? {clip: raw.clip} : {}), time: raw.time};
}

/** One animal of a scene: a known model, a clip by name, a moment in it, a place, a turn (degrees about the vertical)
 * and a size against its natural one. Whether the clip exists is known only once the model is loaded. */
function readAnimal(raw, index) {
  const who = `Animal ${index + 1}`;
  demand(raw && typeof raw === 'object', `${who}: not an animal`);
  demand(typeof raw.model === 'string' && Object.hasOwn(ANIMALS, raw.model), `${who}: model must be one of ${Object.keys(ANIMALS).join(', ')}`);
  demand(typeof raw.clip === 'string' && raw.clip.length > 0 && raw.clip.length <= 100, `${who}: clip must name one of the model's clips`);
  demand(number(raw.time, 0, 60), `${who}: time must be 0–60 seconds`);
  const position = raw.position;
  demand(Array.isArray(position) && position.length === 3 && number(position[0], -REACH, REACH) && number(position[1], 0, MAX_HEIGHT)
    && number(position[2], -REACH, REACH), `${who}: position must be [x, y, z] like a figure's`);
  demand(number(raw.turn, -360, 360), `${who}: turn must be -360–360 degrees`);
  demand(number(raw.size, .25, 4), `${who}: size must be 0.25–4`);
  const joints = readAnimalJoints(raw.joints, who, jointIdsOfRig(ANIMALS[raw.model].rig));
  return {model: raw.model, clip: raw.clip, time: raw.time, position: position.slice(), turn: raw.turn, size: raw.size, ...(joints ? {joints} : {})};
}

/** An animal's joint turns (B-14): joint id (one of `known`, its rig's) to [x, y, z] degrees; absent or empty gives none. */
function readAnimalJoints(joints, who, known) {
  if (joints === undefined || joints === null) return null;
  demand(typeof joints === 'object' && !Array.isArray(joints), `${who}: joints must map joint names to [x, y, z]`);
  for (const [id, angles] of Object.entries(joints)) {
    demand(known.includes(id), `${who}: unknown joint ${id}; joints are ${known.join(', ')}`);
    demand(Array.isArray(angles) && angles.length === 3 && angles.every(angle => number(angle, -180, 180)), `${who}: invalid rotation for ${id}`);
  }
  const kept = Object.entries(joints).map(([id, angles]) => [id, angles.slice()]);
  return kept.length ? Object.fromEntries(kept) : null;
}

/** One prop of a scene: a known model, a place, a turn (degrees about the vertical) and a size against its own. */
function readSceneProp(raw, index) {
  const who = `Prop ${index + 1}`;
  demand(raw && typeof raw === 'object', `${who}: not a prop`);
  if (isLocalName(raw.model)) expectLocalProp(raw.model);   // B-22: a prop from a file, asked for again when missing
  demand(typeof raw.model === 'string' && Object.hasOwn(SCENE_PROPS, raw.model), `${who}: model must be one of ${SCENE_PROP_LIST.map(prop => prop.id).join(', ')}, or local:<file name>`);
  const position = raw.position;
  demand(Array.isArray(position) && position.length === 3 && number(position[0], -REACH, REACH) && number(position[1], 0, MAX_HEIGHT)
    && number(position[2], -REACH, REACH), `${who}: position must be [x, y, z] like a figure's`);
  demand(number(raw.turn, -360, 360), `${who}: turn must be -360–360 degrees`);
  demand(number(raw.size, .25, 4), `${who}: size must be 0.25–4`);
  const points = readPropPoints(raw.points, who);
  demand(raw.size === 1 || !hasContactPoints({model: raw.model, points}), `${who} (${raw.model}): size must be 1: contact points do not scale with the body`);   // B-21
  return {model: raw.model, position: position.slice(), turn: raw.turn, size: raw.size, ...(points ? {points} : {})};
}

/** The figures of a version 1 or 2 scene object, unchecked shape aside. */
function rawFigures(raw) {
  if (raw.version === 2) return raw.figures;
  demand(number(raw.rootY, 0, MAX_HEIGHT), `rootY must be 0–${MAX_HEIGHT}`);
  return [{...raw, position: [0, raw.rootY, 0]}];
}

/** Check a parsed scene (version 1 or 2) and return it as version 2; `resolutionOk([w, h])` judges the output size. */
export function readScene(written, resolutionOk) {
  const raw = withDefaults(written);   // B-23: every left-out key takes its default
  demand(raw && (raw.version === 1 || raw.version === 2), 'A scene needs figures: a list of 1 to 4 (or the old version: 1 form)');
  const list = rawFigures(raw);
  demand(Array.isArray(list) && list.length >= 1 && list.length <= MAX_FIGURES, `A scene holds 1 to ${MAX_FIGURES} figures`);
  const fallback = raw.version === 2 ? 'mannequin' : 'angel';   // a version 1 file without a character was the Angel
  const figures = list.map((figure, i) => readFigure(figure, i, fallback));
  const active = raw.version === 2 ? raw.active : 0;
  demand(Number.isInteger(active) && active >= 0 && active < figures.length, 'active must name one of the figures');
  const scene = {version: 2, figures, active};
  if (raw.animals !== undefined) {
    demand(Array.isArray(raw.animals) && raw.animals.length <= MAX_ANIMALS, `animals must be a list of at most ${MAX_ANIMALS}`);
    if (raw.animals.length) scene.animals = raw.animals.map(readAnimal);
  }
  if (raw.props !== undefined) {
    demand(Array.isArray(raw.props) && raw.props.length <= MAX_SCENE_PROPS, `props must be a list of at most ${MAX_SCENE_PROPS}`);
    if (raw.props.length) scene.props = raw.props.map(readSceneProp);
  }
  for (const key of ['halo', 'floor', 'skeleton']) { demand(typeof raw[key] === 'boolean', 'Expected boolean for ' + key); scene[key] = raw[key]; }
  demand(Array.isArray(raw.resolution) && raw.resolution.length === 2 && resolutionOk(raw.resolution.map(Number)), 'Unsupported output dimensions');
  scene.resolution = raw.resolution.map(Number);
  scene.camera = readCamera(raw.camera, scene);   // B-19: roll and shot are optional
  readOptional(raw, scene, resolutionOk);
  return scene;
}

/** Read a scene's optional parts after its figures and camera: pictures, close-ups, constraints, beats and the report. */
function readOptional(raw, scene, resolutionOk) {
  if (raw.overlay !== undefined) {
    const overlay = raw.overlay;
    demand(overlay && typeof overlay.file === 'string' && number(overlay.opacity, 0, 1) && typeof overlay.shown === 'boolean', 'overlay needs file, opacity 0–1 and shown');
    scene.overlay = {file: overlay.file.slice(0, 200), opacity: overlay.opacity, shown: overlay.shown};
  }
  if (raw.background !== undefined) { demand(raw.background && typeof raw.background.file === 'string', 'background needs a file'); scene.background = {file: raw.background.file.slice(0, 200)}; }
  if (raw.lights !== undefined) scene.lights = readLights(raw.lights);   // B-34
  if (raw.closeups !== undefined) scene.closeups = readCloseups(raw.closeups, scene);
  if (raw.anchors !== undefined) scene.anchors = readAnchors(raw.anchors, scene);   // brief 954: before constraints, which may name them
  if (raw.constraints !== undefined) scene.constraints = readConstraints(raw.constraints, scene, Object.keys(PRESETS));   // B-18
  if (raw.beats !== undefined) scene.beats = readBeats(raw.beats, scene, shown => readScene(shown, resolutionOk));   // B-23: each beat's scene is read as a scene
  if (raw.constraint_report !== undefined) {
    demand(Array.isArray(raw.constraint_report) && raw.constraint_report.every(line => typeof line === 'string'), 'constraint_report must be a list of lines');
    scene.constraint_report = raw.constraint_report.slice(0, 64).map(line => line.slice(0, 400));
  }
}

export const MAX_CLOSEUPS = 8;

/** Check a scene's close-ups: each the perspective camera it was seen from and its picture file (none until drawn), names unique.
 * A close-up may give a shot instead of a camera (B-25: "close-up, on seraph.leftHand"), solved when the scene is staged. */
export function readCloseups(list, scene = null) {
  demand(Array.isArray(list) && list.length <= MAX_CLOSEUPS, `closeups holds at most ${MAX_CLOSEUPS}`);
  const names = new Set();
  return list.map(raw => {
    demand(raw && typeof raw.name === 'string' && /^.{1,40}$/.test(raw.name) && !names.has(raw.name), 'a close-up needs a unique name of 1-40 characters');
    names.add(raw.name);
    demand(raw.file === undefined || (typeof raw.file === 'string' && raw.file.length > 0), `close-up ${raw.name}: file must be a path`);   // none yet: a place saved before its picture is drawn
    const shot = raw.shot === undefined || !scene ? null : readShot(raw.shot, scene);
    const camera = raw.camera ?? (shot ? {position: [0, 1.5, 1], target: [0, 1, 0], fov: LENSES[shot.lens].fov} : null);   // placed when staged
    demand(camera && number(camera.fov, 5, 95), `close-up ${raw.name} needs a camera with fov 5-95, or a shot`);
    for (const key of ['position', 'target']) demand(Array.isArray(camera[key]) && camera[key].length === 3 && camera[key].every(value => number(value, -30, 30)), `close-up ${raw.name}: invalid camera ${key}`);
    demand(new T.Vector3(...camera.position).distanceTo(new T.Vector3(...camera.target)) >= .05, `close-up ${raw.name}: camera and target overlap`);
    demand(camera.roll === undefined || number(camera.roll, -MAX_ROLL, MAX_ROLL), `close-up ${raw.name}: roll must be -${MAX_ROLL} to ${MAX_ROLL} degrees`);
    const closeup = {name: raw.name, camera: {position: camera.position.slice(), target: camera.target.slice(), fov: camera.fov, ...(camera.roll ? {roll: camera.roll} : {})}};
    if (shot) closeup.shot = shot;
    return raw.file === undefined ? closeup : {...closeup, file: raw.file.slice(0, 200)};
  });
}

/** The figures of any scene object, version 1 included, without checking it. */
export const sceneFigures = scene => scene.version === 2 ? scene.figures : [{character: characterFor(scene, 'angel'), description: scene.description}];

function figureWords(figure, {character, pose}, named) {
  const own = CHARACTERS[figure.character], said = [character ? own.prompt : '', pose ? figure.description : ''].filter(Boolean);
  return said.length && named ? [own.name + ':', ...said].join(' ') : said.join(' ');   // a figure with nothing to say adds nothing
}

// What an animal is doing in each kind of clip, for the prompt; a clip not listed only names the animal.
const CLIP_WORDS = [[/gallop_jump|jump/i, 'leaping'], [/gallop/i, 'galloping'], [/walk/i, 'walking'], [/eat/i, 'grazing'],
  [/kick/i, 'kicking'], [/headbutt/i, 'butting with its head'], [/death/i, 'lying dead'], [/hitreact/i, 'flinching'],
  [/sit/i, 'sitting'], [/idle/i, 'standing']];

/** One sentence per animal in the scene: what it is and, from its clip, what it is doing. */
export function animalWords(scene) {
  return (scene.animals || []).map(({model, clip}) => {
    const doing = CLIP_WORDS.find(([pattern]) => pattern.test(clip))?.[1];
    const words = ANIMALS[model].prompt + (doing ? ' ' + doing : '');
    return words[0].toUpperCase() + words.slice(1) + '.';
  }).join(' ');
}

/** One sentence per prop in the scene: what it is. */
export function scenePropWords(scene) {
  return (scene.props || []).map(({model}) => SCENE_PROPS[model].prompt).map(words => words[0].toUpperCase() + words.slice(1) + '.').join(' ');
}

/** The words for what else is in the scene besides the figures: its animals, then its props. */
const settingWords = scene => [animalWords(scene), scenePropWords(scene)].filter(Boolean).join(' ');

/** The first step's prompt: one figure gives its words, the action, then its pose; several give each figure's words
 * and pose, led by its name, then the action; the animals and props follow. */
export function firstStepPrompt(scene, action, words) {
  const figures = sceneFigures(scene);
  if (figures.length === 1) {
    const [figure] = figures;
    return [words.character ? CHARACTERS[figure.character].prompt : '', action, words.pose ? figure.description : '', settingWords(scene)].filter(Boolean).join(' ');
  }
  return [...figures.map(figure => figureWords(figure, words, true)), action, settingWords(scene)].filter(Boolean).join(' ');
}

/** A later step's own prompt followed by the pose of each figure (named when there are several). */
export function laterStepPrompt(scene, prompt, {pose}) {
  const figures = sceneFigures(scene);
  if (!pose) return prompt;
  return [prompt, ...figures.map(figure => figureWords(figure, {character: false, pose}, figures.length > 1)), settingWords(scene)].filter(Boolean).join(' ');
}
