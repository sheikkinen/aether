import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createRig, defaultState} from '../dist/rig.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {makeSkinnedBody, readModel} from '../dist/skinned.js';
import {MOUTH_SHAPES, mouthLines, readMouth} from '../dist/mouth.js';
import {neededFiles} from '../dist/scene-files.js';
import {bones, bytes, n, triangles} from './model-fixture.mjs';
await loadPosesFromDisk();

// The word: one shape letter, else refused with the letters and their sounds.
assert.deepEqual(readMouth(undefined, 'Figure 1'), {});
assert.deepEqual(readMouth('D', 'Figure 1'), {mouth: 'D'});
for (const wrong of ['d', 'Z', 3, {D: 1}]) assert.throws(() => readMouth(wrong, 'Figure 1'), /mouth is one of A, B, C, D, E, F, G, H, X \(A closed/);
assert.equal(Object.keys(MOUTH_SHAPES).length, 9);
console.log('A figure names one mouth shape, and anything else is refused with the letters PASS');

// A body with a mouth file: the skin's point moves by the shape, the lining leaves the skin in its own colour, a part
// rides on the head bone and moves by its own shape; closed (null) puts all back.
const head = bones.findIndex(b => b.name === 'Head');
const mouth = {shapes: {D: {points: [head], moves: [0, -0.02, 0]}, F: {points: [], moves: []}},
  lining: {colour: [0.4, 0.1, 0.1], triangles: [0]},
  parts: {teeth: {colour: [0.9, 0.9, 0.8], points: [0, 1.6, 0.05, 0.01, 1.6, 0.05, 0, 1.61, 0.05], triangles: [0, 1, 2], shapes: {D: [0, -0.01, 0, 0, -0.01, 0, 0, -0.01, 0]}}}};
const model = {...readModel(JSON.stringify({points: n, triangles, bones}), bytes.buffer), mouth};
const rig = createRig(), pose = makeSkinnedBody(T, rig, model, new T.MeshBasicMaterial());
const skin = rig.actor.getObjectByName('Skin'), lining = rig.actor.getObjectByName('Mouth lining'), teeth = rig.actor.getObjectByName('Mouth teeth');
rig.apply(defaultState('standing'));
const at = (mesh, i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld);
pose(null, null);
const [skinClosed, teethClosed] = [at(skin, head), at(teeth, 0)];
pose(null, 'D');
assert.ok(skinClosed.y - at(skin, head).y > 0.01, 'mouth D moves the skin point down');
assert.ok(teethClosed.y - at(teeth, 0).y > 0.005, 'mouth D moves the teeth by their own shape');
pose(null, 'A');
assert.ok(at(skin, head).distanceTo(skinClosed) < 1e-6 && at(teeth, 0).distanceTo(teethClosed) < 1e-6, 'A, the closed mouth, puts everything back');
assert.equal(skin.geometry.index.count, 0, 'the one lining triangle left the skin');
assert.equal(lining.geometry.index.count, 3);
assert.ok(lining.material.userData.ownColour && teeth.material.userData.ownColour, 'the lining and teeth keep their own colour under a look');
assert.equal(lining.geometry.attributes.uv, undefined);
assert.equal(teeth.geometry.attributes.skinIndex.getX(0), head, 'the teeth ride on the head bone');
assert.equal(rig.mouthShown, true);
console.log('Mouth shapes move the skin and the mouth parts, the lining is drawn apart, and closed puts all back PASS');

// A body without a mouth file takes the word and is reported, never refused; the file is asked for with the body's.
const plain = createRig();
makeSkinnedBody(T, plain, readModel(JSON.stringify({points: n, triangles, bones}), bytes.buffer), new T.MeshBasicMaterial());
assert.deepEqual(mouthLines([{name: 'Nefertiti', mouth: 'D'}, {name: 'Conan'}], [rig, plain]), []);
assert.deepEqual(mouthLines([{name: 'Conan', mouth: 'C'}], [plain]), ['mouth: Conan has no mouth shapes, so mouth C is not shown']);
assert.ok(neededFiles({characters: new Set(['human']), textured: new Set(), animals: new Set(), props: new Set(), hands: false}).has('models/human.mouth.json'));
console.log('A body without mouth shapes is reported, and a scene loads the mouth file with its body PASS');
