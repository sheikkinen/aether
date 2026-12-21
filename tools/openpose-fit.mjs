// Read a pose from OpenPose skeletons: fit Aether's joint angles so the rig's posePoints, seen by a camera, land on the
// 2D keypoints (brief 948).
//   node tools/openpose-fit.mjs <keypoints.json> [output.yaml] [options]
// Options:
//   --view front|side|quarter|<yaw degrees>   where the camera stood (default front)
//   --person N              which person in a many-person file (default 0)
//   --second <keypoints.json> --second-view <view>   a second picture of the same moment from another side; fitting
//                           both settles depth, which one picture leaves to a guess
//   --name NAME, --character ID   written into the pose file
// keypoints.json: OpenPose's own output (people[N].pose_keypoints_2d) in COCO-18, BODY_25 or COCO-17 / COCO-WholeBody
// order, ComfyUI's POSE_KEYPOINT list, or a bare list of [x, y, confidence]. One view leaves depth to the prior and the
// floor, so a limb pointing at the camera may come out mirrored front to back (docs/openpose-to-aether.md).
import * as T from '../dist/vendor/three.module.js';
import {dump} from '../dist/vendor/js-yaml.mjs';
import {createRig, defaultState, JOINTS, posePoints, PRESETS} from '../dist/rig.js';
import {readFile, writeFile} from 'node:fs/promises';

// The joints the fit turns, with the axes it may turn them on; the wings and the halo stay as they are.
const FREE = JOINTS.map(([id]) => id).filter(id => !id.startsWith('wing'));
const KNEE_LIKE = new Set(['elbowL', 'elbowR', 'kneeL', 'kneeR']);   // hinges: X only
const PRIOR = 0.0004;   // pull toward the standing pose per degree squared, against depth flips
const FLOOR = 50;       // penalty per metre squared of joint below the floor
// How far a body bends, per joint and axis (degrees, XYZ): the fit never steps outside, so it cannot break a neck.
const LIMITS = {
  spine: [[-70, 90], [-45, 45], [-40, 40]], chest: [[-70, 60], [-35, 35], [-30, 30]],
  neck: [[-50, 70], [-70, 70], [-40, 40]], head: [[-80, 50], [-80, 80], [-40, 40]],
  elbowL: [[-155, 5], [0, 0], [0, 0]], elbowR: [[-155, 5], [0, 0], [0, 0]],
  kneeL: [[-5, 160], [0, 0], [0, 0]], kneeR: [[-5, 160], [0, 0], [0, 0]],
  hipL: [[-150, 60], [-60, 60], [-30, 90]], hipR: [[-150, 60], [-60, 60], [-90, 30]],
  ankleL: [[-60, 90], [-30, 30], [-30, 30]], ankleR: [[-60, 90], [-30, 30], [-30, 30]],
  wristL: [[-90, 90], [-90, 90], [-70, 70]], wristR: [[-90, 90], [-90, 90], [-70, 70]],
};
const inLimits = (id, axis, angle) => { const range = LIMITS[id]?.[axis]; return !range || (angle >= range[0] && angle <= range[1]); };
// BODY_25 indices of the 18 COCO-18 points (rig.js POSE_KEYS order); COCO-17 has no neck: it is the shoulders' middle.
const FROM_BODY_25 = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const FROM_COCO_17 = [0, null, 6, 8, 10, 5, 7, 9, 12, 14, 16, 11, 13, 15, 2, 1, 4, 3];
export const VIEWS = {front: 0, side: 90, quarter: 40};

