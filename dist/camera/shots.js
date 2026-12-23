// Typical film viewpoints (B-19): the shot sizes, angles, sides and lenses a scene's `camera.shot:` may name, and the
// reading of the camera entry with them. A shot is solved into the camera's position, target, fov and roll by
// frame.js; this file only says what may be written and checks it, so a model can write "close-up, low angle, on Kali".
import {entityNames, entityOf, pointOf} from '../constraints/refs.js';

/** Each shot size: menu label, the span it frames (top and bottom landmark of a figure), how much of the frame's height
 * the span fills, and how many subjects it takes. `box` frames the subject's whole box; `scene` the whole scene's. */
export const SHOT_SIZES = Object.freeze({
  'extreme-close-up': {label: 'Extreme close-up', top: 'brow', bottom: 'underEyes', fill: .55},
  'close-up': {label: 'Close-up', top: 'headTop', bottom: 'chin', fill: .8},
  'medium-close-up': {label: 'Medium close-up', top: 'headTop', bottom: 'chest', fill: .88},
  'medium': {label: 'Medium shot', top: 'headTop', bottom: 'waist', fill: .88},
  'cowboy': {label: 'Cowboy shot', top: 'headTop', bottom: 'midThigh', fill: .9},
  'full': {label: 'Full shot', box: true, fill: .85},
  'wide': {label: 'Wide shot', box: true, fill: .35},
  'extreme-wide': {label: 'Extreme wide', scene: true, fill: .25},   // the whole scene, small in its surroundings
  'two-shot': {label: 'Two-shot (full)', box: true, fill: .85, subjects: 2},   // B-23: full by default; medium and close frame the pair tighter
  'cowboy-two-shot': {label: 'Cowboy two-shot (knees up)', top: 'headTop', bottom: 'knees', fill: .9, subjects: 2},   // B-24
  'medium-two-shot': {label: 'Medium two-shot', top: 'headTop', bottom: 'waist', fill: .88, subjects: 2},
  'close-two-shot': {label: 'Close two-shot', top: 'headTop', bottom: 'chest', fill: .88, subjects: 2},
  'over-the-shoulder': {label: 'Over the shoulder', top: 'headTop', bottom: 'chest', fill: .7, subjects: 2},
});

/** Each angle: menu label and the camera's elevation in degrees above the frame's centre (eye level: the subject's eyes). */
export const ANGLES = Object.freeze({
  'eye-level': {label: 'Eye level', eyes: true},
  'high': {label: 'High angle (30° down)', elevation: 30},
  'low': {label: 'Low angle (30° up)', elevation: -30},
  'birds-eye': {label: "Bird's eye (straight down)", elevation: 88, overhead: true},
  'worms-eye': {label: "Worm's eye (from the floor)", floor: true, overhead: true},   // the camera on the floor, at most 75° up
  'dutch': {label: 'Dutch angle (rolled)', eyes: true},
});

/** Each side: menu label and the camera's turn in degrees from the subject's front, toward its own left. For a pair
 * (`pair`, B-23) the turn is from the pair's own front, square to the line between them: front and both profiles look
 * across that line, so both faces show; three-quarter turns a little, so neither hides the other. */
export const SIDES = Object.freeze({
  'front': {label: 'Front', turn: 0, pair: 0},
  'three-quarter-left': {label: 'Three-quarter left', turn: 45, pair: 30},
  'three-quarter-right': {label: 'Three-quarter right', turn: -45, pair: -30},
  'profile-left': {label: 'Profile left', turn: 90, pair: 0},
  'profile-right': {label: 'Profile right', turn: -90, pair: 0},
  'behind': {label: 'From behind', turn: 180, pair: 180},
});

/** Each lens: menu label and vertical field of view in degrees. */
export const LENSES = Object.freeze({
  wide: {label: 'Wide (fov 70)', fov: 70},
  normal: {label: 'Normal (fov 40)', fov: 40},
  telephoto: {label: 'Telephoto (fov 20)', fov: 20},
});

/** The Dutch angle's roll choices in degrees: positive turns the picture counter-clockwise (the horizon falls left). */
export const DUTCH_ROLLS = [10, 15, 25, -10, -15, -25];
export const MAX_ROLL = 45;

// Short forms a model or a person may write, turned into the names above.
const ALIASES = {ecu: 'extreme-close-up', cu: 'close-up', closeup: 'close-up', mcu: 'medium-close-up', ms: 'medium', 'medium-shot': 'medium',
  'cowboy-shot': 'cowboy', 'american': 'cowboy', 'full-shot': 'full', 'long': 'full', 'wide-shot': 'wide', ws: 'wide', ews: 'extreme-wide',
  'extreme-wide-shot': 'extreme-wide', 'establishing': 'extreme-wide', ots: 'over-the-shoulder', 'two': 'two-shot', 'full-two-shot': 'two-shot', 'medium-two': 'medium-two-shot', 'cowboy-two': 'cowboy-two-shot', 'knees-up-two-shot': 'cowboy-two-shot', 'american-two-shot': 'cowboy-two-shot', 'close-two': 'close-two-shot', 'tight-two-shot': 'close-two-shot', 'eye': 'eye-level',
  'high-angle': 'high', 'low-angle': 'low', 'birds-eye-view': 'birds-eye', 'overhead': 'birds-eye', 'worms-eye-view': 'worms-eye',
  'three-quarter': 'three-quarter-left', 'profile': 'profile-left', 'back': 'behind', 'from-behind': 'behind', 'rear': 'behind',
  'tele': 'telephoto', 'wide-angle': 'wide'};

