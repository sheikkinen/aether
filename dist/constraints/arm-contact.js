// Arm contact (B-33): under a pair word (embrace, carry), each figure's upper arms, forearms and hands read against the
// partner's skin, each part on its own (asked.js segmentPress), so an arm passing through a body is reported even when
// the pair's overlap line names something else or the hands lie well on a back. One `arms:` line per pair: the parts
// deeper than ARM_SOFT under the partner's skin, deepest first, or "clear".
import {segmentPress} from './asked.js';
import {segmentName} from './overlap.js';

export const ARM_SOFT = 0.015;   // metres: an arm this far under the partner's skin, or less, lies on it
const ARM_PARTS = ['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR'];

/** Every arm part of figure `from` deeper than ARM_SOFT under figure `into`'s skin: [{from, into, segment, depth, near}]. */
function armsInto(rigs, from, into) {
  const said = depth => Math.round(depth * 1000) / 1000;   // judged as printed, to the millimetre
  return segmentPress(rigs[from], rigs[into], ARM_PARTS).filter(each => said(each.depth) > ARM_SOFT).map(each => ({from, into, ...each}));
}

/** The `arms:` line of one pair (figure indices i, j): {line, depth (cm, the deepest)}. */
export function armLine(figures, rigs, i, j) {
  const found = [...armsInto(rigs, i, j), ...armsInto(rigs, j, i)].sort((x, y) => y.depth - x.depth);
  if (!found.length) return {line: `arms: ${figures[i].name} and ${figures[j].name}: clear (within ${ARM_SOFT * 100} cm of the skin)`, depth: 0};
  const said = found.map(each => `${figures[each.from].name}'s ${segmentName(each.segment)} ${(each.depth * 100).toFixed(1)} cm under ${figures[each.into].name}'s skin${each.near ? ` near the ${segmentName(each.near)}` : ''}`);
  return {line: `arms: ${said.join('; ')}`, depth: found[0].depth * 100};
}

/** The `arms:` lines of a scene: one per figure pair a pair word joins (`asked`, asked.js askedContacts), with the
 * deepest in cm for --strict. */
export function armLines(figures, rigs, asked) {
  const lines = [...asked.keys()].map(key => key.split(':').map(Number)).map(([i, j]) => armLine(figures, rigs, i, j));
  return {lines: lines.map(each => each.line), deepest: Math.max(0, ...lines.map(each => each.depth))};
}
