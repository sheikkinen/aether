// The report on the real skin (B-35): for each pair of figures, how deep each body part goes into the other's skin, read
// from the skin's own triangles (skin-distance.js), and how near their trunks are. The one rule: parts a pair word asks
// to touch may press up to SOFT; all others keep CLEAR. A figure's forearms and hands against its own trunk keep
// CLEAR too, unless the scene lays that hand on its own body (a reach to its own anchor): then SOFT. These lines only say what is; nothing here moves a figure.
import {firmContacts, ownAsked} from './solid-model.js';
import {bodyShape, segmentName, TRUNK} from './overlap.js';
import {askedContacts, SOFT} from './asked.js';
import {skinDepth, skinOf} from './skin-distance.js';

export const CLEAR = 0.005;             // metres into the skin that still counts as clear
const READ = 0.05;                     // metres: read exactly this far out (trunk gaps beyond read as "over 5 cm")
const POINTS = 3000;                   // surface points read per figure
const OWN_REACH = new Set(['forearmL', 'forearmR', 'handL', 'handR']);
const ARMS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);   // left out when a figure's arms are read against itself
const SHOWN = 3;                       // the deepest faults named per pair

/** Each segment's deepest point of `points` in `skin`: segment → {depth, into}. */
function deepestBySegment(points, skin, except = null) {
  const out = new Map();
  for (const p of points) {
    const {depth, segment} = skinDepth(skin, p.at, except, READ);
    if (!segment) continue;
    const was = out.get(p.segment);
    if (!was || depth > was.depth) out.set(p.segment, {depth, into: segment});
  }
  return out;
}

/** The surface points of a figure, each once (the sampler may give a point twice). */
function pointsOf(rig) {
  const seen = new Set();
  return bodyShape(rig, POINTS).points.filter(p => {
    if (p.segment === 'tail') return false;
    const key = `${p.at.x.toFixed(4)},${p.at.y.toFixed(4)},${p.at.z.toFixed(4)}`;
    return !seen.has(key) && seen.add(key);
  });
}

const cm = metres => (metres * 100).toFixed(1);

/** One fault as words: "Conan's right forearm 5.6 cm into Nefertiti's waist (asked, 3 cm allowed)". */
const faultWords = fault => `${fault.from}'s ${segmentName(fault.part)} ${cm(fault.depth)} cm into ${fault.own ? 'its own' : fault.into + "'s"} ${segmentName(fault.segment)}`
  + (fault.allowed > CLEAR ? ` (asked, ${cm(fault.allowed)} cm allowed)` : '');

/** The skin lines of a solved scene, one per pair of figures and one per figure with its own arms in its trunk, and how
 * far the worst part goes past what it may (cm; 0 when every part keeps the rule): {lines, past}. */
export function skinLines(state, rigs, list) {
  const count = state.figures.length, names = state.figures.map(figure => figure.name);
  const skins = rigs.slice(0, count).map(skinOf), points = rigs.slice(0, count).map(pointsOf), asked = firmContacts(list), lines = [];
  let past = 0;
  const worse = faults => { for (const fault of faults) past = Math.max(past, (fault.depth - fault.allowed) * 100); };
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const touching = asked.get(`${i}:${j}`) ?? new Set(), faults = [];
    let trunks = -READ;
    for (const [from, into, flip] of [[i, j, false], [j, i, true]]) {
      for (const [part, {depth, into: segment}] of deepestBySegment(points[from], skins[into])) {
        if (TRUNK.has(part) && TRUNK.has(segment)) trunks = Math.max(trunks, depth);
        const allowed = touching.has(flip ? `${segment}|${part}` : `${part}|${segment}`) ? SOFT : CLEAR;
        if (depth > allowed) faults.push({from: names[from], part, into: names[into], segment, depth, allowed});
      }
    }
    worse(faults);
    faults.sort((x, y) => (y.depth - y.allowed) - (x.depth - x.allowed));
    const gap = trunks > 0 ? `trunks ${cm(trunks)} cm into each other` : trunks <= -READ ? 'trunks over 5 cm apart' : `trunks ${cm(-trunks)} cm apart`;
    lines.push(`skin: ${names[i]} and ${names[j]}: ${faults.length ? faults.slice(0, SHOWN).map(faultWords).join('; ') + (faults.length > SHOWN ? ` (+${faults.length - SHOWN} more)` : '') : 'clear'}; ${gap}`);
  }
  for (let k = 0; k < count; k++) {
    const own = points[k].filter(p => OWN_REACH.has(p.segment));
    const laid = ownAsked(list).get(k) ?? new Set(), allow = part => laid.has(part) ? SOFT : CLEAR;   // a hand the scene lays on its own body
    const faults = [...deepestBySegment(own, skins[k], ARMS)].filter(([part, {depth, into}]) => depth > allow(part) && TRUNK.has(into))
      .map(([part, {depth, into: segment}]) => ({from: names[k], part, own: true, segment, depth, allowed: allow(part)}));
    worse(faults);
    if (faults.length) lines.push(`skin: ${faults.sort((x, y) => y.depth - x.depth).map(faultWords).join('; ')}`);
  }
  return {lines, past};
}
