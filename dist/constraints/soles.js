// Soles on the floor (978 round 3, R3-02). A standing figure's support is read on its drawn skin, the way a viewer sees
// it: each foot's lowest drawn vertex (its heaviest bone the foot, ball or toe), not the body's lowest point, which a
// collapsed vertex can hold at the floor while both soles hover. A foot the pose itself lifts more than RAISED above the
// other is raised, and is left as posed while the other supports.
import * as T from '../vendor/three.module.js';
import {drawnVertices} from '../characters.js';
import {groundAt} from './ground.js';
import {builtOf, jointPoint} from './points.js';

export const RAISED = 0.015;   // metres: a sole this far above the other foot's is lifted by the pose, not standing
export const SOLE_LIMIT = 0.001;   // metres: a supporting sole within this of the ground stands on it
const STANDING = 0.6;   // metres: a figure whose pelvis is this far above its lower sole stands on its feet
const FOOT_BONES = {L: /^Foot\.L$|^(ball|toe)_l$/i, R: /^Foot\.R$|^(ball|toe)_r$/i};
const SIDE_WORDS = {L: 'left', R: 'right'};

/** A rig's skinned body mesh, or null for a body built of shapes. */
function skinMeshOf(rig) {
  let found = null;
  rig.actor.traverse(node => { if (!found && node.isSkinnedMesh && node.name === 'Skin') found = node; });
  return found;
}

/** Each foot's drawn skin vertices, by the heaviest bone of each vertex; found once per rig. */
function footVertices(rig, mesh) {
  if (rig.footVertices) return rig.footVertices;
  const {skinIndex, skinWeight} = mesh.geometry.attributes, bones = mesh.skeleton.bones, feet = {L: [], R: []};
  for (const i of drawnVertices(mesh.geometry)) {
    let heaviest = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, heaviest)) heaviest = k;
    const name = bones[skinIndex.getComponent(i, heaviest)]?.name ?? '';
    for (const side of ['L', 'R']) if (FOOT_BONES[side].test(name)) feet[side].push(i);
  }
  return rig.footVertices = feet;
}

/** Each sole's height above the ground under it, metres, with the lowest point ({L: {height, point}, R: ...}); null
 * for a figure without a skinned body or without both feet. */
export function soleHeights(world, ref) {
  const rig = builtOf(world, ref), mesh = skinMeshOf(rig);
  if (!mesh) return null;
  const feet = footVertices(rig, mesh);
  if (!feet.L.length || !feet.R.length) return null;
  rig.actor.updateMatrixWorld(true);
  const at = new T.Vector3(), out = {};
  for (const side of ['L', 'R']) {
    let low = null;
    for (const i of feet[side]) {
      mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld);
      if (!low || at.y < low.y) low = at.clone();
    }
    out[side] = {height: low.y - groundAt(world, low, ref), point: low};
  }
  return out;
}

/** Whether a figure stands on its feet: its pelvis well above its lower sole (lying or sitting figures do not). */
export function standsOnFeet(world, ref, soles = soleHeights(world, ref)) {
  if (!soles) return false;
  return jointPoint(builtOf(world, ref), 'root').y - Math.min(soles.L.point.y, soles.R.point.y) > STANDING;
}

/** Which soles support a standing figure: every foot not lifted more than RAISED above the other. */
export const supportingSoles = soles => ['L', 'R'].filter(side => soles[side].height - Math.min(soles.L.height, soles.R.height) <= RAISED);

/** How far a standing figure's support is off the ground (cm): its worst supporting sole, hovering or sinking, with
 * each sole as a part of the report line (`left sole 0.0 mm`, `right sole raised 31.2 mm`); `both` feet asks that
 * neither is raised. Null for a figure that does not stand on its feet. */
export function soleMiss(world, c) {
  const soles = soleHeights(world, c.who);
  if (!standsOnFeet(world, c.who, soles)) return null;
  const supporting = supportingSoles(soles), tolerance = c.within ?? SOLE_LIMIT * 100;
  const worst = Math.max(...supporting.map(side => Math.abs(soles[side].height)));
  const parts = ['L', 'R'].map(side => {
    const mm = soles[side].height * 1000, raised = !supporting.includes(side);
    const over = raised ? c.feet === 'both' : Math.abs(mm) / 10 > tolerance;
    return {text: `${SIDE_WORDS[side]} sole ${raised ? 'raised ' : ''}${mm.toFixed(1)} mm`, over};
  });
  return {miss: worst * 100, unit: 'cm', tolerance, parts};
}

/** Stand a figure that stands on its feet with its lower supporting sole on the ground: moved straight up or down. */
export function standOnSoles(world, ref) {
  const soles = soleHeights(world, ref);
  if (!standsOnFeet(world, ref, soles)) return;
  const entry = world.state.figures[ref.index], low = Math.min(...supportingSoles(soles).map(side => soles[side].height));
  entry.position = [entry.position[0], Math.round((entry.position[1] - low) * 1e6) / 1e6, entry.position[2]];
  world.refresh(ref);
}
