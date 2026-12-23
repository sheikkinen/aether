// Grips (B-25): a figure's `hands:` poses the finger bones of the rigged bodies, found by their shape (game-engine plan
// addendum 0f95c364e). tests/hand-bones.json holds the hand bones of Conan, Nefertiti and Nefertiti full figure (names,
// parents and heads only, from the released CC0 bodies), so this runs without the bodies.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import {fingerChains, fingerTurns} from '../dist/fingers.js';
import {handRoots} from '../dist/skinned.js';
import {GRIP_WORDS, gripLines, readHands} from '../dist/grips.js';
import {newScene, poseFigure, readScene} from '../dist/scene.js';
import {buildScene} from '../dist/build-scene.js';
import {stageScene} from '../dist/stage.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const BODIES = JSON.parse(readFileSync(new URL('./hand-bones.json', import.meta.url), 'utf8'));
const THUMBS = {conan: /^thumb_01_[lr]$/, human: /^finger1-1\.[LR]$/, 'human-full': /^finger1-1\.[LR]$/};

/** Each bone's head in the model's frame once every bone takes its turn (the hand bones stand at rest). */
function posed(bones, turns) {
  const world = [], at = [];
  bones.forEach((bone, i) => {
    const parent = bone.parent, offset = new T.Vector3(...bone.head).sub(parent >= 0 ? new T.Vector3(...bones[parent].head) : new T.Vector3());
    world[i] = (parent >= 0 ? world[parent].clone() : new T.Quaternion()).multiply(turns[i]);
    at[i] = parent >= 0 ? offset.applyQuaternion(world[parent]).add(at[parent]) : offset;
  });
  return {world, at};
}

/** How far a finger's last bone reaches from its hand bone, in the posed hand: the end of the chain's third bone. */
function reachOf(bones, chain, hand, {world, at}) {
  const last = chain[2], length = new T.Vector3(...bones[last].head).distanceTo(new T.Vector3(...bones[chain[1]].head));
  const tip = new T.Vector3(...bones[last].head).sub(new T.Vector3(...bones[chain[1]].head)).normalize().multiplyScalar(length);
  return tip.applyQuaternion(world[last]).add(at[last]).distanceTo(at[hand]);
}

for (const [body, bones] of Object.entries(BODIES)) {
  await test(`${body}: five finger chains in each hand, the thumb found, and fist curls all five`, () => {
    const chains = fingerChains(T, bones, handRoots(bones));
    assert.deepEqual(chains.map(chain => chain.side).sort(), ['L', 'R']);
    for (const chain of chains) {
      assert.equal(Object.keys(chain.chains).length, 5);
      assert.match(bones[chain.thumb].name, THUMBS[body]);
      const relaxed = posed(bones, fingerTurns(T, bones, null, chains)), fist = posed(bones, fingerTurns(T, bones, 'fist', chains));
      for (const finger of Object.values(chain.chains)) {
        const before = reachOf(bones, finger, chain.hand, relaxed), after = reachOf(bones, finger, chain.hand, fist);
        assert.ok(after < before - 0.01, `${bones[finger[0]].name} curls in: ${before.toFixed(3)} to ${after.toFixed(3)} m from the wrist`);
      }
    }
  });
}

const INDEX = {conan: /^index_01_[lr]$/, human: /^finger2-1\.[LR]$/, 'human-full': /^finger2-1\.[LR]$/};
const LITTLE = {conan: /^pinky_01_[lr]$/, human: /^finger5-1\.[LR]$/, 'human-full': /^finger5-1\.[LR]$/};
await test('The fingers run little first, index last on every body: the index is the one beside the thumb (names checked here only)', () => {
  for (const [body, bones] of Object.entries(BODIES)) {
    for (const chain of fingerChains(T, bones, handRoots(bones))) {
      assert.match(bones[chain.fingers[3]].name, INDEX[body], `${body} ${chain.side}: the index`);
      assert.match(bones[chain.fingers[0]].name, LITTLE[body], `${body} ${chain.side}: the little finger`);
    }
  }
});

await test('Only the three chain bones turn: a metacarpal keeps its turn, and every grip leaves other bones alone', () => {
  const bones = BODIES.human, chains = fingerChains(T, bones, handRoots(bones)), inChain = new Set(chains.flatMap(chain => Object.values(chain.chains).flat()));
  for (const grip of GRIP_WORDS) {
    fingerTurns(T, bones, grip, chains).forEach((turn, i) => {
      if (!inChain.has(i)) assert.ok(turn.equals(new T.Quaternion()), `${grip}: ${bones[i].name} keeps its turn`);
    });
  }
  assert.ok(bones.some(bone => /^metacarpal/.test(bone.name)), 'the women\'s hands have metacarpals');
});

