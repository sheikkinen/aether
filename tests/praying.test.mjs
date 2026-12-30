// Praying hands (B-27, game-engine docs/2026-12-23-plan-aether-praying-hands-fixes.md): a figure's own two hands in
// `contact` take the flat grip, are pressed palm to palm with the fingers up, and the report gives the palms, fingers,
// fingertips, thumbs and wrists by their numbers. The figures are the Angel's mannequin, which needs no model file; the
// measured hand points (hand-points.js) are checked on the hand bones of the released bodies (tests/hand-bones.json),
// one small triangle in the middle of each bone, and on the hand prop.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import {sceneOf} from './hand-fixtures.mjs';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {solveScene} from '../dist/constraints/solve.js';
import {GRIPS, GRIP_WORDS, gripOf} from '../dist/grips.js';
import {fingerChains} from '../dist/fingers.js';
import {handRoots} from '../dist/skinned.js';
import {figurePoint, palmAxes} from '../dist/constraints/points.js';
import {handPoints} from '../dist/hand-points.js';
import {setHandModel} from '../dist/hand-prop.js';
import {smallHand} from './hand-model-fixture.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const BODIES = JSON.parse(readFileSync(new URL('./hand-bones.json', import.meta.url), 'utf8'));
const PRAY = {contact: ['a.leftHand', 'a.rightHand'], at: 'a.chest', offset: [0, 0, 0.18]};   // a mannequin's wrist turns less: at the chest
const DEG = Math.PI / 180;

/** Solve a scene on freshly built rigs: the report lines and the scene. */
async function solved(constraints, hands) {
  const scene = sceneOf(['A'], constraints);
  if (hands) scene.figures[0].hands = hands;
  const built = await buildScene(scene), found = solveScene(scene, built);
  return {...found, scene};
}

await test('flat is a grip: fingers straight and together, the thumb alongside', () => {
  assert.ok(GRIP_WORDS.includes('flat'));
  assert.deepEqual(GRIPS.flat, {spread: 0, fingers: [0, 0, 0], thumb: [0, 0, 0]});
});

await test('A figure\'s own two hands in contact take the flat grip; a grip the figure names wins', async () => {
  const {scene} = await solved([{pose: 'a', base: 'kneeling'}, PRAY]);
  assert.equal(gripOf(scene.figures[0].hands, 'L'), 'flat');
  assert.equal(gripOf(scene.figures[0].hands, 'R'), 'flat');
  const named = await solved([{pose: 'a', base: 'kneeling'}, PRAY], {left: 'fist'});
  assert.equal(gripOf(named.scene.figures[0].hands, 'L'), 'fist');
  assert.equal(gripOf(named.scene.figures[0].hands, 'R'), 'flat');
});

await test('Praying is reported by its numbers: palm gap, palms, fingers from up and apart, fingertips; met within them', async () => {
  const {report, missed} = await solved([{pose: 'a', base: 'kneeling'}, {on_ground: 'a'}, PRAY]);
  assert.equal(missed, 0, report.join('\n'));
  const line = report.findLast(line => /^\d+\. /.test(line)), [, cm, palms, fingers, apart, tips] = line.match(/met \(([\d.]+) cm, palms (\d+)°, fingers (\d+)° from up, (\d+)° apart, tips ([\d.]+) cm\)/) ?? [];
  assert.ok(cm !== undefined, line);   // the mannequin has no thumb to measure
  assert.ok(+cm <= 1 && +palms <= 15 && +fingers <= 25 && +apart <= 15 && +tips <= 1.5, line);
});

await test('fingers: forward turns the pressed hands forward; a direction the wrists cannot take is missed by its angle', async () => {
  const forward = await solved([{pose: 'a', base: 'kneeling'}, {...PRAY, fingers: 'forward'}]);
  const [, angle] = forward.report.findLast(line => /^\d+\. /.test(line)).match(/fingers (\d+)° from forward/) ?? [];
  assert.ok(angle !== undefined && +angle <= 25, forward.report.join('\n'));
  const down = await solved([{pose: 'a', base: 'kneeling'}, {...PRAY, offset: [0, 0.25, 0.1], fingers: 'down'}]);
  assert.match(down.report.findLast(line => /^\d+\. /.test(line)), /MISSED by fingers \d+° from down|MISSED by .*fingers/, down.report.join('\n'));
});

await test('Hands hanging apart are missed by their numbers, never only "met"', async () => {
  const {report} = await solved([{pose: 'a', base: 'standing'}, {contact: ['a.leftHand', 'a.rightHand'], at: [3, 3, 3]}]);
  assert.match(report.findLast(line => /^\d+\. /.test(line)), /MISSED by/);
  assert.match(report.findLast(line => /^\d+\. /.test(line)), /palms \d+°/);
});

await test('fingers is a word on contact and hold_hands: up, forward or down, and needs a hand', () => {
  assert.ok(sceneOf(['A', 'B'], [{hold_hands: ['a.rightHand', 'b.leftHand'], fingers: 'forward'}]));
  assert.throws(() => sceneOf(['A'], [{...PRAY, fingers: 'left'}]), /fingers is one of up, forward, down/);
  assert.throws(() => sceneOf(['A'], [{contact: ['a.leftFoot', 'a.rightFoot'], fingers: 'up'}]), /fingers needs a hand/);
});

