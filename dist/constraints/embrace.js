// embrace (B-32): `{embrace: [a, b]}` is two figures holding each other. Front (the default): they face, step together
// until their trunks touch, and the first's hands go round the second onto its back (978-R5-01: the shoulder blades
// first, else the waist) while the second's go over its shoulders, round its neck or the top of its back. `how: from_behind`: the first stands at the
// second's back, both facing the same way, and its arms go round the second's waist onto its belly; the second's hands
// lie on the first's forearms. `arms: one`: each figure wraps its right arm only. Met when every hand lies on the
// partner within 3 cm, read on the skin from its palm (978-R5-01), and the trunks are within a touch (2 cm); the line
// names each hand's gap and the trunks'.
import {closePair, ownWay, pointOf, trunkAxis, trunkDepth, turnPair} from './pair-place.js';
import {TRUNK} from './overlap.js';
import {armOf, HAND_GAP, handOff, layHand} from './lay-hand.js';
import {handRest} from './hand-rest.js';
import {handPatch} from './contact-patches.js';

const TRUNKS_GAP = 2;   // cm: trunks this far apart, or closer, touch
const FRONT_SIDES = [0.6, 1.2, 2.5];  // round the front of the waist from behind: on the belly, then further to the side
const UPPER_SIDE = 1.2;  // and on the upper back
const BEHIND_HEIGHTS = {right: [0.35, 0.5, 0.2], left: [0.2, 0.05, 0.35]};   // 978-R6-03: from behind, hands with fingers at two heights (the
// right a little higher on the belly, the left a little lower; further apart the hands left her), so their fingers do not meet in front of the second (6 mm into each other)
const NECK = new Set(['head']);   // the neck's capsule runs neck to head (overlap.js)
const UPPER_BACK = [0.25, 0.1, 0.4];   // 978-R5-01: a skinned first figure's hands on the shoulder blades first (chest to neck), where its upper
// arms lift clear of its own chest; round the waist only when no blade is in reach (an arm closed round a waist folds the armpit)
const BACK_SIDES = [1.8, 1.2, 3];   // how far round to the side a hand on a back lies (the ray's sideways share), in turn
const LEANS = [['slump', 0.25], ['arch', 0.3]];   // 978: face to face the first leans in over the second, who arches a little
const TRUNK_WORDS = new Set(['slump', 'arch', 'sag']);

/** The words with each face-to-face embrace's lean added after it, as a scene would write it (978): the first figure
 * slumps a little over the second, who arches a little, so the chests meet before the breasts hold the pair a body
 * apart and the arms reach round with the elbows behind the back. A figure the scene gives a trunk word keeps its own.
 * The added words are solved and held like the scene's while the words are met, but not reported (the report reads the
 * scene's own list); the clearing pass leaves them free and the contact solve holds them within their tolerance. */
export function withLeans(list) {
  const own = new Set(list.filter(c => TRUNK_WORDS.has(c.kind)).map(c => c.who?.index));
  return list.flatMap(c => {
    if (c.kind !== 'embrace' || c.how === 'from_behind') return [c];
    const leans = [c.a, c.b].flatMap((who, k) => (own.has(who.index) ? [] : [{kind: LEANS[k][0], who, strength: LEANS[k][1], side: null, offset: [0, 0, 0], lean: true}]));
    leans.forEach(lean => own.add(lean.who.index));
    return [c, ...leans];
  });
}

/** How far an embracing hand lies off its partner now, cm: its nearest palm point's gap to the partner's skin of the parts
 * it may lie on (978-R5-01: the skin the judge reads, wherever on those the hand has slid), or on a body without a skinned hand
 * its ball gap (lay-hand.js handOff). */
export function handGapOf(world, job) {
  const rest = handRest(world, job.hand.index, job.hand.point.startsWith('left') ? 'L' : 'R', job.on.index, handParts(job));
  return rest ? Math.max(0, rest.palm) / 10 : handOff(world, job);
}

/** The partner's parts a hand job may lie on: those of all its ways (the trunk, a neck, from behind a forearm). */
export const handParts = job => new Set(job.ways.flatMap(way => [...way.segments]));

