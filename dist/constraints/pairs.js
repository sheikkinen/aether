// The pair words (B-32): embrace, kiss and carry, each two figures and a few words. Each runs in the solve's phases as
// its stages say (solve.js PHASES): placing the pair with the other placements, its arms with the limbs, its heads after
// the looks; a stage a word has not got is skipped. A kiss in a pair an embrace already places does not place it again.
import {embraceMiss, embraceTouches, placeEmbrace, wrapAgain, wrapArms} from './embrace.js';
import {kissHeads, kissMiss, kissTouches, placeKiss} from './kiss.js';
import {carryMiss, carryPair, carryTouches, holdCarry} from './carry.js';

export const PAIR_KINDS = Object.freeze(['embrace', 'kiss', 'carry']);

/** Each word's stages, by the phase token each runs in. */
const STAGES = {
  embrace: {pair_place: placeEmbrace, pair_limbs: wrapArms},
  kiss: {pair_place: placeKiss, pair_heads: kissHeads},
  carry: {pair_place: carryPair},
};

/** How each word is held again once a later move has drifted it off (the clearing pass, 978 round 2): the kiss by its
 * head search (keeping `avoid` low), the embrace and the carry by their own lighter holds, the poses kept. */
const HOLDS = {
  embrace: (world, c) => wrapAgain(world, c),
  kiss: (world, c, avoid) => kissHeads(world, c, world.list, avoid),
  carry: (world, c) => holdCarry(world, c),
};

/** The way a pair constraint is held again after a later move; `avoid` as for a stage. */
export const pairHold = (world, c, avoid) => () => HOLDS[c.kind](world, c, avoid);

/** The phase tokens a pair constraint runs in. */
export const pairPhases = c => Object.keys(STAGES[c.kind] ?? {});

/** The way a pair constraint meets one stage. */
export const pairStage = (world, c, token) => () => STAGES[c.kind][token](world, c, world.list);

/** How far a pair constraint is from met. */
export const PAIR_MEASURES = {embrace: embraceMiss, kiss: kissMiss, carry: carryMiss};

const TOUCHES = {embrace: embraceTouches, carry: carryTouches, kiss: kissTouches};

/** The parts each pair word in `list` brings together (B-37 phase 4: declared, so the clearing pass holds exactly these
 * at 0): [{a: [figure index, Set of segments], b: [...]}] read as a ball gap, or [{parts: [[figure index, segment]],
 * gap: () => metres}] read by the word itself (the kiss's lips). */
export const declaredTouches = (world, list) => list.filter(c => TOUCHES[c.kind]).flatMap(c => TOUCHES[c.kind](world, c));

/** The figures a constraint moves after the limbs: a pose quality's or a look's figure, a kiss's two. */
const movedBy = c => (c.kind === 'kiss' ? [c.a, c.b] : [c.who]).filter(ref => ref?.kind === 'figure').map(ref => ref.index);

/** After a later constraint moved its figures (`c`), hold every met embrace (in `kept`) of those figures again (B-33),
 * so a quality, a kiss or a look is judged with the arms still round the partner. */
export function holdEmbraces(world, kept, c) {
  const moved = new Set(movedBy(c));
  for (const embrace of kept.filter(other => other.kind === 'embrace' && other !== c && (moved.has(other.a.index) || moved.has(other.b.index)))) wrapAgain(world, embrace);
}
