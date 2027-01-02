// The pose solve after the round-2 clearing pass (978 round 3): a few short constrained solves, each over a few joints
// for one kind of contact (the lips by the heads and backs, the soles by the legs and place, a lone figure's arms out of
// its own body), every clearance held in each (pose-terms.js poseStages, pose-solver.js); then the real skin judges
// (skin-report.js). Where the judge finds a point past the one limit, that point is followed in the next pass, a few
// passes at most. One whole-body solve of every term at once was tried first and measured too slow to converge.
// Each solve stops on its count of rounds and steps, never on the clock, so a scene gives the same pose however busy
// the machine is; and a pass that leaves the skin deeper than it found it is undone.
import {solveConstrained} from './pose-solver.js';
import {soleHeights, standsOnFeet, supportingSoles} from './soles.js';
import {poseProblem, poseStages} from './pose-terms.js';
import {creaseSamples, skinLines} from './skin-report.js';
import {measure} from './measure.js';

const JUDGED = 5;           // passes at most: the first, and each after the judge found something past the limit
const FOLLOWED = 2;         // the deepest points of each fault followed
const CREASE_PARTS = new Set(['upperArmL', 'upperArmR', 'thighL', 'thighR']);   // 978-R4-01: their balls overlap where the skin is clear
// (an armpit, two thick thighs), so only the skin points the judge found are followed, the balls not pressed apart

/** The judge's points past the limit, as points to follow ({key, from, into, part, segment, source, except}); a fold's
 * own part is held whole by its fold term instead (skin-report.js creaseSamples), read on the exact skin. */
function spotsOf(faults) {
  return faults.filter(fault => !CREASE_PARTS.has(fault.part)).flatMap((fault, n) => (fault.spots ?? []).slice(0, FOLLOWED).map((spot, k) => ({key: `${n}.${k} ${fault.part}`, from: fault.figures[0], into: fault.figures[1],
    part: fault.part, segment: spot.into ?? fault.segment, source: spot.source, except: spot.except ?? null})));
}

/** The figures' places and joints, to put back (a copy). */
const snapshotOf = (world, figures) => figures.map(index => ({index, position: [...world.state.figures[index].position], joints: structuredClone(world.state.figures[index].joints ?? {})}));

/** Put the figures back as a snapshot had them. */
function restore(world, snapshot) {
  for (const {index, position, joints} of snapshot) {
    Object.assign(world.state.figures[index], {position: [...position], joints: structuredClone(joints)});
    world.refresh({kind: 'figure', index});
  }
}

/** Whether a judged pose is at least as good as another, in the operator's order ("clipping is not allowed ... if
 * impossible, hand positions may be adjusted"): a pose clear of skin past the limit, between bodies and within each,
 * first (978-R4-02: a clear pose wins over one that keeps a word); then one clear between bodies; then fewer words lost
 * (met when the solve started, missed now); then less skin between bodies; then less in a body's own (two feet nailed
 * on one nail touch); then fewer words missed. */
export const betterJudged = (a, b) => clearOf(a) !== clearOf(b) ? clearOf(a) : (a.pair > 0) !== (b.pair > 0) ? a.pair <= 0
  : a.lost !== b.lost ? a.lost < b.lost : a.pair !== b.pair ? a.pair < b.pair : a.own !== b.own ? a.own < b.own : a.missed <= b.missed;

/** Whether a judged pose has no skin past the limit, between bodies or within one. */
const clearOf = judged => Math.max(judged.pair, judged.own) <= 0;

/** A judged pose's worst cm past the limit between bodies (pair) and within one body (own), each 0 when clear. */
function pastOf(judged) {
  const over = faults => Math.max(0, ...faults.map(fault => (fault.depth - fault.allowed) * 100));
  return {pair: over(judged.faults.filter(fault => !fault.own)), own: over(judged.faults.filter(fault => fault.own))};
}

/** The words missed as the scene stands, and of them how many were met in `metAtStart`: {missed, lost}. */
function missedOf(world, list, metAtStart = new Set()) {
  const missed = list.filter(c => !c.lean && !measure(world, c).met);   // an embrace's own lean is not the scene's word
  return {missed: missed.length, lost: missed.filter(c => metAtStart.has(c)).length};
}

/** Solve `figures` (indexes) under the scene's words `list`, holding the met words `kept`, and judge the result on the
 * real skin. Returns the judge's reading ({lines, past, faults}) plus the passes made ({solves}). The pose never loses
 * no more skin between bodies than at the start, and loses a word met at the start only to clear such skin: the best
 * judged pose is kept (betterJudged). */
