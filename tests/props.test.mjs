// Props (dist/props.js): a figure's prop list is checked, kept through a scene's round trip, hung on its joint so it
// follows the pose, and replaced when the list changes.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {createCharacterRig} from '../dist/characters.js';
import {PROPS, readProps} from '../dist/props.js';
import {newScene, placeFigure, readScene} from '../dist/scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const anySize = () => true;

const scene = newScene('standing');
scene.figures[0].props = [{prop: 'halo'}, {prop: 'sword', joint: 'wristL', turn: [150, 0, 0], scale: 1.2}];
const again = readScene(load(dump(scene)), anySize);
assert.deepEqual(again.figures[0].props, scene.figures[0].props, 'props come back as written');
assert.equal(readScene(load(dump(newScene('standing'))), anySize).figures[0].props, undefined, 'a figure without props stays without');
console.log('Props round-trip through a scene PASS');

for (const [bad, words] of [[[{prop: 'spear'}], 'prop must be one of'], [[{prop: 'sword', joint: 'tail'}], 'unknown joint'],
  [[{prop: 'halo', offset: [0, 3, 0]}], 'offset'], [[{prop: 'halo', turn: [0, 0, 200]}], 'turn'], [[{prop: 'halo', scale: 0}], 'scale'],
  [Array(9).fill({prop: 'halo'}), 'at most'], [{prop: 'halo'}, 'must be a list']]) {
  assert.throws(() => readProps(bad, 'Figure 1'), new RegExp(words));
}
console.log('Bad prop lists are refused with a reason PASS');

const rig = createCharacterRig('angel'), figure = structuredClone(scene.figures[0]);
figure.props = [{prop: 'halo'}];
const haloAt = () => { placeFigure(rig, figure, false); return rig.propNodes[0].node.getWorldPosition(new T.Vector3()); };
const head = () => rig.joints.head.getWorldPosition(new T.Vector3());
const still = haloAt();
assert.ok(Math.abs(still.y - head().y - PROPS.halo.offset[1]) < 1e-6, 'the halo stands its offset above the head joint');
figure.joints = {...figure.joints, neck: [60, 0, 0]};
const bowed = haloAt();
assert.ok(bowed.distanceTo(still) > 0.1, 'the halo follows the head when the neck bends');
assert.ok(Math.abs(bowed.distanceTo(head()) - new T.Vector3(...PROPS.halo.offset).length()) < 1e-6, 'and keeps its place on the head');
console.log('A prop follows its joint PASS');

const before = rig.propNodes[0].node;
placeFigure(rig, figure, false);
assert.equal(rig.propNodes[0].node, before, 'an unchanged list is not rebuilt');
figure.props = [{prop: 'sword'}];
placeFigure(rig, figure, false);
assert.equal(rig.propNodes.length, 1);
assert.equal(rig.propNodes[0].node.name, 'Sword');
assert.equal(before.parent, null, 'the old prop is taken off');
figure.props = [];
placeFigure(rig, figure, false);
assert.equal(rig.actor.getObjectByName('Sword'), undefined, 'an empty list leaves nothing');
console.log('A changed prop list replaces the old props PASS');
