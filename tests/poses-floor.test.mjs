import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createCharacterRig} from '../dist/characters.js';
import {newScene, placeFigure} from '../dist/scene.js';
import {PRESETS} from '../dist/rig.js';
import {createRig, defaultState} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {poseContacts} from '../tools/pose-contacts.mjs';
import {fitPose, fitCamera, projectRig} from '../tools/openpose-fit.mjs';
await loadPosesFromDisk();

// The floor poses (brief 948): on their own character nothing goes below the floor and every part that should
// rest on it is within 4.5 cm of it.
const RESTING = {
  kneeling: ['kneeL:near', 'kneeR:near', 'kneeL:far', 'kneeR:far', 'ankleL', 'ankleR'],
  'on-fours': ['kneeL:near', 'kneeR:near', 'wristL', 'wristR', 'ankleL', 'ankleR'],
  'jack-o': ['wristL', 'wristR', 'spine', 'head', 'ankleL:toes', 'ankleR:toes'],
};
for (const [key, parts] of Object.entries(RESTING)) {
  const lows = poseContacts(key, PRESETS[key].character);
  for (const [id, low] of Object.entries(lows)) if (id !== 'clothing') assert.ok(low > -0.005, `${key}: ${id} sinks to ${low.toFixed(3)}`);
  for (const id of parts) assert.ok(lows[id] < 0.045, `${key}: ${id} floats at ${lows[id].toFixed(3)}`);
}
{
  // Jack-o (the Jack-O challenge crouch, after the operator's reference picture): standing on the feet with the hips
  // the highest joints, the back curved through the chest joint, the face toward the hands.
  const figure = newScene('jack-o').figures[0];
  const rig = createCharacterRig(figure.character);
  placeFigure(rig, figure, false);
  const at = id => rig.joints[id].getWorldPosition(new T.Vector3());
  const highest = Object.keys(rig.joints).filter(id => !id.startsWith('wing')).sort((a, b) => at(b).y - at(a).y)[0];
  assert.ok(['root', 'hipL', 'hipR'].includes(highest), `jack-o: ${highest} is above the hips`);
  assert.ok(at('kneeL').y > 0.15 && at('hipL').y > 0.4, 'jack-o: the knees are off the floor, the hips high');
  assert.ok(figure.joints.chest[0] < -30, 'jack-o: the back curves through the chest joint');
  assert.ok(new T.Vector3(0, 0, 1).transformDirection(rig.joints.head.matrixWorld).z > 0.5, 'jack-o: the face looks forward');
}
console.log('Floor poses rest on the floor and nothing sinks PASS');

// The chest joint (brief 948): a bend moves only the parts on the spine, and the trunk stays whole across the waist.
for (const character of ['angel', 'conan', 'yasmina']) {
  const figure = newScene('standing', character).figures[0];
  const rig = createCharacterRig(character);
  placeFigure(rig, figure, false);
  rig.actor.updateMatrixWorld(true);
  const shapes = node => node.geometry.attributes.position.array.slice();
  const others = [];
  rig.actor.traverse(node => { if (node.isMesh && node.parent !== rig.joints.spine) others.push([node, shapes(node)]); });
  const neckBefore = rig.joints.neck.getWorldPosition(new T.Vector3());
  placeFigure(rig, {...figure, joints: {...figure.joints, chest: [-50, 0, 0]}}, false);
  rig.actor.updateMatrixWorld(true);
  for (const [node, before] of others) assert.deepEqual(shapes(node), before, `${character}: ${node.parent.name} kept its shape`);
  assert.ok(rig.joints.neck.getWorldPosition(new T.Vector3()).distanceTo(neckBefore) > 0.1, `${character}: the neck follows the chest`);
  const trunk = rig.joints.spine.children.filter(node => node.isMesh && node.visible).sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
  // No tear at the waist: at a 50° bend the back surface stretches about twice (Angel 2.2, Conan 2.0, Yasmine 1.8);
  // a tear would stretch an edge far more.
  const points = trunk.geometry.attributes.position.array, rest = trunk.userData.restPoints, index = trunk.geometry.index.array;
  const edge = (array, i, j) => Math.hypot(array[i * 3] - array[j * 3], array[i * 3 + 1] - array[j * 3 + 1], array[i * 3 + 2] - array[j * 3 + 2]);
  let stretch = 0;
  for (let k = 0; k < index.length; k += 3) for (const [i, j] of [[index[k], index[k + 1]], [index[k + 1], index[k + 2]], [index[k + 2], index[k]]]) {
    const before = edge(rest, i, j);
    if (before > 1e-6) stretch = Math.max(stretch, edge(points, i, j) / before);
  }
  assert.ok(stretch < 2.5, `${character}: the trunk tears (an edge stretches ${stretch.toFixed(2)} times)`);
  placeFigure(rig, figure, false);
  assert.deepEqual([...trunk.geometry.attributes.position.array], [...trunk.userData.restPoints], `${character}: a straight chest restores the trunk`);
}
console.log('The chest joint bends the trunk and nothing else PASS');

// OpenPose to Aether (prototype): keypoints projected from a known pose are fitted back to within a close 2D error.
const source = createRig();
source.apply(defaultState('kneeling'));
const keypoints = projectRig(source, fitCamera(40)).map(([x, y]) => [x, y, 1]);
const {error, rig} = fitPose(keypoints, {yaw: 40, rounds: [16, 8, 4, 2]});
assert.ok(error < 0.02, `fit error ${error}`);
assert.ok(rig.joints.kneeL.rotation.x > 0.6, 'the fitted knee bends');
console.log('OpenPose keypoints fit back to the rig PASS', error.toFixed(4));