/** Keypoints in COCO-18 order (18 [x, y, confidence]) from any of the formats the tool reads. */
export function readKeypoints(json, {person = 0} = {}) {
  const frame = Array.isArray(json) && json[0]?.people ? json[0] : json;
  const flat = frame?.people ? frame.people[person]?.pose_keypoints_2d : null;
  if (frame?.people && !flat) throw Error(`The file has ${frame.people.length} people; person ${person} does not exist`);
  const points = (flat ? Array.from({length: flat.length / 3}, (_, k) => flat.slice(k * 3, k * 3 + 3)) : frame)
    ?.map(([x, y, c = 1]) => [x, y, c]);
  if (!Array.isArray(points) || points.length < 17) throw Error('Need 18 (COCO-18), 25 (BODY_25) or 17 (COCO) keypoints');
  if (points.length === 18) return points;
  if (points.length === 17 || points.length === 133) {
    const neck = [0, 1].map(k => (points[5][k] + points[6][k]) / 2).concat(Math.min(points[5][2], points[6][2]));
    return FROM_COCO_17.map(k => (k === null ? neck : points[k]));
  }
  if (points.length >= 25) return FROM_BODY_25.map(k => points[k]);
  throw Error(`${points.length} keypoints is no format the tool knows`);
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

/** Turn the rig's joints only (no body refresh): all the fit needs for the keypoints, many times faster. */
function turnJoints(rig, state) {
  rig.joints.root.position.y = state.rootY;
  for (const [id] of JOINTS) rig.joints[id].rotation.set(...state.joints[id].map(T.MathUtils.degToRad), 'XYZ');
  rig.joints.head.updateWorldMatrix(true, false);
}

/** The views to fit: one keypoint list with options.yaw, or a list of {keypoints, yaw}. */
const viewsOf = (keypoints, yaw) => (keypoints[0]?.keypoints ? keypoints : [{keypoints, yaw}]);

/** Fit joint angles and root height to the keypoints of one or more views from one starting pose; gives the Aether
 * state and the error (mean over the views). */
export function fitPose(keypoints, {yaw = 0, rounds = [24, 12, 6, 3, 1.5], start = 'standing'} = {}) {
  const rig = createRig();
  const state = defaultState(start);
  const views = viewsOf(keypoints, yaw).map(view => {
    const weights = view.keypoints.map(([, , c]) => (c > 0.05 ? c : 0));
    return {camera: fitCamera(view.yaw ?? 0), weights, target: normalise(view.keypoints, weights)};
  });
  const cost = () => {
    turnJoints(rig, state);
    let error = 0;
    for (const {camera, weights, target} of views)
      normalise(projectRig(rig, camera), weights).forEach(([x, y], k) => { error += weights[k] * ((x - target[k][0]) ** 2 + (y - target[k][1]) ** 2); });
    error /= views.length;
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
        const angles = state.joints[id];
        if (!inLimits(id, axis, angles[axis] + delta) && inLimits(id, axis, angles[axis])) continue;
        angles[axis] += delta;
        const tried = cost().total;
        if (tried < best - 1e-9) { best = tried; moved = true; } else angles[axis] -= delta;
      }
    }
  }
  turnJoints(rig, state);
  state.rootY -= Math.min(0, ...posePoints(rig).map(p => p.y));   // stand the lowest joint on the floor
  const {error} = cost();
  rig.apply(state);
  return {state, error, rig, camera: views[0].camera};
}

/** The text of a pose file for a fitted state. */
export function fittedPoseText(state, {name = 'Fitted', character} = {}) {
  const joints = Object.fromEntries(Object.entries(state.joints).filter(([, a]) => a.some(n => n !== 0)).map(([id, a]) => [id, a.map(n => +n.toFixed(1))]));
  return dump({name, label: `${name} · OpenPose`, ...(character ? {character} : {}),
    description: 'A pose read from an OpenPose skeleton; write the prose for the drawing prompt here before use.',
    rootY: +state.rootY.toFixed(3), joints}, {flowLevel: 2});
}

/** Read the command line: the inputs, the output and the options. */
function readArguments(args) {
  const named = {};
  const rest = [];
  for (let k = 0; k < args.length; k++) {
    if (args[k].startsWith('--')) named[args[k].slice(2)] = args[++k];
    else rest.push(args[k]);
  }
  const yawOf = view => VIEWS[view] ?? Number(view ?? 0);
  if (named.second && named['second-view'] === undefined) throw Error('--second needs --second-view');
  return {input: rest[0], output: rest[1], person: Number(named.person ?? 0), yaw: yawOf(named.view),
    second: named.second, secondYaw: yawOf(named['second-view']), name: named.name, character: named.character};
}

if (process.argv[1]?.endsWith('openpose-fit.mjs')) {
  try {
    const run = readArguments(process.argv.slice(2));
    if (!run.input) { console.log('Usage: node tools/openpose-fit.mjs <keypoints.json> [output.yaml] [--view front|side|quarter|<yaw>] [--person N] [--second <keypoints.json> --second-view <view>] [--name NAME] [--character ID]'); process.exit(0); }
    await (await import('../node/poses.mjs')).loadPosesFromDisk();
    const read = async file => readKeypoints(JSON.parse(await readFile(file, 'utf8')), {person: run.person});
    const views = [{keypoints: await read(run.input), yaw: run.yaw}];
    if (run.second) views.push({keypoints: await read(run.second), yaw: run.secondYaw});
    const {state, error, start} = fitPoseFromPresets(views);
    const text = fittedPoseText(state, run);
    if (run.output) await writeFile(run.output, text); else console.log(text);
    console.error(`fit error ${error.toFixed(4)} from the ${start} start over ${views.length} view(s) (normalised units; under 0.02 is a close fit)`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
