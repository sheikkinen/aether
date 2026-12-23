// Viewpoints (B-19, game-engine docs/2026-12-23-plan-aether-viewpoints.md): a scene's `camera.shot:` read and checked,
// solved into the camera's position, target, fov and roll on the subject's own landmarks, and the roll honoured by the
// cameras every pass draws through. The figures are the Angel's mannequin, which needs no model file.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene, sceneCamera} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {keypoints} from '../dist/passes.js';
import {closeupCamera} from '../node/closeups.mjs';
import {applyShot, pictureBox, shotPoints, solveShot} from '../dist/camera/frame.js';
import {readShot, shotFromWords, SHOT_SIZES} from '../dist/camera/shots.js';
import {STUDIO_RESOLUTIONS} from '../dist/resolutions.js';
import {solveScene} from '../dist/constraints/solve.js';
import {entityYaw, figurePoint} from '../dist/constraints/points.js';

await loadPosesFromDisk();

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const CAMERA = {position: [0, 1.2, 5], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};

/** A scene of Angel mannequins named `names`, the first at the origin turned by `turn` degrees, the rest 1.2 m apart. */
function sceneOf(names, {pose = 'standing', turn = 0, camera = CAMERA, resolution = [1536, 1024], constraints} = {}) {
  const scene = newScene(pose);
  scene.figures = names.map((name, k) => ({...poseFigure(pose, 'angel', [1.2 * k, 0]), name}));
  scene.figures[0].joints.root = [0, turn, 0];
  return readScene({...scene, camera, resolution, ...(constraints ? {constraints} : {})}, () => true);
}

/** Build a scene and give its world as the solver wants it. */
async function worldOf(scene) {
  const built = await buildScene(scene);
  return {state: scene, rigs: built.rigs, animals: built.animals, props: built.props, built};
}

/** Solve a shot written as words on a scene and give the camera it draws through. */
function shotCamera(world, words, [w, h] = world.state.resolution) {
  const shot = readShot(words, world.state), entry = {...solveShot(shot, world, [w, h]), orthoScale: 3.6};
  return {shot, entry, camera: sceneCamera(entry, w, h)};
}

/** How far a picture's up (the world's up at the target) is turned counter-clockwise, in degrees, for a w x h picture. */
function pictureTurn(camera, target, [w, h]) {
  const a = V(...target).project(camera), b = V(...target).add(V(0, .05, 0)).project(camera);
  return Math.atan2(-(b.x - a.x) * w, (b.y - a.y) * h) * 180 / Math.PI;
}

await test('A shot is read from words or from its fields alike, and a bad one is refused naming what is wrong', () => {
  const scene = sceneOf(['Kali', 'Nefertiti']);
  assert.deepEqual(readShot('close-up, low angle, on Kali', scene), {size: 'close-up', subject: 'Kali', angle: 'low', side: 'front', lens: 'normal'});
  assert.deepEqual(readShot('CU, three-quarter left, telephoto, on kali', scene), readShot({size: 'close-up', subject: 'kali', side: 'three-quarter-left', lens: 'telephoto'}, scene));
  assert.deepEqual(readShot("medium, bird's eye, wide lens, on nefertiti", scene).lens, 'wide');
  assert.deepEqual(readShot('wide, on nefertiti', scene).size, 'wide');
  assert.deepEqual(shotFromWords('medium, dutch 25 right, on kali').dutch, -25);
  assert.equal(readShot({size: 'medium', subject: 'kali', angle: 'dutch'}, scene).dutch, 15);
  assert.deepEqual(readShot('two-shot, on Kali and Nefertiti', scene).subject, ['Kali', 'Nefertiti']);
  assert.equal(readShot('extreme wide', scene).subject, undefined);
  assert.throws(() => readShot('close-up, on Thuvia', scene), /no figure, animal or prop called Thuvia; names are .*kali/);
  assert.throws(() => readShot('close-up, sideways, on kali', scene), /"sideways" is not a shot size/);
  assert.throws(() => readShot({subject: 'kali'}, scene), /needs a size/);
  assert.throws(() => readShot('two-shot, on kali', scene), /two-shot needs two subjects/);
  assert.throws(() => readShot({size: 'medium', subject: 'kali', angle: 'dutch', dutch: 60}, scene), /dutch must be a roll/);
});

await test('A scene with a shot needs no camera numbers, keeps shot and roll through Export and Import, and refuses a roll past 45°', () => {
  const scene = sceneOf(['Kali'], {camera: {shot: 'medium, dutch, on kali'}});
  assert.equal(scene.camera.fov, 40);
  assert.deepEqual(scene.camera.shot, {size: 'medium', subject: 'kali', angle: 'dutch', side: 'front', lens: 'normal', dutch: 15});
  const rolled = sceneOf(['Kali'], {camera: {...CAMERA, roll: -12}});
  const again = readScene(load(dump({...rolled, closeups: [{name: 'eyes', camera: {position: [0, 1.6, 1], target: [0, 1.6, 0], fov: 30, roll: 10}}]})), () => true);
  assert.equal(again.camera.roll, -12);
  assert.equal(again.closeups[0].camera.roll, 10);
  assert.equal(sceneOf(['Kali']).camera.roll, undefined, 'an unrolled camera writes no roll');
  assert.throws(() => sceneOf(['Kali'], {camera: {...CAMERA, roll: 50}}), /camera.roll must be -45 to 45/);
  assert.throws(() => sceneOf(['Kali'], {camera: {shot: 'close-up, on nobody'}}), /no figure, animal or prop called nobody/);
});

