// Joint limits per skeleton (B-18, constraints and IK): the range in degrees, [min, max] for each of X, Y and Z, that a
// constraint solve may write into a joint. A solve that needs a joint past its limit is clamped there, and the
// constraint is then reported as missed by what remains. Joints a solve never writes have no row. Hand-posed and
// imported joints are not checked against these tables.

const FULL = [-180, 180];

/** Mirror a left-side row for the right side: X stays, Y and Z change sign. */
const mirror = ([x, [y0, y1], [z0, z1]]) => [x, [-y1, -y0], [-z1, -z0]];

const LEFT = {
  shoulder: [[-180, 75], [-90, 90], [-50, 180]],   // forward raise is negative X; Z lifts the arm out to the side
  elbow: [[-155, 0], [-85, 85], [0, 0]],           // a hinge: negative X bends the forearm forward, never backward; Y twists the forearm
  hip: [[-135, 45], [-60, 60], [-35, 90]],         // negative X lifts the thigh forward; Z spreads the leg out
  knee: [[0, 155], [0, 0], [0, 0]],                // a hinge: positive X bends the shin back, never forward
  wrist: [[-85, 85], [-10, 10], [-35, 35]],         // turned only to press two palms together (contact); the forearm twists
};

/** The human rig (dist/rig.js): every character's figure, mannequin or skinned body, shares it. */
export const HUMAN_LIMITS = Object.freeze({
  root: [FULL, FULL, FULL],
  spine: [[-30, 45], [-35, 35], [-25, 25]],   // B-21 pose qualities: positive X bends the trunk forward, Y twists it to its left
  chest: [[-25, 35], [-30, 30], [-20, 20]],
  neck: [[-45, 50], [-70, 70], [-35, 35]],
  head: [[-40, 45], [-60, 60], [-30, 30]],
  ...Object.fromEntries(Object.entries(LEFT).flatMap(([joint, row]) => [[joint + 'L', row], [joint + 'R', mirror(row)],
    ...(joint === 'shoulder' || joint === 'elbow' ? [[joint + '2L', row], [joint + '2R', mirror(row)]] : [])])),
});

const ANIMAL_LEG = [[-110, 110], [-20, 20], [-20, 20]];

/** The farm animals' joint set (dist/animal-rig.js ANIMAL_JOINTS), turns about the animal's own axes. */
export const QUATERNIUS_LIMITS = Object.freeze({
  neck: [[-70, 70], [-70, 70], [-30, 30]], head: [[-60, 60], [-60, 60], [-30, 30]],
  ...Object.fromEntries(['frontShoulder', 'frontKnee', 'frontFoot', 'hip', 'knee', 'hock', 'hindFoot']
    .flatMap(joint => [[joint + 'L', ANIMAL_LEG], [joint + 'R', ANIMAL_LEG]])),
});

/** The standing Triceratops (dist/animal-rig.js TRICERATOPS_JOINTS): a stiff neck under a heavy skull. */
export const TRICERATOPS_LIMITS = Object.freeze({
  neck: [[-40, 40], [-45, 45], [-20, 20]], head: [[-35, 35], [-35, 35], [-20, 20]],
  ...Object.fromEntries(['frontShoulder', 'frontKnee', 'frontFoot', 'hip', 'knee', 'hindFoot']
    .flatMap(joint => [[joint + 'L', ANIMAL_LEG], [joint + 'R', ANIMAL_LEG]])),
});

const BY_RIG = Object.freeze({human: HUMAN_LIMITS, quaternius: QUATERNIUS_LIMITS, triceratops: TRICERATOPS_LIMITS});

/** The limits table of a rig: 'human', or an animal's rig name (dist/animals.js); unknown rigs are the farm animals'. */
export const limitsOf = rig => BY_RIG[rig] ?? QUATERNIUS_LIMITS;

/** Clamp [x, y, z] degrees to a joint's row; returns the clamped angles and whether anything was cut. */
export function clampJoint(table, joint, angles) {
  const row = table[joint];
  if (!row) return {angles: angles.slice(), clamped: false};
  const out = angles.map((angle, i) => Math.min(row[i][1], Math.max(row[i][0], angle)) + 0);   // + 0: never -0
  return {angles: out, clamped: out.some((angle, i) => Math.abs(angle - angles[i]) > 1e-6)};
}
