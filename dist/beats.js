// Shot lists (B-23): a scene's `beats:`, up to eight pictures of one set and cast, each `{name, shot, narration?,
// constraints?, animals?}`. A beat inherits the whole scene; its constraints are added to the scene's, or replace the
// scene's constraint of the same kind on the same target; its animals change the scene's animal of the same model, or
// are added. The fields follow a game-engine cut-scene plan's frames (`id` → name, `shot`, `positions` → constraints,
// `narration`), so a plan converts by a small table (docs/cutscene-to-aether.md).

import {kindOf} from './constraints/refs.js';

export const MAX_BEATS = 8;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;   // a beat's name is its output folder
const FIELDS = new Set(['name', 'shot', 'narration', 'constraints', 'animals']);

function demand(ok, message) { if (!ok) throw Error(message); }

/** The key a constraint is replaced by: its kind and what it is on (`face:conan`, `distance:["conan","nefertiti"]`). */
const constraintKey = raw => {
  const kind = kindOf(raw);
  return `${kind}:${JSON.stringify(raw[kind]).toLowerCase()}`;
};

/** The scene's constraints with a beat's: same kind on the same target replaces, anything else is added. */
export function mergeConstraints(scene = [], beat = []) {
  const replaced = new Map(beat.map(raw => [constraintKey(raw), raw])), kept = scene.filter(raw => !replaced.has(constraintKey(raw)));
  return [...kept, ...beat].map(raw => structuredClone(raw));
}

/** The scene's animals with a beat's: an entry of the same model takes the beat's values (clip, time, place...), a new
 * model is added whole. */
export function mergeAnimals(scene = [], beat = []) {
  const merged = scene.map(animal => structuredClone(animal));
  for (const change of beat) {
    const own = merged.find(animal => animal.model === change.model);
    if (own) Object.assign(own, structuredClone(change));
    else merged.push(structuredClone(change));
  }
  return merged;
}

/** The scene one beat shows: the set and cast as written, the beat's shot, constraints and animals; no beats, no report. */
export function beatScene(scene, beat) {
  const {beats, constraint_report, camera = {}, ...set} = scene, shown = structuredClone(set);
  shown.camera = {...(camera.projection ? {projection: camera.projection} : {}), ...(camera.orthoScale ? {orthoScale: camera.orthoScale} : {}), shot: beat.shot};
  if (beat.constraints) shown.constraints = mergeConstraints(set.constraints, beat.constraints);
  if (beat.animals) shown.animals = mergeAnimals(set.animals, beat.animals);
  return shown;
}

/** One beat's own fields as written, checked for shape; `who` names it in messages. */
function readBeat(raw, who, names) {
  demand(raw && typeof raw === 'object' && !Array.isArray(raw), `${who}: a beat is {name, shot, narration?, constraints?, animals?}`);
  for (const key of Object.keys(raw)) demand(FIELDS.has(key), `${who}: a beat takes no ${key} (it takes name, shot, narration, constraints, animals)`);
  demand(typeof raw.name === 'string' && NAME.test(raw.name), `${who}: name must be 1-40 letters, digits, - or _ (it names the beat's folder)`);
  demand(!names.has(raw.name), `${who}: another beat is already called ${raw.name}`);
  names.add(raw.name);
  demand(raw.shot !== undefined, `${who} (${raw.name}): needs a shot, such as "medium two-shot, on conan and olgerd"`);
  demand(raw.narration === undefined || typeof raw.narration === 'boolean', `${who} (${raw.name}): narration must be true or false`);
  demand(raw.constraints === undefined || Array.isArray(raw.constraints), `${who} (${raw.name}): constraints must be a list`);
  demand(raw.animals === undefined || Array.isArray(raw.animals), `${who} (${raw.name}): animals must be a list`);
  return structuredClone(raw);
}

/** Check a scene's beats: each beat's shape, then the scene it shows by `check(scene)` (the scene reader), whose
 * message is given with the beat's name. Returns the beats as written. */
export function readBeats(list, scene, check) {
  demand(Array.isArray(list) && list.length >= 1 && list.length <= MAX_BEATS, `beats must be a list of 1 to ${MAX_BEATS}`);
  const names = new Set();
  return list.map((raw, i) => {
    const who = `Beat ${i + 1}`, beat = readBeat(raw, who, names);
    try { check(beatScene(scene, beat)); } catch (error) { throw Error(`${who} (${beat.name}): ${error.message}`); }
    return beat;
  });
}
