// Framing what the picture shows (B-27): a close-up on a hand holds the whole hand, fingertips included, with a margin,
// and a full shot frames the posed body (kneeling, sitting, lying) centred, not its box. Measured on the drawn vertices
// projected through the solved camera. The figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {readScene} from '../dist/scene.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {setHandModel} from '../dist/hand-prop.js';
import {smallHand} from './hand-model-fixture.mjs';

await loadPosesFromDisk();
setHandModel(smallHand().model);   // a hand with five fingers (B-26), long as Nefertiti's
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

/** The picture box (-1..1) of every drawn vertex under `root`, through a scene's solved camera. */
function seenBox(state, root) {
  const [w, h] = state.resolution, lens = sceneCamera(state.camera, w, h), box = new T.Box2(), v = new T.Vector3();
  lens.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  root.traverseVisible(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return;
    for (let i = 0; i < node.geometry.attributes.position.count; i += 3) {
      (node.isSkinnedMesh ? node.getVertexPosition(i, v) : v.fromBufferAttribute(node.geometry.attributes.position, i)).applyMatrix4(node.matrixWorld).project(lens);
      box.expandByPoint(new T.Vector2(v.x, v.y));
    }
  });
  return box;
}

/** Solve and frame a scene of one mannequin with these constraints and this shot. */
async function staged(constraints, shot, props = []) {
  const state = readScene({figures: [{name: 'A', character: 'mannequin', position: [0, 0.99, 0], props}], constraints, camera: {shot}}, () => true);
  const built = await buildScene(state);
  stageScene(state, built);
  return {state, rig: built.rigs[0]};
}

await test('A close-up on a raised hand holds the whole hand, fingertips included, inside a margin', async () => {
  for (const [size, side] of [['close-up', 'three-quarter-right'], ['close-up', 'front'], ['extreme-close-up', 'profile-left'], ['extreme-close-up', 'three-quarter-right']]) {
    const {state, rig} = await staged([{reach: 'a.leftHand', target: 'a.head', offset: [0.25, 0.25, 0.2], palm: 'forward'}], `${size}, ${side}, on a.leftHand`,
      [{prop: 'hand', joint: 'wristL'}]);
    const box = seenBox(state, rig.actor.getObjectByName('Hand prop'));
    assert.ok(box.min.x > -0.95 && box.max.x < 0.95 && box.min.y > -0.95 && box.max.y < 0.95,
      `${size} ${side}: the hand from ${box.min.x.toFixed(2)},${box.min.y.toFixed(2)} to ${box.max.x.toFixed(2)},${box.max.y.toFixed(2)}`);
  }
});

await test('A full shot of a kneeling figure frames the posed body: centred, filling the frame as a standing one does', async () => {
  for (const side of ['three-quarter-right', 'front', 'profile-right']) {
    const {state, rig} = await staged([{pose: 'a', base: 'kneeling'}, {on_ground: 'a'}], `full shot, ${side}, on a`);
    const box = seenBox(state, rig.actor), centre = box.getCenter(new T.Vector2()), size = box.getSize(new T.Vector2());
    assert.ok(Math.abs(centre.x) < 0.06 && Math.abs(centre.y) < 0.06, `${side}: centred at ${centre.x.toFixed(2)}, ${centre.y.toFixed(2)}`);
    assert.ok(Math.max(size.x / 2, size.y / 2) > 0.78, `${side}: fills ${Math.max(size.x / 2, size.y / 2).toFixed(2)} of the frame`);
    assert.ok(box.max.y < 1 && box.min.y > -1 && box.max.x < 1 && box.min.x > -1, `${side}: inside the frame`);
  }
});

await test('A close-up on a pointing hand frames every fingertip, the pointing index too, and stands back from the hand', async () => {
  const {handPoints} = await import('../dist/hand-points.js');
  for (const side of ['front', 'profile-left', 'three-quarter-right']) {
    const state = readScene({figures: [{name: 'A', character: 'mannequin', position: [0, 0.99, 0], hands: {left: 'point'}, props: [{prop: 'hand', joint: 'wristL'}]}],
      constraints: [{reach: 'a.leftHand', target: 'a.head', offset: [0.25, 0.1, 0.4], palm: 'down'}], camera: {shot: `close-up, ${side}, on a.leftHand`}}, () => true);
    const built = await buildScene(state);
    stageScene(state, built);
    const hand = handPoints(built.rigs[0], 'L'), [w, h] = state.resolution, lens = sceneCamera(state.camera, w, h);
    assert.equal(hand.tips.length, 4, 'four fingers');
    lens.updateMatrixWorld(true);
    for (const tip of hand.tips) {
      const seen = tip.clone().project(lens);
      assert.ok(Math.abs(seen.x) < 0.95 && Math.abs(seen.y) < 0.95, `${side}: a fingertip at ${seen.x.toFixed(2)}, ${seen.y.toFixed(2)}`);
    }
    const length = hand.palm.distanceTo(hand.fingertips) * 2;
    assert.ok(lens.position.distanceTo(hand.palm) > 2 * length, `${side}: the camera ${lens.position.distanceTo(hand.palm).toFixed(2)} m from a hand ${length.toFixed(2)} m long`);
  }
});

await test('A close-up on two pressed hands frames the hands: both whole, at least half the frame\'s height', async () => {
  const both = [{prop: 'hand', joint: 'wristL'}, {prop: 'hand', joint: 'wristR'}];
  for (const side of ['front', 'three-quarter-right']) {
    const {state, rig} = await staged([{contact: ['a.leftHand', 'a.rightHand'], at: 'a.chest', offset: [0, 0, 0.18], fingers: 'up'}],
      `close-up, ${side}, on a.leftHand and a.rightHand`, both);
    const box = new T.Box2();
    rig.actor.traverse(node => { if (node.name === 'Hand prop') box.union(seenBox(state, node)); });
    assert.ok(box.min.x > -1 && box.max.x < 1 && box.min.y > -1 && box.max.y < 1, `${side}: both hands inside, ${box.min.y.toFixed(2)} to ${box.max.y.toFixed(2)}`);
    assert.ok(box.max.y - box.min.y >= 1, `${side}: the hands fill ${((box.max.y - box.min.y) / 2).toFixed(2)} of the height`);
  }
});
