// The devil props' models (B-30): loading and holding the horns and tail models built in Blender
// (tools/make-devil-props.py). Kept apart from devil-props.js, which measures bodies, so characters.js and
// scene-files.js load them without reaching the overlap code (no import cycle).
import {readModel} from './skinned.js';

export const DEVIL_FILES = {horns: ['models/horns.json', 'models/horns.bin'], tail: ['models/tail.json', 'models/tail.bin']};
export const HORN_SHAPES = ['curved', 'ram', 'straight'];
export const TAIL_SHAPES = ['hang', 'curl', 'raise', 'wrap'];
export const TAIL_TIPS = ['spade', 'plain'];
export const DEVIL_RED = '#6b1512';
export const MODELS = {horns: null, tail: null};

/** Load the horns and tail models by `read(path, kind)` (characters.js loadModels); a missing one leaves its prop unbuilt. */
export async function loadDevilModels(read) {
  for (const [kind, [json, bin]] of Object.entries(DEVIL_FILES)) {
    if (MODELS[kind]) continue;
    const [text, bytes] = await Promise.all([read(json, 'text'), read(bin, 'binary')]);
    if (text && bytes) setDevilModel(kind, {...JSON.parse(text), ...readModel(text, bytes)});
  }
}

/** Use a model already read (tests): its JSON fields with `bones` and `arrays`; null forgets it. */
export function setDevilModel(kind, model) {
  MODELS[kind] = model;
}

/** Whether the model of a devil prop (`horns`, `tail`) is loaded. */
export const hasDevilModel = kind => Boolean(MODELS[kind]);
