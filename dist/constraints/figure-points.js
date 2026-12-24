// The tables of a figure's named points and the limb each end point moves (B-18, B-20, B-27): data only, no imports, so
// every constraint module may read them without a cycle (B-28).

/** The named points of a figure besides its joint ids: [joint, offset in metres at the Angel's size, frame joint]. */
export const FIGURE_POINTS = Object.freeze({
  head: ['head', [0, 0.09, 0.03]], face: ['head', [0, 0.085, 0.13]], neck: ['neck', [0, 0.05, 0]],
  chest: ['chest', [0, 0.13, 0.13]], back: ['chest', [0, 0.13, -0.12]], pelvis: ['root', [0, 0, 0]], belly: ['spine', [0, 0.05, 0.14]],
  leftShoulder: ['shoulderL', [0, 0.06, 0], 'chest'], rightShoulder: ['shoulderR', [0, 0.06, 0], 'chest'],
  leftElbow: ['elbowL', [0, 0, 0]], rightElbow: ['elbowR', [0, 0, 0]],
  leftHand: ['wristL', [0, -0.07, 0]], rightHand: ['wristR', [0, -0.07, 0]],
  leftFingertips: ['wristL', [0, -0.17, 0]], rightFingertips: ['wristR', [0, -0.17, 0]],   // B-27: measured on a hand with
  leftHeel: ['wristL', [0, -0.035, 0]], rightHeel: ['wristR', [0, -0.035, 0]],                // finger bones (hand-points.js);
  leftThumb: ['wristL', [0.03, -0.08, 0.01]], rightThumb: ['wristR', [-0.03, -0.08, 0.01]],   // these on one without
  leftHip: ['hipL', [0, 0, 0]], rightHip: ['hipR', [0, 0, 0]], leftKnee: ['kneeL', [0, 0, 0.06]], rightKnee: ['kneeR', [0, 0, 0.06]],
  leftFoot: ['ankleL', [0, -0.105, 0.06]], rightFoot: ['ankleR', [0, -0.105, 0.06]],
  leftWrist: ['wristL', [0, 0, 0]], rightWrist: ['wristR', [0, 0, 0]], leftAnkle: ['ankleL', [0, 0, 0]], rightAnkle: ['ankleR', [0, 0, 0]],
  leftSole: ['ankleL', [0, -0.105, 0.06]], rightSole: ['ankleR', [0, -0.105, 0.06]],   // B-20: where a nail or a footrest meets the body
  // B-32 partner points: measured on a skinned body's skin (partner-points.js); these on a body without skin
  lips: ['head', [0, 0.03, 0.12]], nose: ['head', [0, 0.085, 0.14]], leftCheek: ['head', [0.06, 0.06, 0.08]], rightCheek: ['head', [-0.06, 0.06, 0.08]],
  nape: ['neck', [0, 0.05, -0.07]], leftWaist: ['spine', [0.165, 0.05, 0]], rightWaist: ['spine', [-0.165, 0.05, 0]],
  lowerBack: ['spine', [0, 0.05, -0.11]], buttocks: ['root', [0, -0.06, -0.125]],
  leftThigh: ['hipL', [0, -0.2, 0.09]], rightThigh: ['hipR', [0, -0.2, 0.09]],
});

/** The limb each end point moves: root joint, hinge joint and end joint of the chain. */
export const LIMB_OF = Object.freeze({
  leftHand: ['shoulderL', 'elbowL', 'wristL'], rightHand: ['shoulderR', 'elbowR', 'wristR'],
  leftGrip: ['shoulderL', 'elbowL', 'wristL'], rightGrip: ['shoulderR', 'elbowR', 'wristR'],   // B-27: hold.js only (points.js GRIP_POINTS)
  leftFoot: ['hipL', 'kneeL', 'ankleL'], rightFoot: ['hipR', 'kneeR', 'ankleR'],
  wristL: ['shoulderL', 'elbowL', 'wristL'], wristR: ['shoulderR', 'elbowR', 'wristR'],
  ankleL: ['hipL', 'kneeL', 'ankleL'], ankleR: ['hipR', 'kneeR', 'ankleR'],
  leftWrist: ['shoulderL', 'elbowL', 'wristL'], rightWrist: ['shoulderR', 'elbowR', 'wristR'],
  leftAnkle: ['hipL', 'kneeL', 'ankleL'], rightAnkle: ['hipR', 'kneeR', 'ankleR'],
  leftSole: ['hipL', 'kneeL', 'ankleL'], rightSole: ['hipR', 'kneeR', 'ankleR'],
  ...Object.fromEntries(['Fingertips', 'Heel', 'Thumb'].flatMap(part => [['left' + part, ['shoulderL', 'elbowL', 'wristL']], ['right' + part, ['shoulderR', 'elbowR', 'wristR']]])),   // B-27
});