/** A rig of one body's hand bones with a small skinned triangle in the middle of each bone (toward its children's
 * heads; a fingertip's runs on), as handPoints reads a skin; and its chains. */
function boneRig(bones) {
  const at = i => new T.Vector3(...bones[i].head), kids = bones.map((_, i) => bones.flatMap((b, j) => b.parent === i ? [j] : []));
  const middleOf = i => kids[i].length ? kids[i].reduce((sum, j) => sum.add(at(j)), new T.Vector3()).divideScalar(kids[i].length).add(at(i)).multiplyScalar(0.5)
    : at(i).multiplyScalar(1.5).sub(at(bones[i].parent).multiplyScalar(0.5));
  const position = [], skinIndex = [], skinWeight = [];
  bones.forEach((_, i) => [[0, 0, 0], [0.002, 0, 0], [0, 0.002, 0]].forEach(([x, y, z]) => {
    const p = middleOf(i);
    position.push(p.x + x, p.y + y, p.z + z); skinIndex.push(i, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
  }));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(skinIndex), 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(new Float32Array(skinWeight), 4));
  const nodes = bones.map(b => Object.assign(new T.Bone(), {name: b.name})), actor = new T.Group(), mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial());
  bones.forEach((b, i) => {
    const parent = b.parent >= 0 ? bones[b.parent].head : [0, 0, 0];
    nodes[i].position.set(...b.head.map((value, k) => value - parent[k]));
    if (b.parent >= 0) nodes[b.parent].add(nodes[i]); else actor.add(nodes[i]);
  });
  actor.add(mesh);
  actor.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(nodes));
  const chains = fingerChains(T, bones, handRoots(bones)).filter(chain => !/2/.test(bones[chain.hand].name));
  return {rig: {actor, handChains: Object.fromEntries(chains.map(chain => [chain.side, {chain, mesh}]))}, chains, at};
}

for (const [body, bones] of Object.entries(BODIES)) {
  await test(`${body}: the hand point is the palm, not the wrist; fingertips, heel and thumb are where they are named`, () => {
    const {rig, chains, at} = boneRig(bones);
    assert.equal(chains.length, 2);
    for (const chain of chains) {
      const hand = handPoints(rig, chain.side), wrist = at(chain.hand), middle = chain.chains[chain.fingers[2]], knuckle = at(middle[0]), length = wrist.distanceTo(knuckle);
      const along = point => point.clone().sub(wrist).dot(knuckle.clone().sub(wrist).normalize()) / length;   // 0 at the wrist, 1 at the knuckle
      assert.ok(along(hand.palm) > 0.35 && along(hand.palm) < 0.9, `${chain.side} palm ${along(hand.palm).toFixed(2)} of the way to the knuckles`);
      assert.ok(along(hand.heel) < along(hand.palm), 'the heel nearer the wrist than the palm');
      assert.ok(hand.fingertips.distanceTo(wrist) > at(middle[2]).distanceTo(wrist), 'the fingertip past the last finger bone');
      assert.ok(hand.thumb.distanceTo(at(chain.chains[chain.thumb][2])) < 0.03, 'the thumb tip at the thumb\'s end');
      assert.ok(hand.fingers.angleTo(hand.fingertips.clone().sub(hand.heel)) < 1e-3 && Math.abs(hand.normal.dot(hand.fingers)) < 1e-6, 'fingers heel to tip, the palm square to them');
      assert.ok(hand.normal.angleTo(chain.palm) < 30 * DEG, `${chain.side} the palm's normal is the chains' (${(hand.normal.angleTo(chain.palm) / DEG).toFixed(0)}°)`);
    }
  });
}

await test('A hand prop is measured as a hand: its palm, and palmAxes from its bones; a hand without finger bones keeps the defaults', async () => {
  setHandModel(smallHand().model);
  const scene = sceneOf(['A']);
  scene.figures[0].props = [{prop: 'hand', joint: 'wristL'}];
  const [rig] = (await buildScene(scene)).rigs, hand = handPoints(rig, 'L');
  assert.ok(hand && figurePoint(rig, 'leftHand').equals(hand.palm), 'leftHand is the prop\'s palm');
  assert.ok(figurePoint(rig, 'leftFingertips').equals(hand.fingertips));
  assert.ok(palmAxes(rig, 'L').fingers.angleTo(new T.Vector3(0, -1, 0)) > 1e-3, 'measured, not the hanging default');
  assert.equal(handPoints(rig, 'R'), null);
  assert.deepEqual(palmAxes(rig, 'R').fingers.toArray(), [0, -1, 0]);
  setHandModel(null);
});

await test('Praying hands with fingers (the hand prop on both wrists) are measured to the thumbs too', async () => {
  setHandModel(smallHand().model);
  const scene = sceneOf(['A'], [{pose: 'a', base: 'kneeling'}, {on_ground: 'a'}, PRAY]);
  scene.figures[0].props = ['wristL', 'wristR'].map(joint => ({prop: 'hand', joint}));
  const {report} = solveScene(scene, await buildScene(scene)), line = report.findLast(line => /^\d+\. /.test(line));
  assert.match(line, /tips [\d.]+ cm/, line);
  assert.match(line, /thumbs in|a thumb [\d.]+ cm out from the chest/, line);
  setHandModel(null);
});
