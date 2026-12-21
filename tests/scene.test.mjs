// Scenes of several figures (dist/scene.js): version 1 reads as one figure, version 2 round-trips, figures stand
// where they are placed, framing covers all of them, and the prompts name each figure.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {createCharacterRig} from '../dist/characters.js';
import {posePoints} from '../dist/rig.js';
import {firstStepPrompt, laterStepPrompt, MAX_FIGURES, newScene, placeFigure, poseFigure, readScene, sceneBounds} from '../dist/scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const anySize = () => true;

const old = {version: 1, preset: 'carrying', name: 'Carrying', character: 'conan', description: 'He carries her.', rootY: 0.924,
  joints: {root: [0, 10, 0]}, halo: false, floor: true, skeleton: false, resolution: [1280, 720],
  camera: {position: [3, 2, 4], target: [0, 1, 0], fov: 42, projection: 'perspective', orthoScale: 3.6}};
const read = readScene(old, anySize);
assert.equal(read.version, 2);
assert.equal(read.figures.length, 1);
assert.deepEqual(read.figures[0].position, [0, 0.924, 0]);
assert.equal(read.figures[0].character, 'conan');
assert.equal(read.figures[0].description, 'He carries her.');
assert.deepEqual(read.figures[0].joints.root, [0, 10, 0]);
assert.deepEqual(read.figures[0].joints.kneeL, [0, 0, 0], 'joints a version 1 file leaves out stand at 0');
console.log('A version 1 scene reads as one figure PASS');

const two = newScene('carrying');
two.figures.push(poseFigure('fetus', 'yasmina', [0.8, -0.4]));
two.active = 1;
const again = readScene(load(dump(two)), anySize);
assert.deepEqual(again, two);
assert.throws(() => readScene({...two, active: 2}, anySize), /active/);
assert.throws(() => readScene({...two, figures: Array(MAX_FIGURES + 1).fill(two.figures[0])}, anySize), /1 to 4 figures/);
assert.throws(() => readScene({...two, figures: [{...two.figures[0], position: [6, 1, 0]}]}, anySize), /position/);
console.log('A two-figure scene round-trips and is checked PASS');

const rigs = two.figures.map(figure => { const rig = createCharacterRig(figure.character); placeFigure(rig, figure, false); return rig; });
const alone = new T.Box3().setFromObject(rigs[1].actor);
const moved = createCharacterRig('yasmina');
placeFigure(moved, {...two.figures[1], position: [0, two.figures[1].position[1], 0]}, false);
const home = new T.Box3().setFromObject(moved.actor);
assert.ok(Math.abs(alone.min.x - home.min.x - 0.8) < 1e-6 && Math.abs(alone.min.z - home.min.z + 0.4) < 1e-6, 'a figure stands at its x and z');
const box = sceneBounds(rigs);
for (const rig of rigs) assert.ok(box.containsBox(sceneBounds([rig])), 'framing covers every figure');
const skeletons = rigs.map(rig => posePoints(rig));
assert.equal(skeletons.length, 2);
assert.ok(skeletons[1][1].distanceTo(skeletons[0][1]) > 0.3, 'each figure has its own skeleton, where it stands');
console.log('Figures stand where placed, framed together, one skeleton each PASS');

const words = {character: true, pose: true};
const lone = newScene('carrying');
assert.match(firstStepPrompt(lone, 'at dusk', words), /^A huge, broad-shouldered barbarian.* at dusk He stands with his feet planted apart/);
const both = firstStepPrompt(two, 'at dusk', words);
assert.match(both, /^Conan: A huge.*He stands.*Yasmine: A tall, slender young woman.*She lies on her side.* at dusk$/);
assert.match(laterStepPrompt(two, 'Keep the faces.', {pose: true}), /^Keep the faces\. Conan: He stands.* Yasmine: She lies/);
assert.equal(laterStepPrompt(two, 'Keep the faces.', {pose: false}), 'Keep the faces.');
assert.equal(firstStepPrompt(two, 'at dusk', {character: false, pose: false}), 'at dusk', 'no bare names when nothing is said');
console.log('Prompts name each figure and carry its pose PASS');
