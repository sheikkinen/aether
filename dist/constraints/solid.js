// Solid bodies, the pass (B-35): after the solve's phases, nudge the joints of the limbs that pass through something
// they may not by the one rule on the real skin (solid-model.js), one joint and one axis at a time in a fixed order, keeping a nudge only when it lowers the overlap
// plus a cost for straying from the pose the phases left; halve the step when nothing helps. A round that leaves a met
// constraint unmet is undone. Same scene, same result: no randomness, a cap in rounds, never in seconds.
import {JOINTS} from '../rig.js';
import {clampJoint, HUMAN_LIMITS} from '../joint-limits.js';
import {measure} from './measure.js';
import {addMissed, askedBothWays, placedTubes, skinScore, tubesOf} from './solid-model.js';
import {forgetSkins} from './skin-contact.js';
import {segmentName} from './overlap.js';

const PARENT = Object.fromEntries(JOINTS.map(([id, , parent]) => [id, parent]));
const ORDER = Object.fromEntries(JOINTS.map(([id], i) => [id, i]));
const TRUNK_JOINTS = new Set(['spine', 'chest']);   // tried after the limbs: a trunk turn moves both arms
const START_STEP = 8, LAST_STEP = 0.5;              // degrees
export const ROUNDS = 40;                           // the cap: rounds, so the result never depends on the machine
const CHECKS = 4;                                   // full checks after the search, each followed by a shorter search
const STRAY = 20;                                   // degrees from where the phases left a joint that cost as much as 1 cm² of overlap

/** The joints that move a segment of a figure: the one carrying it and those above it, root left out; limbs first. */
function chainOf(joint) {
  const out = [];
  for (let at = joint; at && at !== 'root'; at = PARENT[at]) out.push(at);
  return out;
}

/** The joints worth nudging this round: every joint that moves a part over its allowance, per figure, in a fixed order. */
function candidates(over, carriers) {
  const found = new Map();
  for (const {i, j, part, into} of over) for (const [figure, segment] of [[i, part], [j, into]]) {
    for (const joint of chainOf(carriers[figure].get(segment))) found.set(`${figure}:${joint}`, [figure, joint]);
  }
  const rank = ([figure, joint]) => figure * 1000 + (TRUNK_JOINTS.has(joint) ? 500 : 0) + ORDER[joint];
  return [...found.values()].sort((x, y) => rank(x) - rank(y));
}

/** The pass's state for one scene: tubes, pairs, the pose it started from, and how to score the scene now. */
function setUp(world) {
  forgetSkins(world);   // the skins as the phases left them; they ride on the bones through the pass
  const figures = world.state.figures, rigs = world.rigs.slice(0, figures.length), tubes = rigs.map(tubesOf);
  const carriers = tubes.map(list => new Map(list.map(tube => [tube.id, tube.joint])));
  const start = figures.map(figure => structuredClone(figure.joints ?? {}));
  const placed = rigs.map((rig, k) => placedTubes(rig, tubes[k]));
  const asked = askedBothWays(world.list);
  const stray = () => figures.reduce((sum, figure, k) => sum + Object.entries(figure.joints ?? {}).reduce((own, [joint, angles]) => {
    const was = start[k][joint] ?? [0, 0, 0];
    return own + angles.reduce((acc, angle, axis) => acc + ((angle - was[axis]) / STRAY) ** 2, 0);
  }, 0), 0);
  const score = () => { const overlap = skinScore(placed, rigs, asked); return {overlap, total: overlap.total + stray()}; };
  const repose = k => { world.refresh({kind: 'figure', index: k}); placed[k] = placedTubes(rigs[k], tubes[k]); };
  const sharpen = () => { const added = addMissed(rigs, tubes, asked); rigs.forEach((rig, k) => { placed[k] = placedTubes(rig, tubes[k]); }); return added; };
  return {figures, carriers, start, score, repose, sharpen};
}

