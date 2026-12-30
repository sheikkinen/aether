// The report on the real skin (B-35): for each pair of figures, how deep each body part goes into the other's skin, read
// from the skin's own triangles (skin-distance.js), and how near their trunks are. The one rule: no part deeper than
// LIMIT (0.5 cm) in any skin, the partner's or its own (forearms and hands in the trunk). These lines only say what is;
// nothing here moves a figure.
import * as T from '../vendor/three.module.js';
import {bodyMeshes, segmentName, skinSegment, TRUNK} from './overlap.js';
import {LIMIT, skinDepth, skinOf} from './skin-distance.js';
import {insideTest} from './skin-inside.js';

export const CLEAR = LIMIT;             // the one rule's limit (skin-distance.js)
const READ = 0.05;                     // metres: read exactly this far out (trunk gaps beyond read as "over 5 cm")
const OWN_REACH = new Set(['forearmL', 'forearmR', 'handL', 'handR']);
const ARMS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);   // left out when a figure's arms are read against itself
const SHOWN = 3;                       // the deepest faults named per pair

/** Each segment's deepest point of `points` in `skin` (`inside`: the exact inside test of that skin): segment → {depth, into}. */
function deepestBySegment(points, skin, inside, except = null) {
  const out = new Map();
  for (const p of points) {
    const {depth, segment} = skinDepth(skin, p.at, except, READ, inside);
    if (!segment) continue;
    const was = out.get(p.segment);
    if (!was || depth > was.depth) out.set(p.segment, {depth, into: segment, at: p.at});
  }
  return out;
}

/** Every vertex of a figure's body as posed, each place once, with its segment (B-37: all of them, not a sample, so
 * the deepest point is never missed). */
function pointsOf(rig) {
  rig.actor.updateMatrixWorld(true);
  const seen = new Set(), out = [];
  for (const {mesh, segment} of bodyMeshes(rig, {worn: false})) {
    const count = mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i++) {
      const own = segment ?? skinSegment(mesh, i);
      if (!own) continue;
      const at = (mesh.isSkinnedMesh ? mesh.getVertexPosition(i, new T.Vector3()) : new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld);
      const key = `${at.x.toFixed(4)},${at.y.toFixed(4)},${at.z.toFixed(4)}`;
      if (!seen.has(key)) out.push({segment: own, at}), seen.add(key);
    }
  }
  return out;
}

const cm = metres => (metres * 100).toFixed(1);

/** One fault as words: "Conan's right forearm 5.6 cm into Nefertiti's waist". */
const faultWords = fault => `${fault.from}'s ${segmentName(fault.part)} ${cm(fault.depth)} cm into ${fault.own ? 'its own' : fault.into + "'s"} ${segmentName(fault.segment)}`;

/** The skin lines of a solved scene, one per pair of figures and one per figure with its own arms in its trunk, how
 * far the worst part goes past what it may (cm; 0 when every part keeps the rule), and each part's deepest fault with
 * its point and the two figures' indexes (`faults`, for the clearing pass): {lines, past, faults}. */
export function skinLines(state, rigs, list) {
  const count = state.figures.length, names = state.figures.map(figure => figure.name);
  const skins = rigs.slice(0, count).map(skinOf), points = rigs.slice(0, count).map(pointsOf), lines = [];
  const insides = rigs.slice(0, count).map(rig => insideTest(rig));
  let past = 0;
  const found = [], worse = faults => { for (const fault of faults) past = Math.max(past, (fault.depth - fault.allowed) * 100), found.push(fault); };
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const faults = [];
    let trunks = -READ;
    for (const [from, into] of [[i, j], [j, i]]) {
      const near = new T.Box3().setFromPoints(points[into].map(p => p.at)).expandByScalar(READ);   // only these can be in it or near
      for (const [part, {depth, into: segment, at}] of deepestBySegment(points[from].filter(p => near.containsPoint(p.at)), skins[into], insides[into])) {
        if (TRUNK.has(part) && TRUNK.has(segment)) trunks = Math.max(trunks, depth);
        if (depth > CLEAR) faults.push({from: names[from], part, into: names[into], segment, depth, allowed: CLEAR, at, figures: [from, into]});
      }
    }
    worse(faults);
    faults.sort((x, y) => (y.depth - y.allowed) - (x.depth - x.allowed));
    const gap = trunks > 0 ? `trunks ${cm(trunks)} cm into each other` : trunks <= -READ ? 'trunks over 5 cm apart' : `trunks ${cm(-trunks)} cm apart`;
    lines.push(`skin: ${names[i]} and ${names[j]}: ${faults.length ? faults.slice(0, SHOWN).map(faultWords).join('; ') + (faults.length > SHOWN ? ` (+${faults.length - SHOWN} more)` : '') : 'clear'}; ${gap}`);
  }
  for (let k = 0; k < count; k++) {
    const own = points[k].filter(p => OWN_REACH.has(p.segment));
    const faults = [...deepestBySegment(own, skins[k], insideTest(rigs[k], ARMS), ARMS)].filter(([, {depth, into}]) => depth > CLEAR && TRUNK.has(into))
      .map(([part, {depth, into: segment, at}]) => ({from: names[k], part, own: true, segment, depth, allowed: CLEAR, at, figures: [k, k]}));
    worse(faults);
    if (faults.length) lines.push(`skin: ${faults.sort((x, y) => y.depth - x.depth).map(faultWords).join('; ')}`);
  }
  return {lines, past, faults: found};
}