/** One hand's job: whose hand, on whom, and the ways to try (each a ray from a trunk axis point, and its segments). */
export function handJobs(world, c) {
  const {a, b} = c, sides = c.arms === 'one' ? [['right', 1]] : [['right', 1], ['left', -1]];
  if (c.how === 'from_behind') {
    return sides.flatMap(([word, s]) => {
      const side = s > 0 ? 'R' : 'L', onHand = () => pointOf(world, a, word + 'Wrist').lerp(pointOf(world, a, word + 'Hand'), 0.6);
      return [
        {hand: {...a, point: word + 'Hand'}, on: b, ways: (handPatch(world.rigs[a.index], side) ? BEHIND_HEIGHTS[word] : [0.3, 0.1, 0.5]).flatMap(share => FRONT_SIDES.map(side => ({from: () => trunkAxis(world, b, 'spine', 'chest', share), way: () => ownWay(world, b, -s * side, 1), segments: TRUNK})))},
        {hand: {...b, point: word + 'Hand'}, on: a, ways: [{from: onHand, way: () => onHand().sub(trunkAxis(world, b, 'spine', 'chest', 0.3)), segments: new Set(['hand' + side, 'forearm' + side])}]},
      ];
    });
  }
  return sides.flatMap(([word, s]) => [
    {hand: {...a, point: word + 'Hand'}, on: b, ways: [...(handPatch(world.rigs[a.index], 'L') ? UPPER_BACK : []).map(share => ['chest', 'neck', share]), ...[0.35, 0.15, 0.6].map(share => ['spine', 'chest', share])]
      .flatMap(([from, to, share]) => BACK_SIDES.map(side => ({from: () => trunkAxis(world, b, from, to, share), way: () => ownWay(world, b, s * side, -1), segments: TRUNK})))},
    {hand: {...b, point: word + 'Hand'}, on: a, ways: [   // 978-R5-01: over the shoulders first, round the neck and the top of the back,
      {from: () => trunkAxis(world, a, 'neck', 'head', 0.3), way: () => ownWay(world, a, s * 0.8, -1), segments: NECK},   // leaving the first's arms room under them
      ...[0.8, 0.45, 0.2].map(share => ({from: () => trunkAxis(world, a, 'chest', 'neck', share), way: () => ownWay(world, a, s * UPPER_SIDE, -1), segments: TRUNK}))]},
  ]);
}

/** Place the pair: turned to each other (or one behind the other) and brought together until the trunks touch. */
export function placeEmbrace(world, c) {
  turnPair(world, c.a, c.b, c.how === 'from_behind');
  closePair(world, c.a, c.b);
}

/** Wrap the arms: each hand laid on its partner in turn, then each once more, so an arm laid first is laid again round
 * the arms laid after it (B-33). */
export function wrapArms(world, c) {
  layAll(world, c, false);
}

/** Each hand of an embrace laid in turn (the first figure's first), twice: the second round lays again only a hand that
 * the other arms moved off or pushed in; `again` skips the first round's hands that already lie well too. */
function layAll(world, c, again) {
  const jobs = handJobs(world, c), byFigure = [...jobs.filter(each => each.hand.index === c.a.index), ...jobs.filter(each => each.hand.index !== c.a.index)];
  const offs = again ? new Map(jobs.map(job => [job, handOff(world, job)])) : null;   // held again: the hands taken farthest off first, so their arms are out of the way
  const order = again ? byFigure.sort((x, y) => offs.get(y) - offs.get(x)) : byFigure;
  for (let round = 0; round < 2; round++) for (const job of order) layHand(world, job, undefined, {again: again || round > 0});
}

/** Hold an embrace again after a later move (a pose quality, a kiss, a look; B-33), the way an attach is held again: the
 * pair stepped together if the trunks came apart, then only the hands it took off the partner or pushed in laid again. */
export function wrapAgain(world, c) {
  if (-trunkDepth(world, c.a, c.b) * 100 > TRUNKS_GAP) closePair(world, c.a, c.b);   // an arch leaned a trunk away
  layAll(world, c, true);
}

const SPOKEN = {rightHand: 'right hand', leftHand: 'left hand'};

/** How far an embrace is from met: the worst hand's gap off its partner's skin (cm), each hand's and the trunks' gap as
 * the line's parts. A hand lies on the trunk, the neck or (from behind) the forearm, whichever it is nearest. */
export function embraceMiss(world, c) {
  const jobs = handJobs(world, c), names = [c.a, c.b].map(ref => world.state.figures[ref.index].name);
  const gaps = jobs.map(job => handGapOf(world, job));   // 978-R5-01: on the skin, as the judge reads it
  const trunks = Math.max(0, -trunkDepth(world, c.a, c.b) * 100), worst = Math.max(...gaps);
  const parts = jobs.map((job, i) => ({text: `${names[job.hand.index === c.a.index ? 0 : 1]}'s ${SPOKEN[job.hand.point]} ${gaps[i].toFixed(1)} cm`, over: gaps[i] > (c.within ?? HAND_GAP)}));
  parts.push({text: `trunks ${trunks.toFixed(1)} cm apart`, over: trunks > TRUNKS_GAP});
  return {miss: Number.isFinite(worst) ? worst : 999, unit: 'cm', tolerance: c.within ?? HAND_GAP, parts};
}

/** The parts an embrace brings together, for the clearing pass to hold at 0: each hand on the parts it is laid on, and
 * the two trunks: [{a: [figure index, Set of segments], b: [figure index, Set of segments]}]. */
export function embraceTouches(world, c) {
  const hands = handJobs(world, c).map(job => ({a: [job.hand.index, new Set([armOf(job.hand.point)[2]])], b: [job.on.index, new Set(job.ways.flatMap(way => [...way.segments]))]}));
  return [...hands, {a: [c.a.index, TRUNK], b: [c.b.index, TRUNK]}];
}
