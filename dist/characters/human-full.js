// Nefertiti with a fuller figure (2026-12-21): the same MakeHuman body as human.js, built with the body's own figure
// keys turned up (fuller breasts, wider hips, narrower waist; game-engine tools/aether/human_body.py, figure "full").
// Its UV map is the plain body's, so the plain body's baked skin fits it. The model is not part of the repository:
// put human-full.json, human-full.bin and human-full-skin.png in dist/models/; until then it cannot be chosen.
import {makeHumanBody} from './human.js';

/** The fuller body's definition. */
export const CHARACTER = {
  id: 'human-full',
  name: 'Nefertiti (full figure)',
  description: 'Skinned human body, fuller figure',
  scale: 1,
  reference: null,
  model: 'models/human-full',
  skin: 'models/human-full-skin.png',
  prompt: 'A young woman with a full figure.',
  build: makeHumanBody,
};