export function solvePose(world, list, kept, figures) {
  const log = globalThis.process?.env?.AETHER_SOLVE_LOG;
  world.keptStart = new Map();   // the met words' readings at the start, held for the whole solve (pose-terms.js keptTerms)
  const start = skinLines(world.state, world.rigs, list), clipped = new Set(start.faults.filter(fault => fault.own && !CREASE_PARTS.has(fault.part)).map(fault => `${fault.figures[0]} ${fault.part}|${fault.segment}`));
  let spots = spotsOf(start.faults.filter(fault => figures.includes(fault.figures[0])));
  const metAtStart = new Set(list.filter(c => measure(world, c).met));
  let best = {judged: start, ...pastOf(start), ...missedOf(world, list, metAtStart), snapshot: snapshotOf(world, figures)}, solves = 0;
  if (log) console.error(`start: pair ${best.pair.toFixed(2)} cm, own ${best.own.toFixed(2)} cm, missed ${list.filter(c => !metAtStart.has(c)).map(c => c.kind).join(', ') || 'none'}`);
  if (log) start.lines.forEach(line => console.error(`  start ${line}`));
  for (; solves < JUDGED; solves++) {
    const folds = figures.flatMap(index => creaseSamples(world.rigs[index], index));   // read again each pass: the folds as posed now
    for (const stage of poseStages(world, list, figures, folds)) {
      const problem = poseProblem(world, list, figures, kept, spots, clipped, stage, folds);
      if (!problem.unknowns.length) continue;
      const started = Date.now(), solved = solveConstrained(problem);
      if (log) console.error(`pass ${solves} ${stage.name}: ${problem.unknowns.length} unknowns, ${spots.length} spots, ${solved.rounds} rounds, ${solved.steps} steps, worst ${solved.worst.toFixed(2)}, ${Date.now() - started} ms`);
      if (log) console.error(`  breaking: ${problem.terms().filter(term => term.kind !== 'soft').map(term => [term.key, term.value()]).filter(([, value]) => value > 0.5).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([key, value]) => `${key} ${value.toFixed(1)}`).join('; ')}`);
    }
    const judged = skinLines(world.state, world.rigs, list);
    if (log) console.error(`pass ${solves}: judge past ${judged.past.toFixed(2)} cm`);
    const words = missedOf(world, list, metAtStart);
    const now = {...pastOf(judged), ...words};
    if (betterJudged(now, best)) best = {judged, ...now, snapshot: snapshotOf(world, figures)};
    if (judged.past <= 0) { solves++; break; }
    spots = [...spots, ...spotsOf(judged.faults.filter(fault => figures.includes(fault.figures[0])))];
  }
  restore(world, best.snapshot);
  best = dropOntoSoles(world, list, figures, metAtStart, best);
  if (log) console.error(`kept: pair ${best.pair.toFixed(2)} cm, own ${best.own.toFixed(2)} cm, ${best.lost} lost, ${best.missed} missed`);
  return {...best.judged, solves};
}

/** The last step: each standing figure with an on_ground word that hovers is moved straight down onto its lower
 * supporting sole, with every figure it carries; kept only when the judge and the words read no worse (betterJudged). */
function dropOntoSoles(world, list, figures, metAtStart, best) {
  for (const index of figures) {
    const ref = {kind: 'figure', index}, soles = soleHeights(world, ref);
    if (!list.some(c => c.kind === 'on_ground' && c.who?.index === index) || !standsOnFeet(world, ref, soles)) continue;
    const low = Math.min(...supportingSoles(soles).map(side => soles[side].height));
    if (low <= 0) continue;
    const moved = [index, ...list.filter(c => c.kind === 'carry' && c.a.index === index).map(c => c.b.index)];
    const before = snapshotOf(world, moved);
    for (const each of moved) {
      const entry = world.state.figures[each];
      entry.position = [entry.position[0], Math.round((entry.position[1] - low) * 1e6) / 1e6, entry.position[2]];
      world.refresh({kind: 'figure', index: each});
    }
    const judged = skinLines(world.state, world.rigs, list), now = {...pastOf(judged), ...missedOf(world, list, metAtStart)};
    if (betterJudged(now, best)) best = {judged, ...now, snapshot: snapshotOf(world, figures)};
    else restore(world, before);
  }
  return best;
}
