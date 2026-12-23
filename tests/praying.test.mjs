// Praying hands (B-27, game-engine docs/2026-12-23-plan-aether-praying-hands-fixes.md): a figure's own two hands in
// `contact` take the flat grip, are pressed palm to palm with the fingers up, and the report gives the wrists, palms and
// fingers by their numbers. The figures are the Angel's mannequin, which needs no model file; the skin's own hand axes
// are checked on the hand bones of the released bodies (tests/hand-bones.json).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import {sceneOf} from './hand-fixtures.mjs';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {solveScene} from '../dist/constraints/solve.js';
import {GRIPS, GRIP_WORDS, gripOf} from '../dist/grips.js';
import {fingerChains} from '../dist/fingers.js';
import {handAxesOf, handRoots} from '../dist/skinned.js';
import {palmAxes} from '../dist/constraints/points.js';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const BODIES = JSON.parse(readFileSync(new URL('./hand-bones.json', import.meta.url), 'utf8'));
const PRAY = {contact: ['a.leftHand', 'a.rightHand'], at: 'a.chest', offset: [0, 0, 0.18]};   // a mannequin's wrist turns less: at the chest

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

await test('Praying is reported by its numbers: wrists, palms and fingers from up, and met within them', async () => {
  const {report, missed} = await solved([{pose: 'a', base: 'kneeling'}, {on_ground: 'a'}, PRAY]);
  assert.equal(missed, 0, report.join('\n'));
  const line = report.at(-1), [, cm, palms, fingers] = line.match(/met \(([\d.]+) cm, palms (\d+)°, fingers (\d+)° from up\)/) ?? [];
  assert.ok(cm !== undefined, line);
  assert.ok(+cm <= 2 && +palms <= 15 && +fingers <= 25, line);
});

await test('fingers: forward turns the pressed hands forward; a direction the wrists cannot take is missed by its angle', async () => {
  const forward = await solved([{pose: 'a', base: 'kneeling'}, {...PRAY, fingers: 'forward'}]);
  const [, angle] = forward.report.at(-1).match(/fingers (\d+)° from forward/) ?? [];
  assert.ok(angle !== undefined && +angle <= 25, forward.report.join('\n'));
  const down = await solved([{pose: 'a', base: 'kneeling'}, {...PRAY, offset: [0, 0.25, 0.1], fingers: 'down'}]);
  assert.match(down.report.at(-1), /MISSED by fingers \d+° from down|MISSED by .*fingers/, down.report.join('\n'));
});

await test('Hands hanging apart are missed by their numbers, never only "met"', async () => {
  const {report} = await solved([{pose: 'a', base: 'standing'}, {contact: ['a.leftHand', 'a.rightHand'], at: [3, 3, 3]}]);
  assert.match(report.at(-1), /MISSED by/);
  assert.match(report.at(-1), /palms \d+°/);
});

await test('fingers is a word on contact and hold_hands: up, forward or down, and needs a hand', () => {
  assert.ok(sceneOf(['A', 'B'], [{hold_hands: ['a.rightHand', 'b.leftHand'], fingers: 'forward'}]));
  assert.throws(() => sceneOf(['A'], [{...PRAY, fingers: 'left'}]), /fingers is one of up, forward, down/);
  assert.throws(() => sceneOf(['A'], [{contact: ['a.leftFoot', 'a.rightFoot'], fingers: 'up'}]), /fingers needs a hand/);
});

for (const [body, bones] of Object.entries(BODIES)) {
  await test(`${body}: the skin's own hand axes run from the hand toward the fingertips, the palm across them`, () => {
    const chains = fingerChains(T, bones, handRoots(bones)), turns = bones.map(() => new T.Quaternion());
    const rest = {wristL: {q: new T.Quaternion()}, wristR: {q: new T.Quaternion()}};
    const axes = handAxesOf(T, bones, chains, turns, rest), at = i => new T.Vector3(...bones[i].head);
    for (const chain of chains) {
      const {fingers, palm} = axes[chain.side], middle = chain.chains[chain.fingers[2]];
      const toMiddle = at(middle[2]).sub(at(chain.hand)).normalize();
      assert.ok(fingers.angleTo(toMiddle) < 20 * Math.PI / 180, `${chain.side} fingers toward the middle fingertip`);
      assert.ok(Math.abs(fingers.dot(palm)) < 1e-6 && Math.abs(palm.length() - 1) < 1e-6, 'the palm is a unit normal across the fingers');
      assert.ok(palm.dot(at(chain.chains[chain.thumb][2]).sub(at(chain.hand))) > 0, 'the palm on the thumb\'s side');
    }
  });
}

await test('palmAxes uses a skin\'s own axes, except where a hand prop covers that hand', () => {
  const own = {fingers: new T.Vector3(0.2, -0.98, 0).normalize(), palm: new T.Vector3(0, 0, 1)};
  const rig = {handAxes: {L: own}, keypoint: () => null, actor: new T.Group()};
  assert.ok(palmAxes(rig, 'L').fingers.equals(own.fingers));
  rig.propNodes = [{hand: {}, joint: 'wristL'}];
  assert.deepEqual(palmAxes(rig, 'L').fingers.toArray(), [0, -1, 0]);
});
