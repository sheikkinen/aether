import assert from 'node:assert/strict';
import {PRESETS} from '../dist/rig.js';
import {createRig, defaultState} from '../dist/rig.js';
import {loadPosesFromDisk} from '../poses.mjs';
import {poseContacts} from '../tools/pose-contacts.mjs';
import {fitPose, fitCamera, projectRig} from '../tools/openpose-fit.mjs';
await loadPosesFromDisk();

// The floor poses (brief 948): on their own character nothing goes below the floor and every part that should
// rest on it is within 4.5 cm of it.
const RESTING = {
  kneeling: ['kneeL:near', 'kneeR:near', 'kneeL:far', 'kneeR:far', 'ankleL', 'ankleR'],
  'on-fours': ['kneeL:near', 'kneeR:near', 'wristL', 'wristR', 'ankleL', 'ankleR'],
  'jack-o': ['kneeL:near', 'kneeR:near', 'wristL', 'wristR', 'spine', 'head', 'ankleL', 'ankleR'],
};
for (const [key, parts] of Object.entries(RESTING)) {
  const lows = poseContacts(key, PRESETS[key].character);
  for (const [id, low] of Object.entries(lows)) if (id !== 'clothing') assert.ok(low > -0.005, `${key}: ${id} sinks to ${low.toFixed(3)}`);
  for (const id of parts) assert.ok(lows[id] < 0.045, `${key}: ${id} floats at ${lows[id].toFixed(3)}`);
}
assert.ok(poseContacts('jack-o', 'yasmina').root > 0.25, 'jack-o: the hips are raised');
console.log('Floor poses rest on the floor and nothing sinks PASS');

// OpenPose to Aether (prototype): keypoints projected from a known pose are fitted back to within a close 2D error.
const source = createRig();
source.apply(defaultState('kneeling'));
const keypoints = projectRig(source, fitCamera(40)).map(([x, y]) => [x, y, 1]);
const {error, rig} = fitPose(keypoints, {yaw: 40, rounds: [16, 8, 4, 2]});
assert.ok(error < 0.02, `fit error ${error}`);
assert.ok(rig.joints.kneeL.rotation.x > 0.6, 'the fitted knee bends');
console.log('OpenPose keypoints fit back to the rig PASS', error.toFixed(4));
