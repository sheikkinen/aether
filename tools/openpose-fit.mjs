// Read a pose from an OpenPose skeleton: fit Aether's joint angles so the rig's posePoints, seen by a camera, land on
// the 2D keypoints (prototype, brief 948).
//   node tools/openpose-fit.mjs <keypoints.json> [output.yaml] [--view front|side|quarter|<yaw degrees>]
// keypoints.json is OpenPose's own output (people[0].pose_keypoints_2d: x, y, confidence for the 18 COCO points, the
// order of rig.js's POSE_KEYS) or a bare list of 18 [x, y, confidence]. The fit is 2D: depth is a guess the prior and
// the floor settle, so a limb pointing at the camera may come out mirrored front to back (see docs/openpose-to-aether.md).
import * as T from '../dist/vendor/three.module.js';
import {dump} from '../dist/vendor/js-yaml.mjs';
import {createRig, defaultState, JOINTS, posePoints, PRESETS} from '../dist/rig.js';
import {readFile, writeFile} from 'node:fs/promises';

// The joints the fit turns, with the axes it may turn them on; the wings and the halo stay as they are.
const FREE = JOINTS.map(([id]) => id).filter(id => !id.startsWith('wing'));
const KNEE_LIKE = new Set(['elbowL', 'elbowR', 'kneeL', 'kneeR']);   // hinges: X only
const PRIOR = 0.0004;   // pull toward the standing pose per degree squared, against depth flips
const FLOOR = 50;       // penalty per metre squared of joint below the floor

/** Keypoints from OpenPose JSON or a bare list: 18 [x, y, confidence]. */
export function readKeypoints(json) {
  const flat = json?.people?.[0]?.pose_keypoints_2d;
  const points = flat ? Array.from({length: flat.length / 3}, (_, k) => flat.slice(k * 3, k * 3 + 3)) : json;
  if (!Array.isArray(points) || points.length < 18) throw Error('Need 18 OpenPose COCO keypoints');
  return points.slice(0, 18).map(([x, y, c = 1]) => [x, y, c]);
}

/** A camera looking at the figure from a yaw angle (0 = front), level with its middle. */
export function fitCamera(yaw = 0) {
  const camera = new T.PerspectiveCamera(30, 1, 0.01, 100);
  const a = T.MathUtils.degToRad(yaw);
  camera.position.set(Math.sin(a) * 5.5, 0.9, Math.cos(a) * 5.5);
  camera.lookAt(0, 0.9, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

/** Centre the points on their confident mean and scale them to unit spread, so image size and place drop out. */
function normalise(points, weights) {
  let sx = 0, sy = 0, sw = 0;
  points.forEach(([x, y], k) => { sx += x * weights[k]; sy += y * weights[k]; sw += weights[k]; });
  const cx = sx / sw, cy = sy / sw;
  let spread = 0;
  points.forEach(([x, y], k) => { spread += weights[k] * ((x - cx) ** 2 + (y - cy) ** 2); });
  spread = Math.sqrt(spread / sw) || 1;
  return points.map(([x, y]) => [(x - cx) / spread, (y - cy) / spread]);
}

/** The rig's 18 points in image pixels (y down) for a camera and an image size. */
export function projectRig(rig, camera, size = 512) {
  return posePoints(rig).map(p => { const q = p.project(camera); return [(q.x + 1) * size / 2, (1 - q.y) * size / 2]; });
}

/** Fit from every pose file as a starting guess (a body lying down cannot be reached from standing by small turns)
 * and keep the closest; gives the Aether state, the remaining error and the start it came from. */
export function fitPoseFromPresets(keypoints, options = {}) {
  let best = null;
  for (const start of Object.keys(PRESETS).filter(key => key !== options.exclude)) {
    const fit = fitPose(keypoints, {...options, start});
    if (!best || fit.error < best.error) best = {...fit, start};
  }
  return best;
}

/** Fit joint angles and root height to the keypoints from one starting pose; gives the Aether state and the error. */
export function fitPose(keypoints, {yaw = 0, rounds = [24, 12, 6, 3, 1.5], start = 'standing'} = {}) {
  const rig = createRig();
  const camera = fitCamera(yaw);
  const state = defaultState(start);
  const weights = keypoints.map(([, , c]) => (c > 0.05 ? c : 0));
  const target = normalise(keypoints, weights);
  const cost = () => {
    rig.apply(state);
    const seen = normalise(projectRig(rig, camera), weights);
    let error = 0;
    seen.forEach(([x, y], k) => { error += weights[k] * ((x - target[k][0]) ** 2 + (y - target[k][1]) ** 2); });
    let prior = 0;
    for (const id of FREE) for (const angle of state.joints[id]) prior += angle * angle;
    const below = posePoints(rig).reduce((sum, p) => sum + Math.min(0, p.y) ** 2, 0);
    return {total: error + PRIOR * prior / 100 + FLOOR * below, error};
  };
  let best = cost().total;
  for (const step of rounds) {
    for (let moved = true; moved;) {
      moved = false;
      for (const id of FREE) for (const axis of KNEE_LIKE.has(id) ? [0] : [0, 1, 2]) for (const delta of [step, -step]) {
        state.joints[id][axis] += delta;
        const tried = cost().total;
        if (tried < best - 1e-9) { best = tried; moved = true; } else state.joints[id][axis] -= delta;
      }
    }
  }
  rig.apply(state);
  state.rootY -= Math.min(0, ...posePoints(rig).map(p => p.y));   // stand the lowest joint on the floor
  return {state, error: cost().error, rig, camera};
}

if (process.argv[1]?.endsWith('openpose-fit.mjs')) {
  const args = process.argv.slice(2);
  const viewAt = args.indexOf('--view');
  const view = viewAt >= 0 ? args.splice(viewAt, 2)[1] : 'front';
  const yaw = {front: 0, side: 90, quarter: 40}[view] ?? Number(view);
  const [input, output] = args;
  if (!input) { console.log('Usage: node tools/openpose-fit.mjs <keypoints.json> [output.yaml] [--view front|side|quarter|<yaw>]'); process.exit(0); }
  await (await import('../poses.mjs')).loadPosesFromDisk();
  const {state, error, start} = fitPoseFromPresets(readKeypoints(JSON.parse(await readFile(input, 'utf8'))), {yaw});
  const joints = Object.fromEntries(Object.entries(state.joints).filter(([, a]) => a.some(n => n !== 0)).map(([id, a]) => [id, a.map(n => +n.toFixed(1))]));
  const pose = {name: 'Fitted', label: 'Fitted · OpenPose', description: 'A pose read from an OpenPose skeleton; write the prose for the drawing prompt here before use.', rootY: +state.rootY.toFixed(3), joints};
  const text = dump(pose);
  if (output) await writeFile(output, text); else console.log(text);
  console.error(`fit error ${error.toFixed(4)} from the ${start} start (normalised units; under 0.02 is a close fit)`);
}