/** Try one joint turned by ±step on each axis; keep the best that lowers the score. Gives the score after. */
function nudge(run, [k, joint], step, now) {
  const figure = run.figures[k], was = (figure.joints[joint] ?? [0, 0, 0]).slice();
  let best = {total: now.total, angles: was, overlap: now.overlap};
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const angles = was.slice();
    angles[axis] += sign * step;
    figure.joints[joint] = clampJoint(HUMAN_LIMITS, joint, angles).angles.map(angle => Math.round(angle * 1000) / 1000);
    run.repose(k);
    const tried = run.score();
    if (tried.total < best.total - 1e-6) best = {total: tried.total, angles: figure.joints[joint].slice(), overlap: tried.overlap};
  }
  figure.joints[joint] = best.angles;
  run.repose(k);
  return best;
}

/** The largest change the pass made to one joint: {figure, joint, degrees}. */
function largestTurn(run) {
  let largest = {figure: null, joint: null, degrees: 0};
  run.figures.forEach((figure, k) => Object.entries(figure.joints ?? {}).forEach(([joint, angles]) => {
    const was = run.start[k][joint] ?? [0, 0, 0], degrees = Math.max(...angles.map((angle, axis) => Math.abs(angle - was[axis])));
    if (degrees > largest.degrees) largest = {figure: figure.name ?? `figure${k + 1}`, joint, degrees};
  }));
  return largest;
}

/** Run the pass on a solved world; `kept` are the constraints met before it. Gives {line, rounds, turns, largest, worst}. */
export function solidPass(world, kept) {
  const run = setUp(world), blockedAt = new Map();   // per step, the joints whose turn broke a met constraint
  run.figures.forEach(figure => { figure.joints ??= {}; });
  let now = run.score(), rounds = 0;
  const before = now.overlap.worst, turnedAll = [];
  for (let check = 0; check <= CHECKS; check++) {   // after each search, the full check adds what it missed
    if (check) { const added = run.sharpen(); if (process.env.SOLID_DEBUG) console.error('check', check, 'added', added); if (!added) break; now = run.score(); if (process.env.SOLID_DEBUG) console.error('worst', JSON.stringify(now.overlap.worst)); }
    let step = check ? START_STEP / 2 : START_STEP;
    while (rounds < ROUNDS && step >= LAST_STEP && now.overlap.total > 0) {
      rounds++;
      const start = now.total, turned = [];
      const blocked = blockedAt.get(step) ?? blockedAt.set(step, new Set()).get(step);
      for (const target of candidates(now.overlap.over, run.carriers).filter(([k, joint]) => !blocked.has(`${k}:${joint}`))) {
        const was = (run.figures[target[0]].joints[target[1]] ?? [0, 0, 0]).slice(), after = nudge(run, target, step, now);
        if (after.total >= now.total) continue;
        if (kept.every(c => measure(world, c).met)) { now = after; turned.push({k: target[0], joint: target[1], was}); continue; }
        run.figures[target[0]].joints[target[1]] = was;   // the turn left a met constraint unmet: back, and not at this step again
        run.repose(target[0]);
        blocked.add(`${target[0]}:${target[1]}`);
      }
      turnedAll.push(...turned);
      if (now.total >= start - 1e-6) step /= 2;
    }
  }
  return {rounds, turns: turnedAll.length, before, worst: now.overlap.worst, largest: largestTurn(run)};
}

/** The report's solid: line for a pass's result and the scene's figures. */
export function solidLine(result, figures) {
  const who = k => figures[k].name ?? `figure${k + 1}`, {worst, largest} = result;
  const moved = result.turns ? `, ${result.turns} turns in ${result.rounds} rounds, largest ${largest.figure}'s ${largest.joint} ${largest.degrees.toFixed(0)}°` : '';
  if (!worst.pair || worst.depth < worst.pair.rule * 100 + 0.05) return `solid: clear${moved}`;   // within the rule; the pass aims a little inside
  const {i, j, part, into} = worst.pair;
  return `solid: still over: ${who(i)}'s ${segmentName(part)} into ${i === j ? 'its own' : who(j) + "'s"} ${segmentName(into)} ${worst.depth.toFixed(1)} cm${worst.pair.rule > 0.01 ? ' (asked)' : ''}${moved}`;
}