await test('point keeps the index finger out while the others curl; left and right take their own grips', () => {
  const bones = BODIES.conan, chains = fingerChains(T, bones, handRoots(bones)), pose = posed(bones, fingerTurns(T, bones, {right: 'point'}, chains));
  const right = chains.find(chain => chain.side === 'R'), left = chains.find(chain => chain.side === 'L'), rest = posed(bones, fingerTurns(T, bones, null, chains));
  const index = right.chains[right.fingers[3]], middle = right.chains[right.fingers[2]];
  assert.ok(Math.abs(reachOf(bones, index, right.hand, pose) - reachOf(bones, index, right.hand, rest)) < 0.005, 'the index stays out');
  assert.ok(reachOf(bones, middle, right.hand, pose) < reachOf(bones, middle, right.hand, rest) - 0.01, 'the middle finger curls');
  for (const finger of Object.values(left.chains)) assert.ok(Math.abs(reachOf(bones, finger, left.hand, pose) - reachOf(bones, finger, left.hand, rest)) < 1e-6, 'the left hand stays relaxed');
});

await test('hands: is one grip or {left, right}; anything else is refused naming the grips', () => {
  assert.deepEqual(readHands('fist', 'Figure 1'), {hands: 'fist'});
  assert.deepEqual(readHands({left: 'open'}, 'Figure 1'), {hands: {left: 'open'}});
  assert.deepEqual(readHands(undefined, 'Figure 1'), {});
  for (const bad of ['claw', {left: 'fist', middle: 'open'}, {}, ['fist']]) assert.throws(() => readHands(bad, 'Figure 1'), /hands is a grip \(relaxed, open, fist/);
});

await test('A grip on a body without fingers is accepted and reported as not shown, never an error', async () => {
  const scene = newScene('standing');
  scene.figures = [{...poseFigure('standing', 'angel', [0, 0]), name: 'Olgerd', hands: {left: 'fist', right: 'point'}}, {...poseFigure('standing', 'angel', [0.8, 0]), name: 'Plain'}];
  scene.camera = {position: [0, 1.2, 5], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  const state = readScene(scene, () => true), lines = stageScene(state, await buildScene(state)).lines.filter(line => line.startsWith('hands:'));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^hands: Olgerd: fist and point not shown \(the \w+ body has no finger bones in its hands\)$/);
  assert.deepEqual(gripLines([{name: 'A', character: 'conan', hands: 'fist'}], [{fingerHands: ['L', 'R']}]), []);
  assert.match(gripLines([{name: 'A', character: 'x', hands: {right: 'fist'}}], [{fingerHands: ['L']}])[0], /in its right hand/);
});

await test('A hand whose five chains are not found (one finger missing) has no grip: it is reported like a fingerless body', () => {
  const bones = BODIES.conan, cut = new Set(bones.flatMap((bone, i) => /^pinky_0\d_l$/.test(bone.name) ? [i] : []));
  const kept = bones.filter((_, i) => !cut.has(i)), index = new Map(bones.map((bone, i) => [i, kept.indexOf(bone)]));
  const fewer = kept.map(bone => ({...bone, parent: bone.parent < 0 ? -1 : index.get(bone.parent)}));
  assert.deepEqual(fingerChains(T, fewer, handRoots(fewer)).map(chain => chain.side), ['R']);
  assert.match(gripLines([{name: 'A', character: 'conan', hands: 'fist'}], [{fingerHands: ['R']}])[0], /fist not shown .* in its left hand/);
});

await test('A lone hand with every bone renamed (a hand prop, B-26) is found from the root the caller names, no names read', () => {
  const bones = BODIES.human, [root] = handRoots(bones).filter(hand => hand.side === 'R');
  const under = new Set([root.bone]);
  bones.forEach((bone, i) => { if (under.has(bone.parent)) under.add(i); });
  const kept = bones.flatMap((bone, i) => under.has(i) ? [i] : []), index = new Map(kept.map((old, i) => [old, i]));
  const lone = kept.map((old, i) => ({name: `b${i}`, parent: old === root.bone ? -1 : index.get(bones[old].parent), head: bones[old].head}));
  const [hand] = fingerChains(T, lone, [{bone: 0, side: 'R'}]);
  const [body] = fingerChains(T, bones, [root]);
  assert.equal(hand.thumb, index.get(body.thumb));
  assert.deepEqual(hand.fingers, body.fingers.map(i => index.get(i)));
  assert.deepEqual(fingerChains(T, lone, [{bone: 1, side: 'R'}]), []);   // a root without five chains below is no hand
});
