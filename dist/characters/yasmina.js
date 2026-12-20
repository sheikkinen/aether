import {CHEST_HEIGHT} from '../bend.js';
// Yasmine: a tall, slender woman.
// The definition below is everything Aether knows about the character: the UI names, the size, the picture klein
// copies the likeness from, and the words every drawing of it begins with. The body's shapes follow.

/** Yasmine's definition. */
export const CHARACTER = {
  id: 'yasmina',
  name: 'Yasmine',
  description: 'Slender mannequin',
  scale: 0.88,                                        // the figure's size against the Angel, about the floor
  reference: 'references/yasmina.png',                 // relative to the page; not part of the repository
  // The textured look: drawn bare views (not part of the repository) and the capture cameras they were drawn
  // from (node capture.mjs yasmina); skin is the flat colour of the bare look and the last fallback.
  texture: {skin: [201, 179, 163], views: {
    front: {picture: 'references/yasmina-front.png', camera: {position: [0, 0.8571, 3.5512], target: [0, 0.8571, 0.0062], fov: 28}},
    back: {picture: 'references/yasmina-back.png', camera: {position: [0, 0.8571, -3.5389], target: [0, 0.8571, 0.0062], fov: 28}},
    left: {picture: 'references/yasmina-left.png', camera: {position: [3.545, 0.8571, 0.0062], target: [0, 0.8571, 0.0062], fov: 28}},
    right: {picture: 'references/yasmina-right.png', camera: {position: [-3.545, 0.8571, 0.0062], target: [0, 0.8571, 0.0062], fov: 28}}}},
  prompt: 'A tall, slender young woman with a supple waist, dark eyes and a beautiful face, in light silken garments under gossamer robes, a filmy veil and a flowing headdress bound with a triple gold braid on her dark hair, soft slippers on her feet.',
  build: makeYasminaBody,
};

function addSidedParts(joints, addBlob, addLimb) {
  for (const [sign, side] of [[1, 'L'], [-1, 'R']]) {
    joints['shoulder' + side].position.x = 0.172 * sign;
    joints['shoulder' + side].position.y = 0.395 - CHEST_HEIGHT;   // on the chest joint, 0.395 above the spine joint
    joints['hip' + side].position.x = 0.096 * sign;
    addLimb(joints['shoulder' + side], 0.285, 0.05, 0.038);
    addLimb(joints['elbow' + side], 0.25, 0.04, 0.027);
    addBlob(joints['wrist' + side], [0, -0.07, 0], [0.036, 0.075, 0.022]);           // an open hand
    addLimb(joints['hip' + side], 0.41, 0.105, 0.058);
    addBlob(joints['hip' + side], [0.006 * sign, -0.12, 0.005], [0.108, 0.165, 0.1]);   // full thigh
    addLimb(joints['knee' + side], 0.41, 0.06, 0.033);
    addBlob(joints['knee' + side], [0, -0.12, -0.016], [0.065, 0.125, 0.064]);       // calf
    addBlob(joints['ankle' + side], [0, -0.045, 0.05], [0.04, 0.036, 0.105]);        // foot
    addBlob(joints.spine, [0.062 * sign, 0.248, 0.066], [0.074, 0.078, 0.062]);        // breast, lower and closer, flatter on the ribs
    addBlob(joints.root, [0.072 * sign, -0.07, -0.045], [0.1, 0.11, 0.096]);          // buttock, blending into the hip
  }
}

// The torso's outline as [height above the spine joint, half width]: hips, a narrow waist, ribcage, shoulders, neck.
const TORSO_PROFILE = [[-0.28, 0.12], [-0.23, 0.18], [-0.17, 0.2], [-0.1, 0.185], [-0.04, 0.145], [0.04, 0.112], [0.12, 0.118],
  [0.2, 0.135], [0.27, 0.146], [0.34, 0.143], [0.4, 0.13], [0.45, 0.095], [0.49, 0.05], [0.51, 0]];
const TORSO_DEPTH = 0.68;   // front-to-back size as a share of the width

/** Add the trunk, neck and head. */
function addTrunkAndHead(THREE, joints, skin, addBlob) {
  addBlob(joints.root, [0, -0.05, -0.005], [0.165, 0.11, 0.11]);    // pelvis, inside the torso's hip line
  const torso = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(TORSO_PROFILE.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(60), 48), skin);
  torso.scale.z = TORSO_DEPTH;                                       // one smooth shell from hips to neck
  joints.spine.add(torso);
  addBlob(joints.spine, [0, 0.395, -0.005], [0.182, 0.05, 0.07]);    // shoulder line
  addBlob(joints.spine, [0, 0.445, -0.012], [0.115, 0.05, 0.06]);    // slope from neck to shoulders
  joints.neck.position.y = 0.47 - CHEST_HEIGHT;   // a shorter neck than the Angel's, as the bare portraits drew her
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.055, 0.13, 18), skin);
  neck.position.y = 0.045;
  joints.neck.add(neck);
  addBlob(joints.head, [0, 0.098, 0.005], [0.072, 0.096, 0.083]);    // skull
  addBlob(joints.head, [0, 0.055, 0.026], [0.05, 0.059, 0.054]);     // jaw
  addBlob(joints.head, [0, 0.09, 0.098], [0.012, 0.022, 0.016]);     // nose
  addBlob(joints.head, [0, 0.106, -0.033], [0.085, 0.103, 0.089]);  // hair mass behind the crown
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
