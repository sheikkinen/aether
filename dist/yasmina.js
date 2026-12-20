// Yasmine’s slender mannequin body from game-engine brief 925.

function addSidedParts(joints, addBlob, addLimb) {
  for (const [sign, side] of [[1, 'L'], [-1, 'R']]) {
    joints['shoulder' + side].position.x = 0.168 * sign;
    joints['shoulder' + side].position.y = 0.40;
    joints['hip' + side].position.x = 0.088 * sign;
    addLimb(joints['shoulder' + side], 0.285, 0.042, 0.034);
    addLimb(joints['elbow' + side], 0.25, 0.034, 0.025);
    addBlob(joints['wrist' + side], [0, -0.075, 0], [0.042, 0.088, 0.026]);          // an open hand
    addLimb(joints['hip' + side], 0.41, 0.078, 0.048);
    addLimb(joints['knee' + side], 0.41, 0.05, 0.03);
    addBlob(joints['knee' + side], [0, -0.13, -0.012], [0.05, 0.12, 0.05]);          // calf
    addBlob(joints['ankle' + side], [0, -0.035, 0.055], [0.04, 0.032, 0.105]);       // foot
    addBlob(joints.spine, [0.068 * sign, 0.285, 0.07], [0.05, 0.054, 0.042]);        // breast
    addBlob(joints.root, [0.07 * sign, -0.07, -0.045], [0.095, 0.10, 0.085]);        // buttock
  }
}

/** Add the trunk, neck and head. */
function addTrunkAndHead(THREE, joints, skin, addBlob) {
  addBlob(joints.root, [0, -0.03, 0], [0.178, 0.125, 0.105]);        // pelvis
  addBlob(joints.spine, [0, 0.035, 0.004], [0.128, 0.12, 0.088]);    // waist
  addBlob(joints.spine, [0, 0.255, 0], [0.152, 0.165, 0.098]);       // ribcage
  addBlob(joints.spine, [0, 0.40, -0.005], [0.17, 0.05, 0.07]);      // shoulder line
  addBlob(joints.spine, [0, 0.445, -0.012], [0.115, 0.05, 0.06]);    // slope from neck to shoulders
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.13, 18), skin);
  neck.position.y = 0.055;
  joints.neck.add(neck);
  addBlob(joints.head, [0, 0.10, 0.005], [0.083, 0.112, 0.095]);     // skull
  addBlob(joints.head, [0, 0.055, 0.03], [0.06, 0.07, 0.065]);       // jaw
  addBlob(joints.head, [0, 0.09, 0.098], [0.012, 0.022, 0.016]);     // nose
  addBlob(joints.head, [0, 0.11, -0.035], [0.098, 0.12, 0.10]);      // hair mass behind the crown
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
