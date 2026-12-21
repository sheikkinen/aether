// Props (dist/props.js): a figure's prop list is checked, kept through a scene's round trip, hung on its joint so it
// follows the pose, and replaced when the list changes.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {createCharacterRig} from '../dist/characters.js';
import {PROPS, readProps, wearsWings} from '../dist/props.js';
import {WING_ROOT} from '../dist/wings.js';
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

// Wings: a pair on the wing joints, posed by them; on a body with its own bones the roots are found from the shoulders.
const winged = createCharacterRig('angel'), wingFigure = structuredClone(scene.figures[0]);
wingFigure.props = [{prop: 'wings'}];
placeFigure(winged, wingFigure, false);
assert.equal(winged.propNodes.length, 2, 'the wings prop is a pair');
const wingRootAt = i => winged.propNodes[i].node.getWorldPosition(new T.Vector3());
assert.ok(wingRootAt(0).distanceTo(winged.joints.wingL.getWorldPosition(new T.Vector3())) < 1e-6, 'on the Angel the left wing stands on its wing joint');
assert.ok(wingRootAt(1).distanceTo(winged.joints.wingR.getWorldPosition(new T.Vector3())) < 1e-6, 'and the right on its own');
const tip = () => winged.propNodes[0].node.localToWorld(new T.Vector3(1, 0, 0));
const spread = tip();
wingFigure.joints = {...wingFigure.joints, wingL: [0, 0, 40]};
placeFigure(winged, wingFigure, false);
assert.ok(tip().distanceTo(spread) > 0.3, 'turning the wing joint poses the wing');
assert.ok(wearsWings(wingFigure) && wearsWings({character: 'angel'}) && !wearsWings({character: 'conan'}), 'wearsWings: the Angel or the prop');
assert.throws(() => readProps([{prop: 'wings', turn: [0, 0, 10]}], 'Figure 1'), /no joint or turn/);
console.log('Wings are a pair posed by the wing joints PASS');

const boned = createCharacterRig('angel');   // a stand-in body with its own bones: keypoints on the joints, no skin to search
boned.keypoint = id => boned.joints[id].getWorldPosition(new T.Vector3());
placeFigure(boned, {...wingFigure, joints: scene.figures[0].joints}, false);
const shoulderInChest = boned.joints.shoulderL.position;
assert.ok(Math.abs(boned.wingRoot[0] - 0.12 * shoulderInChest.x) < 1e-6 && Math.abs(boned.wingRoot[1] - (shoulderInChest.y - 0.1)) < 1e-6,
  'the root is found below and inside the shoulders');
assert.equal(boned.wingRoot[2], WING_ROOT[2], 'with no skin to search, the Angel\'s depth');
console.log('Wing roots are found from the body\'s shoulders PASS');