await test('Each figure shot size fills the frame with its span within 10 % at every studio size, angle and side', async () => {
  for (const {size: resolution} of STUDIO_RESOLUTIONS) {
    const world = await worldOf(sceneOf(['Kali', 'Nefertiti'], {turn: 30, resolution}));
    for (const size of ['extreme-close-up', 'close-up', 'medium-close-up', 'medium', 'cowboy', 'full']) {
      for (const angle of ['eye-level', 'high', 'low', 'dutch']) {
        for (const side of ['front', 'three-quarter-left', 'profile-right']) {
          const shot = readShot({size, subject: 'kali', angle, side}, world.state), [w, h] = resolution;
          const camera = sceneCamera({...solveShot(shot, world, resolution), orthoScale: 3.6}, w, h);
          const seen = pictureBox(shotPoints(shot, world), camera), fill = SHOT_SIZES[size].fill, label = `${size} ${angle} ${side} ${w}x${h}`;
          const filled = Math.max(seen.halfY, SHOT_SIZES[size].box ? seen.halfX : 0);
          assert.ok(Math.abs(filled / fill - 1) <= .1, `${label}: fills ${filled.toFixed(3)} of ${fill}`);
          assert.ok(Math.abs(seen.cx) < .05 && Math.abs(seen.cy) < .05, `${label}: span centred (${seen.cx.toFixed(3)}, ${seen.cy.toFixed(3)}, fill ${filled.toFixed(3)})`);
          assert.ok(seen.halfX <= 1.001 || !SHOT_SIZES[size].box, `${label}: the box is inside the frame`);
        }
      }
    }
  }
});

await test('A close-up shows the face from chin to crown, larger than a medium shot shows it', async () => {
  const world = await worldOf(sceneOf(['Kali']));
  const faceSpan = words => {
    const {camera} = shotCamera(world, words), rig = world.rigs[0];
    return pictureBox([figurePoint(rig, 'head').add(V(0, .14, 0)), figurePoint(rig, 'head').add(V(0, -.12, 0))], camera).halfY;
  };
  const close = faceSpan('close-up, on kali'), medium = faceSpan('medium, on kali'), extreme = faceSpan('extreme close-up, on kali');
  assert.ok(close > .6 && close < 1, `close-up face fills ${close.toFixed(2)}`);
  assert.ok(medium < close / 2.5, `medium face ${medium.toFixed(2)} against close-up ${close.toFixed(2)}`);
  assert.ok(extreme > 1, 'the extreme close-up crops the face to the eyes');
});

await test('The side is measured from the subject\'s own facing, and the angle raises or lowers the camera', async () => {
  const world = await worldOf(sceneOf(['Kali'], {turn: 70})), yaw = entityYaw(world, {kind: 'figure', index: 0});
  const front = V(Math.sin(yaw), 0, Math.cos(yaw)), left = V(Math.cos(yaw), 0, -Math.sin(yaw));
  const from = words => { const {entry} = shotCamera(world, words); return V(...entry.position).sub(V(...entry.target)).setY(0).normalize(); };
  assert.ok(from('medium, front, on kali').dot(front) > .99);
  assert.ok(from('medium, behind, on kali').dot(front) < -.99);
  assert.ok(from('medium, profile left, on kali').dot(left) > .99);
  assert.ok(from('medium, profile right, on kali').dot(left) < -.99);
  const quarter = from('medium, three-quarter left, on kali');
  assert.ok(Math.abs(quarter.dot(front) - Math.SQRT1_2) < .01 && quarter.dot(left) > .7);
  const rise = words => { const {entry} = shotCamera(world, words); const d = V(...entry.position).sub(V(...entry.target)); return Math.asin(d.y / d.length()) * 180 / Math.PI; };
  assert.ok(Math.abs(rise('medium, high, on kali') - 30) < 1);
  assert.ok(Math.abs(rise('medium, low, on kali') + 30) < 1);
  assert.ok(rise("full, bird's eye, on kali") > 85);
  const worm = shotCamera(world, "medium, worm's eye, on kali").entry;
  assert.ok(worm.position[1] < .2 && worm.position[1] >= .049 && rise("medium, worm's eye, on kali") < -45, 'worm\'s eye: from the floor, looking up');
  const eyes = shotCamera(world, 'full, eye level, on kali').entry, eyeHeight = figurePoint(world.rigs[0], 'face').y;
  assert.ok(Math.abs(eyes.position[1] - eyeHeight) < .05, 'eye level: the camera at the subject\'s eyes');
});

