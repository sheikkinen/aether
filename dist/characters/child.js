// A child (B-39): a rigged MakeHuman girl of nine (CC0 base mesh, skin, hair, casual suit and shoes), built by game-engine
// tools/aether/make_body.py --age 9 --clothes ... and turned into a model by tools/glb-to-character.mjs. Her bones are the
// MPFB game_engine rig's, as the Hyborian bodies', so every pose, grip and motion works on her. The model is not part of
// the repository: put child.json, child.bin and child-skin-realistic.png in dist/models/; until then a mannequin stands in.
import {makeHyborianBody} from './hyborian.js';

/** The child: nine years old, 1.21 m, a ponytail, dressed in a casual suit and shoes. */
export const CHARACTER = {
  id: 'child',
  name: 'Child',
  description: 'Skinned human body, a girl of nine, dressed',
  scale: 0.686,                      // her leg against the Angel's (tools/glb-to-character.mjs prints it)
  heights: [0.9, 1.6],               // the figure's `height:` range in metres: a child, not an adult's 1.4-2.1
  reference: null,
  model: 'models/child',
  skins: [{id: 'realistic', name: 'Realistic', file: 'models/child-skin-realistic.png'}],
  prompt: 'A girl of about nine with her hair in a ponytail, in a casual suit and shoes.',
  build: makeHyborianBody,
};
