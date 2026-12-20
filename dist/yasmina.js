// Yasmine’s slender mannequin body from game-engine brief 925.

function addSidedParts(joints, addBlob, addLimb) {
  for (const [sign, side] of [[1, 'L'], [-1, 'R']]) {
    joints['shoulder' + side].position.x = 0.16 * sign;
    joints['shoulder' + side].position.y = 0.40;
    joints['hip' + side].position.x = 0.096 * sign;
    addLimb(joints['shoulder' + side], 0.285, 0.046, 0.036);
    addLimb(joints['elbow' + side], 0.25, 0.037, 0.026);
    addBlob(joints['wrist' + side], [0, -0.07, 0], [0.036, 0.075, 0.022]);           // an open hand
    addLimb(joints['hip' + side], 0.41, 0.098, 0.055);
    addBlob(joints['hip' + side], [0.006 * sign, -0.12, 0.005], [0.098, 0.16, 0.092]);  // full thigh
    addLimb(joints['knee' + side], 0.41, 0.055, 0.032);
    addBlob(joints['knee' + side], [0, -0.13, -0.014], [0.057, 0.125, 0.056]);       // calf
    addBlob(joints['ankle' + side], [0, -0.045, 0.05], [0.04, 0.036, 0.105]);        // foot
    addBlob(joints.spine, [0.07 * sign, 0.265, 0.075], [0.066, 0.068, 0.06]);        // breast
    addBlob(joints.root, [0.078 * sign, -0.08, -0.05], [0.108, 0.112, 0.1]);         // buttock
  }
}

/** Add the trunk, neck and head. */
function addTrunkAndHead(THREE, joints, skin, addBlob) {
  addBlob(joints.root, [0, -0.03, 0], [0.205, 0.13, 0.12]);          // pelvis, wider than the waist
  addBlob(joints.root, [0, 0.07, 0.01], [0.165, 0.1, 0.1]);          // lower belly, hips to waist
  addBlob(joints.spine, [0, 0.04, 0.004], [0.112, 0.11, 0.085]);     // narrow waist
  addBlob(joints.spine, [0, 0.14, 0.006], [0.125, 0.1, 0.088]);      // midriff, waist to ribcage
  addBlob(joints.spine, [0, 0.255, 0], [0.145, 0.16, 0.1]);          // ribcage
  addBlob(joints.spine, [0, 0.40, -0.005], [0.17, 0.05, 0.07]);      // shoulder line
  addBlob(joints.spine, [0, 0.445, -0.012], [0.115, 0.05, 0.06]);    // slope from neck to shoulders
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.13, 18), skin);
  neck.position.y = 0.055;
  joints.neck.add(neck);
  addBlob(joints.head, [0, 0.10, 0.005], [0.078, 0.104, 0.09]);      // skull
  addBlob(joints.head, [0, 0.055, 0.028], [0.054, 0.064, 0.058]);    // jaw
  addBlob(joints.head, [0, 0.09, 0.098], [0.012, 0.022, 0.016]);     // nose
  addBlob(joints.head, [0, 0.11, -0.035], [0.092, 0.112, 0.096]);   // hair mass behind the crown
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
