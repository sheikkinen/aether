// The pair words (B-32): embrace, kiss and carry, each two figures and a few words. Each runs in the solve's phases as
// its stages say (solve.js PHASES): placing the pair with the other placements, its arms with the limbs, its heads after
// the looks; a stage a word has not got is skipped. A kiss in a pair an embrace already places does not place it again.
import {embraceMiss, placeEmbrace, wrapArms} from './embrace.js';
import {kissHeads, kissMiss, placeKiss} from './kiss.js';
import {carryMiss, carryPair} from './carry.js';

export const PAIR_KINDS = Object.freeze(['embrace', 'kiss', 'carry']);

/** Each word's stages, by the phase token each runs in. */
const STAGES = {
  embrace: {pair_place: placeEmbrace, pair_limbs: wrapArms},
  kiss: {pair_place: placeKiss, pair_heads: kissHeads},
  carry: {pair_place: carryPair},
};

/** The phase tokens a pair constraint runs in. */
export const pairPhases = c => Object.keys(STAGES[c.kind] ?? {});

/** The way a pair constraint meets one stage. */
export const pairStage = (world, c, token) => () => STAGES[c.kind][token](world, c, world.list);

/** How far a pair constraint is from met. */
export const PAIR_MEASURES = {embrace: embraceMiss, kiss: kissMiss, carry: carryMiss};
