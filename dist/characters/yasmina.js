// Yasmine: a tall, slender woman.
import {CHEST_HEIGHT} from '../bend.js';
import {bendShell} from './shape.js';
// The definition below is everything Aether knows about the character: the UI names, the size, the picture klein
// copies the likeness from, and the words every drawing of it begins with. The body's shapes follow.

/** Yasmine's definition. */
export const CHARACTER = {
  id: 'yasmina',
  name: 'Yasmine',
  description: 'Slender mannequin',
  scale: 0.88,                                        // the figure's size against the Angel, about the floor
  reference: 'references/yasmina.png',                 // relative to the page; not part of the repository
  // Widths and depths of the body's segments, fitted to drawn front and side views (brief 947; dist/characters.js applyFit).
  fit: {root: [1, 1, 0.03], spine: [1, 1, 0.06], head: [1, 1, 0.05], hip: [0.72, 1, -0.02], knee: [0.8, 1]},
  // The textured look: drawn bare views (not part of the repository) and the capture cameras they were drawn
  // from (node texturing/capture.mjs yasmina); skin is the flat colour of the bare look and the last fallback.
  texture: {skin: [201, 179, 163], views: {
    front: {picture: 'references/yasmina-front.png', camera: {position: [0, 0.8601, 3.917], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    frontLeft: {picture: 'references/yasmina-frontLeft.png', camera: {position: [2.4976, 0.8601, 2.5363], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    left: {picture: 'references/yasmina-left.png', camera: {position: [3.5322, 0.8601, 0.0387], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    backLeft: {picture: 'references/yasmina-backLeft.png', camera: {position: [2.4976, 0.8601, -2.4589], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    back: {picture: 'references/yasmina-back.png', camera: {position: [0, 0.8601, -3.8396], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    backRight: {picture: 'references/yasmina-backRight.png', camera: {position: [-2.4976, 0.8601, -2.4589], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    right: {picture: 'references/yasmina-right.png', camera: {position: [-3.5322, 0.8601, 0.0387], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}},
    frontRight: {picture: 'references/yasmina-frontRight.png', camera: {position: [-2.4976, 0.8601, 2.5363], target: [0, 0.8601, 0.0387], fov: 28, size: [1024, 1536]}}}},
  prompt: 'A tall, slender young woman with a supple waist, dark eyes and a beautiful face, in light silken garments under gossamer robes, a filmy veil and a flowing headdress bound with a triple gold braid on her dark hair, soft slippers on her feet.',
  build: makeYasminaBody,
};

function addSidedParts(joints, addBlob, addLimb) {
  for (const [sign, side] of [[1, 'L'], [-1, 'R']]) {
    joints['shoulder' + side].position.x = 0.172 * sign;
    joints['shoulder' + side].position.y = 0.395 - CHEST_HEIGHT;   // on the chest joint, 0.395 above the spine joint
    joints['hip' + side].position.x = 0.096 * sign;
    joints['hip' + side].position.z = 0.035;   // under the hips as drawn, forward of the spine, so a bent thigh's top stays in front of the buttocks (brief 947)
    addLimb(joints['shoulder' + side], 0.285, 0.05, 0.038);
    addLimb(joints['elbow' + side], 0.25, 0.04, 0.027);
    addBlob(joints['wrist' + side], [0, -0.07, 0], [0.036, 0.075, 0.022]);           // an open hand
    addLimb(joints['hip' + side], 0.41, 0.105, 0.058);
    addBlob(joints['hip' + side], [0.006 * sign, -0.12, 0.005], [0.108, 0.165, 0.1]);   // full thigh
    addLimb(joints['knee' + side], 0.41, 0.06, 0.033);
    addBlob(joints['knee' + side], [0, -0.12, -0.016], [0.065, 0.125, 0.064]);       // calf
    addBlob(joints['ankle' + side], [0, -0.045, 0.05], [0.04, 0.036, 0.105]);        // foot
    addBlob(joints.spine, [0.08 * sign, 0.285, 0.072], [0.068, 0.068, 0.062]);         // breast, where the drawn views put it (brief 947)
    addBlob(joints.root, [0.088 * sign, -0.03, -0.05], [0.078, 0.095, 0.08]);         // buttock, blending into the hip, its own side of the cleft
  }
}

// The torso's outline as [height above the spine joint, half width]: hips, a narrow waist, ribcage, shoulders, neck.
// It narrows into the crotch between the thighs, so the hips run into the thighs with no ledge; its waist is the
// drawn one (brief 947).
const TORSO_PROFILE = [[-0.205, 0.03], [-0.19, 0.1], [-0.17, 0.145], [-0.15, 0.168], [-0.13, 0.18], [-0.1, 0.177], [-0.04, 0.167], [0.04, 0.148], [0.12, 0.126],
  [0.2, 0.13], [0.27, 0.142], [0.34, 0.143], [0.4, 0.13], [0.45, 0.095], [0.49, 0.05], [0.51, 0]];
const TORSO_DEPTH = 0.68;   // front-to-back size as a share of the width
// The torso's curve from the side as [height above the spine joint, forward shift]: the belly forward, the neck's base
// and the lower belly back, measured against drawn side views (brief 947; the whole trunk also sits forward of the
// spine, see `fit`).
const TORSO_CURVE = [[-0.18, -0.03], [-0.106, -0.03], [-0.032, 0], [0.043, 0.015], [0.117, 0.028], [0.191, 0.02], [0.265, 0], [0.34, -0.01], [0.414, -0.065], [0.51, -0.065]];

/** Add the trunk, neck and head. */
function addTrunkAndHead(THREE, joints, skin, addBlob) {
  addBlob(joints.root, [0, 0.01, -0.005], [0.165, 0.06, 0.11]);     // pelvis, inside the torso's hip line, above the crotch
  const torso = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(TORSO_PROFILE.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(60), 48), skin);
  torso.scale.z = TORSO_DEPTH;                                       // one smooth shell from hips to neck
  bendShell(torso, TORSO_CURVE, TORSO_DEPTH);
  joints.spine.add(torso);
  addBlob(joints.spine, [0, 0.395, -0.065], [0.182, 0.05, 0.07]);    // shoulder line (back of the spine's forward fit)
  addBlob(joints.spine, [0, 0.445, -0.072], [0.115, 0.05, 0.06]);    // slope from neck to shoulders (back of the spine's forward fit)
  joints.neck.position.y = 0.47 - CHEST_HEIGHT;   // a shorter neck than the Angel's, as the bare portraits drew her
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.055, 0.13, 18), skin);
  neck.position.y = 0.045;
  joints.neck.add(neck);
  addBlob(joints.head, [0, 0.098, 0.005], [0.072, 0.096, 0.083]);    // skull
  addBlob(joints.head, [0, 0.03, 0.035], [0.064, 0.075, 0.058]);     // jaw, down to the chin where drawn faces end it (brief 947)
  addBlob(joints.head, [0, 0.106, -0.033], [0.085, 0.103, 0.089]);  // hair mass behind the crown
  addBlob(joints.head, [0, -0.03, -0.05], [0.1, 0.16, 0.065]);       // long hair falling beside the neck (brief 947: the drawn hair)
  addBlob(joints.head, [0, -0.2, -0.09], [0.08, 0.12, 0.025]);      // long hair down the back to the shoulder blades, where the drawings end it (brief 947)
}

/** An empty skirt mesh of rings joined into a tube; `placeSkirt` fills in its points. */
export function makeYasminaBody(THREE, rig) {
  const skin = new THREE.MeshStandardMaterial({color: 0xc9b3a3, roughness: 0.8});
  const sphere = new THREE.SphereGeometry(1, 28, 18);
  const addBlob = (joint, position, radii) => {
    const blob = new THREE.Mesh(sphere, skin);
    blob.position.set(...position);
    blob.scale.set(...radii);
    joint.add(blob);
  };
  const addLimb = (joint, length, topRadius, bottomRadius) => {
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(topRadius, bottomRadius, length, 20), skin);
    limb.position.set(0, -length / 2, 0);
    joint.add(limb);
    addBlob(joint, [0, 0, 0], [topRadius, topRadius, topRadius]);
  };
  addSidedParts(rig.joints, addBlob, addLimb);
  addTrunkAndHead(THREE, rig.joints, skin, addBlob);
}
