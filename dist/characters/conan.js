import {CHEST_HEIGHT} from '../bend.js';
// Conan: a massive barbarian with long black hair, a brown tunic and a sword.
import {bendShell} from './shape.js';
import {bakedMaterial, makeSkinnedBody} from '../skinned.js';
// The definition below is everything Aether knows about the character: the UI names, the size, the picture klein
// copies the likeness from, and the words every drawing of it begins with. The body's shapes follow.

/** Conan's definition. */
export const CHARACTER = {
  id: 'conan',
  name: 'Conan',
  description: 'Hero mannequin',
  scale: 1.08,                                        // the figure's size against the Angel, about the floor
  reference: 'references/conan.png',                 // relative to the page; not part of the repository
  // Widths and depths of the body's segments, fitted to drawn front and side views (brief 947; dist/characters.js applyFit).
  fit: {head: [1, 1, 0.055], hip: [0.82, 1.15, 0.02], knee: [0.82, 1]},
  // The textured look: drawn bare views (not part of the repository) and the capture cameras they were drawn
  // from (node texturing/capture.mjs conan); skin is the flat colour of the bare look and the last fallback.
  texture: {skin: [176, 138, 110], views: {
    front: {picture: 'references/conan-front.png', camera: {position: [0, 1.0671, 5.2252], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    frontLeft: {picture: 'references/conan-frontLeft.png', camera: {position: [3.2558, 1.0671, 3.2714], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    left: {picture: 'references/conan-left.png', camera: {position: [4.4348, 1.0671, 0.0156], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    backLeft: {picture: 'references/conan-backLeft.png', camera: {position: [3.2558, 1.0671, -3.2402], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    back: {picture: 'references/conan-back.png', camera: {position: [0, 1.0671, -5.194], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    backRight: {picture: 'references/conan-backRight.png', camera: {position: [-3.2558, 1.0671, -3.2402], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    right: {picture: 'references/conan-right.png', camera: {position: [-4.4348, 1.0671, 0.0156], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}},
    frontRight: {picture: 'references/conan-frontRight.png', camera: {position: [-3.2558, 1.0671, 3.2714], target: [0, 1.0671, 0.0156], fov: 28, size: [1024, 1536]}}}},
  prompt: 'A huge, broad-shouldered barbarian with long straight black hair to his shoulders, a dark, scarred, clean-shaven face and blazing blue eyes, a bull neck and heavily muscled bare arms, in a rough brown tunic with a broad leather belt and a long blade at his hip.',
  // The rigged MakeHuman body (game-engine tools/aether/conan_body.py), when dist/models/ holds it; without it the hero
  // mannequin below is built. Each skin is the base skin under drawn close-ups (texturing/bake-skin.mjs); the first is
  // the default, a figure's `skin` in the scene chooses another (docs/skins-plan.md).
  model: 'models/conan',
  skins: [{id: 'drawn', name: 'Drawn', file: 'models/conan-skin.png'},
    {id: 'realistic', name: 'Realistic', file: 'models/conan-skin-realistic.png'}],
  modelOptional: true,
  build: makeConanBody,
};

/** The rigged body when its model is loaded, else the hero mannequin. */
function makeConanBody(THREE, rig, model) {
  if (!model) return makeHeroBody(THREE, rig);
  if (model.skin) rig.bakedMaterial = bakedMaterial(THREE, model.skin);
  return makeSkinnedBody(THREE, rig, model, new THREE.MeshStandardMaterial({color: 0xb08a6e, roughness: 0.8}));
}

// Conan's body on Aether's own joints (brief 925 addendum 2026-12-20 (11)): a broad, heavily muscled man with long hair
// down his back, a sleeveless tunic whose hem hangs at mid-thigh, and a sword in its scabbard at his left hip. The
// joints' lengths stay; the shoulders sit a little inward of Aether's armour.
const TUNIC_AROUND = 40;
const TUNIC_HALF_WIDTH = [0.2, 0.235, 0.25];   // waist, hips, hem
const TUNIC_HALF_DEPTH = [0.15, 0.165, 0.175];
const HEM_SHARE = 0.42;                            // how far down the thigh the hem hangs

/** Add the heavy arms, legs, fists, feet and the chest muscles of both sides to their joints. */
function addSidedParts(joints, addBlob, addLimb) {
  for (const [sign, side] of [[1, 'L'], [-1, 'R']]) {
    joints['shoulder' + side].position.x = 0.205 * sign;
    joints['shoulder' + side].position.y = 0.385 - CHEST_HEIGHT;   // on the chest joint, 0.385 above the spine joint
    joints['hip' + side].position.x = 0.11 * sign;
    addLimb(joints['shoulder' + side], 0.285, 0.088, 0.068);
    addBlob(joints['shoulder' + side], [0.012 * sign, -0.035, 0], [0.092, 0.098, 0.092]);  // deltoid
    addBlob(joints['shoulder' + side], [0, -0.13, 0.03], [0.075, 0.1, 0.072]);           // biceps
    addBlob(joints['shoulder' + side], [0, -0.12, -0.03], [0.068, 0.1, 0.062]);         // triceps
    addLimb(joints['elbow' + side], 0.25, 0.074, 0.05);
    addBlob(joints['elbow' + side], [0, -0.075, 0], [0.086, 0.105, 0.072]);                // forearm muscle
    addBlob(joints['wrist' + side], [0, -0.08, 0.005], [0.05, 0.095, 0.03]);            // an open hand, palm forward
    addLimb(joints['hip' + side], 0.41, 0.125, 0.08);
    addBlob(joints['hip' + side], [0, -0.17, 0.02], [0.115, 0.17, 0.105]);             // thigh muscle
    addLimb(joints['knee' + side], 0.41, 0.075, 0.042);   // the shin tapers to a slim ankle
    addBlob(joints['knee' + side], [0, -0.11, -0.025], [0.092, 0.14, 0.09]);              // calf, high on the shin
    addBlob(joints['ankle' + side], [0, -0.04, 0.06], [0.062, 0.048, 0.14]);              // foot in a boot
    addBlob(joints.spine, [0.095 * sign, 0.29, 0.08], [0.12, 0.09, 0.075]);              // chest muscle
    addBlob(joints.spine, [0.135 * sign, 0.2, -0.03], [0.095, 0.16, 0.1]);                // the wide back
  }
}

// The torso's outline as [height above the spine joint, half width]: hips, a firm waist, the ribcage widening to a
// broad chest, then in to the neck. Drawn bare portraits showed the stacked belly balls read as a gut.
const TORSO_PROFILE = [[-0.285, 0.04], [-0.27, 0.11], [-0.25, 0.155], [-0.21, 0.192], [-0.19, 0.2], [-0.12, 0.2], [-0.04, 0.182], [0.04, 0.172], [0.12, 0.188],
  [0.2, 0.222], [0.27, 0.248], [0.34, 0.25], [0.4, 0.228], [0.45, 0.17], [0.49, 0.09], [0.51, 0]];
const TORSO_DEPTH = 0.72;   // front-to-back size as a share of the width; drawn profiles are deep in chest and back (brief 947)
// The torso's curve from the side as [height above the spine joint, forward shift], from drawn profiles (brief 947):
// the chest forward, the belly a little (the drawings' bigger belly is the model's bulk, not Conan's flat stomach).
const TORSO_CURVE = [[-0.24, 0], [-0.12, 0.02], [0, 0.04], [0.12, 0.035], [0.27, 0.02], [0.4, 0], [0.51, -0.03]];

/** Add the trunk, the thick neck, the head and the long hair. */
function addTrunkAndHead(THREE, joints, skin, addBlob) {
  addBlob(joints.root, [0, -0.04, 0], [0.19, 0.13, 0.125]);          // pelvis, inside the torso's hip line
  const torso = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(TORSO_PROFILE.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(60), 48), skin);
  torso.scale.z = TORSO_DEPTH;                                        // one wedge from the hips to the broad chest
  bendShell(torso, TORSO_CURVE, TORSO_DEPTH);
  joints.spine.add(torso);
  addBlob(joints.spine, [0, 0.415, -0.02], [0.22, 0.085, 0.105]);    // trapezius, neck to shoulders, sloping down
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.125, 0.22, 24), skin);   // tapers into the jaw, its foot sunk in the torso
  neck.position.set(0, 0.005, -0.022);
  joints.neck.add(neck);
  addBlob(joints.neck, [0, 0.112, -0.022], [0.088, 0.045, 0.088]);   // rounds the neck's top edge under the skull
  addBlob(joints.spine, [0, 0.47, -0.015], [0.15, 0.09, 0.105]);   // the bull neck's base, climbing the neck and sloping out to the shoulders
  addBlob(joints.head, [0, 0.1, 0.005], [0.093, 0.116, 0.102]);      // skull
  addBlob(joints.head, [0, 0.015, 0.035], [0.086, 0.088, 0.079]);      // heavy jaw, down to the chin where drawn faces end it (brief 947)
  addBlob(joints.head, [0, 0.1, -0.038], [0.097, 0.121, 0.093]);     // hair over the crown
  addBlob(joints.head, [0, -0.04, -0.06], [0.14, 0.17, 0.08]);       // hair falling to the shoulders, wider than the jaw (brief 947: the drawn hair)
}

/** The sword in its scabbard, hung from the pelvis at the left hip, point down and back. */
function addSword(THREE, joints, leather, steel) {
  const sword = new THREE.Group();
  sword.position.set(0.215, -0.02, -0.02);
  sword.rotation.set(-0.22, 0, 0.1);
  joints.root.add(sword);
  const part = (shape, material, y) => { const mesh = new THREE.Mesh(shape, material); mesh.position.y = y; sword.add(mesh); };
  part(new THREE.BoxGeometry(0.06, 0.8, 0.025), leather, -0.4);   // scabbard
  part(new THREE.BoxGeometry(0.2, 0.025, 0.035), steel, 0.015);   // cross-guard
  part(new THREE.CylinderGeometry(0.018, 0.018, 0.15, 10), leather, 0.1);   // grip
  part(new THREE.SphereGeometry(0.03, 12, 8), steel, 0.19);       // pommel
}

/** An empty tunic skirt of three rings joined into a tube; `placeTunic` fills in its points. */
function makeTunic(THREE, cloth) {
  const rings = TUNIC_HALF_WIDTH.length, points = new Float32Array(rings * TUNIC_AROUND * 3), triangles = [];
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let step = 0; step < TUNIC_AROUND; step++) {
      const here = ring * TUNIC_AROUND + step, beside = ring * TUNIC_AROUND + (step + 1) % TUNIC_AROUND;
      triangles.push(here, beside, here + TUNIC_AROUND, beside, beside + TUNIC_AROUND, here + TUNIC_AROUND);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(points, 3));
  shape.setIndex(triangles);
  const tunic = new THREE.Mesh(shape, cloth);
  tunic.name = 'Tunic';
  tunic.frustumCulled = false;
  return {tunic, shape, points};
}

/** Lay the tunic's rings from the waist to the hem so that it follows both thighs as they stand now. */
function placeTunic(THREE, rig, shape, points) {
  rig.actor.updateMatrixWorld(true);
  const jointPlace = joint => rig.joints[joint].getWorldPosition(new THREE.Vector3());
  const hemOf = side => jointPlace('hip' + side).lerp(jointPlace('knee' + side), HEM_SHARE);
  const hips = jointPlace('hipL').lerp(jointPlace('hipR'), 0.5), hem = hemOf('L').lerp(hemOf('R'), 0.5);
  const centres = [rig.joints.spine.localToWorld(new THREE.Vector3(0, 0.03, 0)), hips, hem];
  const legGap = [0, 0, hemOf('L').distanceTo(hemOf('R')) / 2 - hips.distanceTo(jointPlace('hipL'))];
  const across = jointPlace('hipL').sub(jointPlace('hipR')).normalize();
  for (let ring = 0; ring < centres.length; ring++) {
    const along = centres[Math.min(ring + 1, centres.length - 1)].clone().sub(centres[Math.max(ring - 1, 0)]).normalize();
    let forward = across.clone().cross(along).normalize();
    if (forward.lengthSq() < 0.5) forward = new THREE.Vector3(0, 0, 1);
    for (let step = 0; step < TUNIC_AROUND; step++) {
      const angle = step / TUNIC_AROUND * Math.PI * 2;
      const point = centres[ring].clone()
        .addScaledVector(across, Math.cos(angle) * (TUNIC_HALF_WIDTH[ring] + Math.max(legGap[ring], 0)))
        .addScaledVector(forward, Math.sin(angle) * TUNIC_HALF_DEPTH[ring]);
      points.set(rig.actor.worldToLocal(point).toArray(), (ring * TUNIC_AROUND + step) * 3);
    }
  }
  shape.attributes.position.needsUpdate = true;
  shape.computeVertexNormals();
  shape.computeBoundingSphere();
}

/** Build Conan's body on the rig and return the tunic updater. */
export function makeHeroBody(THREE, rig) {
  const skin = new THREE.MeshStandardMaterial({color: 0xb08a6e, roughness: 0.8});
  const cloth = new THREE.MeshStandardMaterial({color: 0x7a5a3c, roughness: 0.95, side: THREE.DoubleSide});
  const leather = new THREE.MeshStandardMaterial({color: 0x4a3322, roughness: 0.9});
  const steel = new THREE.MeshStandardMaterial({color: 0xb8bcc2, roughness: 0.4});
  for (const worn of [cloth, leather, steel]) worn.userData.clothing = true;   // hidden in the bare and textured looks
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
  addSword(THREE, rig.joints, leather, steel);
  const {tunic, shape, points} = makeTunic(THREE, cloth);
  rig.actor.add(tunic);
  return () => placeTunic(THREE, rig, shape, points);
}