const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
function demand(ok, message) { if (!ok) throw Error(message); }
const choices = table => Object.keys(table).join(', ');

/** A written word as a table key: lower case, apostrophes gone, spaces as hyphens, an alias turned into its name. */
function keyOf(word) {
  const key = String(word).trim().toLowerCase().replace(/['’]/g, '').replace(/[\s_]+/g, '-');
  return ALIASES[key] ?? key;
}

/** The Dutch roll written in words ("dutch", "dutch right", "dutch 25 left"): degrees, positive to the left. */
function dutchOf(text) {
  const degrees = Number(/(\d+(?:\.\d+)?)/.exec(text)?.[1] ?? 15);
  return /right/.test(text) ? -degrees : degrees;
}

/** Where one shot word goes ({lens}, {angle, dutch} or {size|angle|side}), or null when it is none of them. */
function wordSlot(part) {
  const lens = keyOf(part.replace(/\s*lens$/i, ''));   // "wide" alone is a shot size; "wide lens" the lens
  if (/^dutch(\s+angle)?(\s+\d+(\.\d+)?)?(\s+(left|right))?$/i.test(part)) return {angle: 'dutch', dutch: dutchOf(part.toLowerCase())};
  if (LENSES[lens] && (/lens$/i.test(part) || !SHOT_SIZES[lens])) return {lens};
  const key = keyOf(part);
  const slot = SHOT_SIZES[key] ? 'size' : ANGLES[key] ? 'angle' : SIDES[key] ? 'side' : null;
  return slot ? {[slot]: key} : null;
}

/** A part of words with no commas ("wide eye-level front"), read as the longest shot words from the left (B-23). */
function splitBySpaces(part) {
  if (wordSlot(part)) return [part];
  const tokens = part.split(/\s+/), words = [];
  for (let i = 0; i < tokens.length;) {
    const size = [4, 3, 2, 1].find(n => i + n <= tokens.length && wordSlot(tokens.slice(i, i + n).join(' ')));
    if (!size) return [part];   // not shot words at all: the error names the whole part
    words.push(tokens.slice(i, i + size).join(' '));
    i += size;
  }
  return words;
}

/** A shot written as one line ("close-up, low angle, three-quarter left, on Kali"): the same as its object form.
 * Commas may be left out: "wide eye-level front on kali" reads the same. */
export function shotFromWords(text) {
  const shot = {};
  const parts = text.split(',').map(word => word.trim()).filter(Boolean)
    .flatMap(part => /^on\s/i.test(part) ? [part] : part.split(/\s+(?=on\s)/i));   // "close-up on kali" reads as "close-up, on kali"
  for (const part of parts.flatMap(part => /^on\s/i.test(part) ? [part] : splitBySpaces(part))) {
    const on = /^on\s+(.+)$/i.exec(part);
    if (on) {
      const names = on[1].split(/\s+and\s+|\s*&\s*/i).map(name => name.trim());
      shot.subject = names.length > 1 ? names : names[0];
      continue;
    }
    const slot = wordSlot(part);
    demand(slot, `camera.shot: "${part}" is not a shot size (${choices(SHOT_SIZES)}), angle (${choices(ANGLES)}), side (${choices(SIDES)}) or lens (${choices(LENSES)}). Write the words split by commas with the subject last: "medium two-shot, low angle, on conan and nefertiti"`);
    Object.assign(shot, slot);
  }
  return shot;
}

/** One of a table's names, or the default when absent; anything else is an error naming the choices. */
function pick(table, value, fallback, what) {
  if (value === undefined) return fallback;
  const key = keyOf(value);
  demand(Object.hasOwn(table, key), `camera.shot: ${what} must be one of ${choices(table)} (not ${value})`);
  return key;
}

export const PART_SIZES = Object.freeze(['close-up', 'extreme-close-up']);   // B-25: the sizes that frame a body part

/** Whether a subject names a part of an entity (`seraph.leftHand`) rather than the entity itself. */
export const isPart = (names, name) => typeof name === 'string' && name.includes('.') && !names.has(name.toLowerCase());

/** Check a body-part subject (B-25): one part or two (`on a.leftHand and b.rightHand`), each a point of its entity, at a
 * close-up or extreme close-up. */
function readParts(list, size, names) {
  demand(PART_SIZES.includes(size), `camera.shot: a part (${list.join(', ')}) is framed at close-up or extreme-close-up, not ${size}`);
  demand(list.length <= 2, 'camera.shot: frame one part or two: "close-up, on seraph.leftHand and devil.rightHand"');
  list.forEach(name => pointOf(names, name, `camera.shot subject ${name}`));
  return list.length === 2 ? list.slice() : list[0];
}

/** Check the subject (one name, or two for a two-shot and over the shoulder) against the scene's entities. */
function readSubject(subject, size, scene) {
  const two = SHOT_SIZES[size].subjects === 2, names = entityNames(scene);
  if (SHOT_SIZES[size].scene && subject === undefined) return undefined;   // the extreme wide frames the whole scene
  if ([].concat(subject).some(name => isPart(names, name))) return readParts([].concat(subject), size, names);
  const list = Array.isArray(subject) ? subject : [subject];
  demand(list.length === (two ? 2 : 1) && list.every(name => typeof name === 'string' && name.length),
    two ? `camera.shot: a ${size} needs two subjects: end the words with "on <a> and <b>"` : `camera.shot: a ${size} needs one subject: end the words with "on <name>" (a figure, animal or prop name)`);
  list.forEach(name => entityOf(names, name, `camera.shot subject ${name}`));
  demand(!two || list[0].toLowerCase() !== list[1].toLowerCase(), `camera.shot: a ${size} needs two different subjects`);
  return two ? list.slice() : list[0];
}

/** Check a `camera.shot:` entry (an object, or a line of words) against the scene and return it in its object form. */
export function readShot(raw, scene) {
  const shot = typeof raw === 'string' ? shotFromWords(raw) : raw;
  demand(shot && typeof shot === 'object' && !Array.isArray(shot), 'camera.shot must be a shot (size, subject, angle, side, lens) or a line of words');
  const size = pick(SHOT_SIZES, shot.size, undefined, 'size');
  demand(size, `camera.shot needs a size: ${choices(SHOT_SIZES)}`);
  const subject = readSubject(shot.subject, size, scene);
  const angle = pick(ANGLES, shot.angle, 'eye-level', 'angle'), side = pick(SIDES, shot.side, 'front', 'side'), lens = pick(LENSES, shot.lens, 'normal', 'lens');
  const read = {size, ...(subject !== undefined ? {subject} : {}), angle, side, lens};
  if (angle === 'dutch') {
    const dutch = shot.dutch ?? 15;
    demand(number(dutch, -MAX_ROLL, MAX_ROLL) && dutch !== 0, `camera.shot: dutch must be a roll of -${MAX_ROLL} to ${MAX_ROLL} degrees, not 0 (positive: the horizon falls to the left)`);
    read.dutch = dutch;
  }
  return read;
}

const CAMERA_KEYS = new Set(['position', 'target', 'fov', 'projection', 'orthoScale', 'roll', 'shot']);

/** Refuse keys a camera does not have; when they are shot words split off by YAML's commas, show the quoted shot. */
function checkStrayKeys(camera) {
  const stray = Object.keys(camera).filter(key => !CAMERA_KEYS.has(key));
  if (!stray.length) return;
  demand(typeof camera.shot !== 'string', `camera: ${stray.join(', ')} ${stray.length > 1 ? 'are' : 'is'} not part of the camera; quote the shot so its commas stay in it: shot: "${[camera.shot, ...stray].join(', ')}"`);
  demand(false, `camera: ${stray.join(', ')} ${stray.length > 1 ? 'are' : 'is'} not a camera key (${[...CAMERA_KEYS].join(', ')})`);
}

/** Check a scene's camera entry. With `shot:` the numbers may be left out (the solver writes them); `roll` is optional. */
export function readCamera(camera, scene) {
  demand(camera && typeof camera === 'object', 'Invalid camera settings');
  checkStrayKeys(camera);
  const shot = camera.shot === undefined ? null : readShot(camera.shot, scene);
  const entry = shot ? {position: [0, 1.5, 4], target: [0, 1, 0], fov: LENSES[shot.lens].fov, projection: 'perspective', orthoScale: 3.6, ...camera} : camera;
  demand(['perspective', 'orthographic'].includes(entry.projection) && number(entry.fov, 15, 95) && number(entry.orthoScale, .6, 12), 'Invalid camera settings');
  for (const key of ['position', 'target']) demand(Array.isArray(entry[key]) && entry[key].length === 3 && entry[key].every(value => number(value, -30, 30)), 'Invalid camera ' + key);
  demand(Math.hypot(...entry.position.map((value, i) => value - entry.target[i])) >= .1, 'Camera and target overlap');
  demand(entry.roll === undefined || number(entry.roll, -MAX_ROLL, MAX_ROLL), `camera.roll must be -${MAX_ROLL} to ${MAX_ROLL} degrees`);
  const read = {position: entry.position.slice(), target: entry.target.slice(), fov: entry.fov, orthoScale: entry.orthoScale, projection: entry.projection};
  if (entry.roll) read.roll = entry.roll;
  if (shot) read.shot = shot;
  return read;
}
