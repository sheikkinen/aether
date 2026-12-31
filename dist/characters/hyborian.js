// A Hyborian woman and man (B-29): rigged MakeHuman bodies (CC0 base mesh, skins and hair) built by game-engine
// tools/aether/make_body.py and turned into models by tools/glb-to-character.mjs. Their bones are the MPFB game_engine
// rig's, with the driven ones named as Conan's, so they pose, grip (the finger finder) and settle as he does. The
// models are not part of the repository: put hyborian-woman, hyborian-man and hyborian-man-plain (.json/.bin), with their skins, in
// dist/models/; until then they cannot be chosen. Each skin is one baked picture; the first is the default, a figure's
// `skin` chooses another.
import {bakedMaterial, makeSkinnedBody} from '../skinned.js';

/** The body on a rig, from its loaded model and the skin chosen. */
export function makeHyborianBody(THREE, rig, model) {
  if (model.skin) rig.bakedMaterial = bakedMaterial(THREE, model.skin);
  return makeSkinnedBody(THREE, rig, model, new THREE.MeshStandardMaterial({color: 0xc4a084, roughness: 0.8}));
}

/** The skins of a Hyborian body: its own baked MakeHuman skin first, then drawn in the Conan books' house style (line
 * and skin colour only; game-engine tools/aether/drawn_skin). */
export const skinsFor = id => [{id: 'realistic', name: 'Realistic', file: `models/${id}-skin-realistic.png`},
  {id: 'drawn', name: 'Drawn, Conan books', file: `models/${id}-skin-drawn.png`}];

/** The Hyborian woman: 26, lithe and strong, 1.67 m, dark hair in a ponytail. */
export const WOMAN = {
  id: 'hyborian-woman',
  name: 'Hyborian woman',
  description: 'Skinned human body, a lithe strong woman',
  scale: 0.98,                       // her leg against the Angel's (tools/glb-to-character.mjs prints it)
  reference: null,
  model: 'models/hyborian-woman',
  skins: skinsFor('hyborian-woman'),
  prompt: 'A lithe, strong young woman with dark hair tied back.',
  build: makeHyborianBody,
};

/** The Hyborian man: 32, heavily muscled, 1.88 m, short dark hair. */
export const MAN = {
  id: 'hyborian-man',
  name: 'Hyborian man',
  description: 'Skinned human body, a muscular man',
  scale: 1.148,
  reference: null,
  model: 'models/hyborian-man',
  skins: skinsFor('hyborian-man'),
  prompt: 'A tall, muscular man with short dark hair.',
  build: makeHyborianBody,
};

/** The Hyborian man built without genitals (make_body.py --no-genitals), for the genital prop (props: [{prop: genitals}]). */
export const MAN_PLAIN = {
  ...MAN,
  id: 'hyborian-man-plain',
  name: 'Hyborian man, no genitals',
  description: 'Skinned human body, a muscular man, built without genitals for the genital prop',
  model: 'models/hyborian-man-plain',
  skins: skinsFor('hyborian-man-plain'),
};
