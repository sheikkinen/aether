// The bend across the waist (brief 948): the body parts hung on the spine joint follow the chest joint above the waist
// and the spine below it, blended smoothly through a band, so the trunk curves instead of creasing. At zero chest
// rotation nothing moves: every part keeps its own points exactly.
import * as T from './vendor/three.module.js';

export const CHEST_HEIGHT = 0.2;   // the chest joint above the spine joint, in the spine's frame
const BAND = 0.12;                 // the blend reaches from this far below the chest joint to this far above it

/** How much a point at height y on the spine follows the chest: 0 below the band, 1 above it, smooth between. */
export function chestShare(y) {
  const t = Math.min(1, Math.max(0, (y - (CHEST_HEIGHT - BAND)) / (2 * BAND)));
  return t * t * (3 - 2 * t);
}

/** The visible meshes hung straight on the spine, each given its own geometry and its rest points the first time. */
function spineParts(spine) {
  const parts = spine.children.filter(node => node.isMesh && node.visible);
  for (const part of parts) {
    // The mark is kept on the mesh: three.js shares a geometry's userData with its clones, so a mark there would
    // spread to the sphere the other blobs (feet, hands) still use.
    if (part.userData.bendGeometry !== part.geometry) { part.geometry = part.geometry.clone(); part.userData.bendGeometry = part.geometry; }
    if (!part.userData.restPoints) {
      part.userData.restPoints = part.geometry.attributes.position.array.slice();
      part.userData.restNormals = part.geometry.attributes.normal?.array.slice();
    }
  }
  return parts;
}

/** Bend the spine's parts toward the chest joint's turn; restore their rest points when the chest is straight. */
export function bendSpine(spine, chest) {
  const straight = chest.rotation.x === 0 && chest.rotation.y === 0 && chest.rotation.z === 0;
  chest.updateMatrix();
  const follow = chest.matrix.clone().multiply(new T.Matrix4().makeTranslation(0, -CHEST_HEIGHT, 0));
  const point = new T.Vector3(), moved = new T.Vector3();
  for (const part of spineParts(spine)) {
    if (straight && !part.userData.bent) continue;
    const position = part.geometry.attributes.position, rest = part.userData.restPoints;
    if (straight) {
      position.array.set(rest);
      if (part.userData.restNormals) part.geometry.attributes.normal.array.set(part.userData.restNormals);
      part.geometry.attributes.normal.needsUpdate = true;
      part.userData.bent = false;
    } else {
      part.updateMatrix();
      const toSpine = part.matrix, fromSpine = part.matrix.clone().invert();
      for (let i = 0; i < position.count; i++) {
        point.fromArray(rest, i * 3).applyMatrix4(toSpine);
        const share = chestShare(point.y);
        if (share > 0) point.lerp(moved.copy(point).applyMatrix4(follow), share);
        point.applyMatrix4(fromSpine).toArray(position.array, i * 3);
      }
      part.geometry.computeVertexNormals();
      part.userData.bent = true;
    }
    position.needsUpdate = true;
    part.geometry.computeBoundingSphere();
    part.geometry.computeBoundingBox();
  }
}
