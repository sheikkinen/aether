// Props (dist/props.js): a figure's prop list is checked, kept through a scene's round trip, hung on its joint so it
// follows the pose, and replaced when the list changes.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {createCharacterRig} from '../dist/characters.js';
import {PROPS, readProps, wearsArms, wearsWings} from '../dist/props.js';
import {WING_ROOT} from '../dist/wings.js';
import {withSecondArms} from '../dist/second-arms.js';
import {isSecondArm} from '../dist/rig.js';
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

// The knife (a hillman's knife): one blade and a grip, no guard or pommel, longer than the sword's blade.
figure.props = [{prop: 'knife'}];
placeFigure(rig, figure, false);
const knife = rig.actor.getObjectByName('Knife');
assert.ok(knife, 'the knife is built');
assert.equal(knife.children.length, 2, 'a grip and a blade only: no guard, no pommel');
const reach = new T.Box3().setFromObject(knife).getSize(new T.Vector3()).length();
assert.ok(reach > 0.8 && reach < 1.0, `about three feet in all (${reach.toFixed(2)} m)`);
figure.props = [];
placeFigure(rig, figure, false);
console.log('The knife is a grip and one blade PASS');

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

// A second pair of arms: the arms prop shows a skinned body's copied arms; the joints are on every rig.
assert.ok(['shoulder2L', 'elbow2L', 'wrist2R'].every(id => rig.joints[id]), 'every rig has the second arm joints');
assert.ok(isSecondArm('elbow2R') && !isSecondArm('elbowR'), 'isSecondArm names only the second pair');
assert.ok(wearsArms({props: [{prop: 'arms'}]}) && !wearsArms({props: [{prop: 'wings'}]}), 'wearsArms: the arms prop');
assert.throws(() => readProps([{prop: 'arms', scale: 2}], 'Figure 1'), /arms take no joint, offset, turn or scale/);
const plain = createCharacterRig('angel');
placeFigure(plain, {...scene.figures[0], props: [{prop: 'arms'}]}, false);
assert.equal(plain.propNodes.length, 0, 'the arms prop builds no shapes of its own');
console.log('A second pair of arms is a prop with its own joints PASS');

// The copy itself (second-arms.js), on a made-up two-bone arm per side.
const model = {bones: [{name: 'Chest', parent: -1, head: [0, 1, 0]}, {name: 'UpperArm.L', parent: 0, head: [0.2, 1, 0]}, {name: 'Hand.L', parent: 1, head: [0.5, 1, 0]},
  {name: 'UpperArm.R', parent: 0, head: [-0.2, 1, 0]}], arrays: {position: Float32Array.of(0, 1, 0, 0.3, 1, 0, 0.4, 1, 0, 0.45, 1.1, 0),
  normal: new Float32Array(12), skinIndex: Uint16Array.of(0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 2, 0, 0), skinWeight: Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0),
  index: Uint32Array.of(0, 1, 2, 1, 2, 3)}};
const doubled = withSecondArms(model, side => [0, -0.1, 0]);
assert.deepEqual(doubled.bones.slice(4).map(b => b.name), ['UpperArm2.L', 'Hand2.L', 'UpperArm2.R'], 'each arm bone is copied');
assert.equal(doubled.bones[5].parent, 4, 'a copied hand hangs on the copied upper arm');
assert.equal(doubled.bones[4].parent, 0, 'and the copied upper arm on the chest');
assert.equal(doubled.secondIndex.length, 3, 'only the triangle wholly on the arm is copied');
assert.deepEqual([...doubled.arrays.skinIndex.slice(16, 20)], [4, 0, 0, 0], 'a copied point is weighted to the copied bone');
assert.ok(Math.abs(doubled.arrays.position[13] - 0.9) < 1e-6, 'and moved with it');
console.log('Arms are copied onto their own bones PASS');