await test('A telephoto close-up stands further back than a normal one, and a normal one than a wide one', async () => {
  const world = await worldOf(sceneOf(['Kali']));
  const away = lens => { const {entry} = shotCamera(world, `close-up, ${lens}, on kali`); return V(...entry.position).distanceTo(V(...entry.target)); };
  const [wide, normal, tele] = [away('wide lens'), away('normal'), away('telephoto')];
  assert.ok(wide < normal && normal < tele && tele > 1.8 * normal, `${wide.toFixed(2)} < ${normal.toFixed(2)} < ${tele.toFixed(2)}`);
});

await test('A Dutch angle rolls the picture by its degrees within 0.5°, the pose keypoints turn with it, and close-ups keep their roll', async () => {
  for (const {size} of STUDIO_RESOLUTIONS) {
    const world = await worldOf(sceneOf(['Kali'], {resolution: size}));
    for (const roll of [10, 15, 25, -10, -25]) {
      const {entry, camera} = shotCamera(world, `medium, dutch ${Math.abs(roll)} ${roll > 0 ? 'left' : 'right'}, on kali`, size);
      assert.equal(entry.roll, roll);
      assert.ok(Math.abs(pictureTurn(camera, entry.target, size) - roll) < .5, `${size}: roll ${roll} turned ${pictureTurn(camera, entry.target, size).toFixed(2)}`);
    }
  }
  const world = await worldOf(sceneOf(['Kali'])), [w, h] = [1536, 1024], entry = {...CAMERA, position: [0, 1.4, 3], target: [0, 1.2, 0]};
  const flat = keypoints(world.rigs, sceneCamera(entry, w, h), w, h)[0], turned = keypoints(world.rigs, sceneCamera({...entry, roll: 20}, w, h), w, h)[0];
  const centre = sceneCamera(entry, w, h), mid = V(...entry.target).project(centre), [cx, cy] = [(mid.x + 1) * w / 2, (1 - mid.y) * h / 2];
  const angle = ([x, y]) => Math.atan2(-(y - cy), x - cx);
  const neck = 1, hip = 8;   // OpenPose neck and right hip, far apart
  const turn = (angle(turned[neck]) - angle(turned[hip])) - (angle(flat[neck]) - angle(flat[hip]));
  assert.ok(Math.abs(Math.abs(turn) * 180 / Math.PI) < 1, 'the skeleton keeps its shape');
  const before = Math.atan2(-(flat[neck][1] - flat[hip][1]), flat[neck][0] - flat[hip][0]), after = Math.atan2(-(turned[neck][1] - turned[hip][1]), turned[neck][0] - turned[hip][0]);
  assert.ok(Math.abs((after - before) * 180 / Math.PI - 20) < 1, `pose keypoints turned ${((after - before) * 180 / Math.PI).toFixed(2)}°`);
  const close = closeupCamera({camera: {position: [0, 1.6, 1], target: [0, 1.6, 0], fov: 30, roll: 10}}, w, h);
  assert.ok(Math.abs(pictureTurn(close, [0, 1.6, 0], [w, h]) - 10) < .5, 'a close-up keeps its roll');
});

await test('A two-shot holds both figures; over the shoulder looks past the first at the second', async () => {
  const world = await worldOf(sceneOf(['Kali', 'Nefertiti'], {turn: 90}));
  const two = shotCamera(world, 'two-shot, on kali and nefertiti');
  const boxes = shotPoints(two.shot, world);   // B-27: each figure's drawn surface, not its box's corners
  for (const rig of world.rigs) assert.ok(boxes.some(point => point.distanceTo(figurePoint(rig, 'chest')) < .3), 'both figures framed');
  const seen = pictureBox(boxes, two.camera);
  assert.ok(seen.halfX <= 1 && seen.halfY <= 1 && Math.max(seen.halfX, seen.halfY) > .75, 'both figures inside and filling');
  const over = shotCamera(world, 'over the shoulder, three-quarter right, on kali and nefertiti').entry;
  const kali = figurePoint(world.rigs[0], 'head'), nefertiti = figurePoint(world.rigs[1], 'head'), camera = V(...over.position);
  assert.ok(camera.distanceTo(nefertiti) > kali.distanceTo(nefertiti), 'the camera stands behind the first subject');
  assert.ok(V(...over.target).distanceTo(nefertiti) < .5, 'aimed at the second subject');
});

await test('The shot is solved after the constraints, so it frames where the solved figure stands', async () => {
  const scene = sceneOf(['Kali', 'Nefertiti'], {camera: {shot: 'medium, on kali'}, constraints: [{distance: ['kali', 'nefertiti'], metres: 3}]});
  const world = await worldOf(scene);
  solveScene(scene, world.built);
  applyShot(scene, world.built);
  const chest = figurePoint(world.rigs[0], 'chest');
  assert.ok(Math.abs(scene.camera.target[0] - chest.x) < .3, `target x ${scene.camera.target[0]} by the chest at ${chest.x.toFixed(2)}`);
  assert.equal(scene.camera.shot.size, 'medium', 'the shot stays the source');
  assert.deepEqual(readScene(load(dump(scene)), () => true).camera.shot, scene.camera.shot);
});
