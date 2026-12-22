// Several baked skins per character (docs/skins-plan.md): the skins list, loading them beside the body, a rig in each
// skin, and a figure's skin in the scene file.
import assert from 'node:assert/strict';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {CHARACTERS, createCharacterRig, hasModel, hasSkin, loadModels, skinFor, skinsOf} from '../dist/characters.js';
import {buildScene} from '../dist/build-scene.js';
import {newScene, readScene} from '../dist/scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {bytes, modelJson} from './model-fixture.mjs';

await loadPosesFromDisk();
const anySize = () => true;

// The list: Conan names a drawn and a realistic skin, the drawn first; a single `skin` file reads as one skin.
assert.deepEqual(skinsOf(CHARACTERS.conan).map(skin => skin.id), ['drawn', 'realistic']);
assert.deepEqual(skinsOf(CHARACTERS.human), [{id: 'baked', name: 'Baked', file: 'models/human-skin.png'}]);
assert.deepEqual(skinsOf(CHARACTERS.angel), []);
for (const character of Object.values(CHARACTERS)) {
  const ids = skinsOf(character).map(skin => skin.id);
  assert.equal(new Set(ids).size, ids.length, character.id + ' skin ids are unique');
  for (const skin of skinsOf(character)) assert.ok(skin.name && /^models\/.+\.png$/.test(skin.file), `${character.id} ${skin.id} names a picture under models/`);
}
assert.equal(skinFor('conan'), 'drawn', 'no choice: the first');
assert.equal(skinFor('conan', 'realistic'), 'realistic');
assert.equal(skinFor('conan', 'baked'), 'drawn', 'a skin of another character: the default');
assert.equal(skinFor('angel', 'drawn'), null, 'a character with no skins wears none');
console.log('Skins list: the first is the default, one skin file is one skin PASS');

// Loading: the body and the drawn skin are there, the realistic file is not yet; a later load (files picked from
// disk) reads the skin still missing without reading the body again.
const picture = colour => ({width: 1, height: 1, data: new Uint8ClampedArray([...colour, 255])});
const files = {'models/conan.json': modelJson(), 'models/conan.bin': bytes.buffer.slice(0), 'models/conan-skin.png': picture([200, 40, 40])};
const asked = [];
const read = async (file, kind) => { asked.push(file); return files[file] ?? null; };
await loadModels(read);
assert.ok(hasModel('conan') && hasSkin('conan', 'drawn') && !hasSkin('conan', 'realistic'));
files['models/conan-skin-realistic.png'] = picture([40, 40, 200]);
asked.length = 0;
await loadModels(read);
assert.ok(hasSkin('conan', 'realistic'), 'the realistic skin arrives on the next load');
assert.ok(!asked.includes('models/conan.json') && !asked.includes('models/conan-skin.png'), 'nothing already loaded is read again');
console.log('Skins load beside the body; a missing one is read on the next load PASS');

// A rig in each skin wears its own picture; the default is the drawn one.
const colourOf = rig => [...rig.bakedMaterial.map.image.data.slice(0, 3)];
const drawn = createCharacterRig('conan'), realistic = createCharacterRig('conan', 'realistic');
assert.equal(drawn.skin, 'drawn');
assert.equal(realistic.skin, 'realistic');
assert.deepEqual(colourOf(drawn), [200, 40, 40]);
assert.deepEqual(colourOf(realistic), [40, 40, 200]);
console.log('A rig wears the chosen skin PASS');

// The scene file: a figure's skin is kept, absent stays absent, an unknown or skinless one is refused, and Export
// then Import keeps it; the headless builder dresses the figure in it.
const scene = newScene('standing', 'conan');
assert.equal(readScene(load(dump(scene)), anySize).figures[0].skin, undefined, 'a scene without a skin reads as before');
assert.ok(!('skin' in readScene(load(dump(scene)), anySize).figures[0]));
scene.figures[0].skin = 'realistic';
scene.figures[0].look = 'textured';
const again = readScene(load(dump(scene)), anySize);
assert.equal(again.figures[0].skin, 'realistic');
assert.deepEqual(readScene(load(dump(again)), anySize), again, 'Export then Import gives the same scene');
assert.throws(() => readScene({...scene, figures: [{...scene.figures[0], skin: 'chrome'}]}, anySize), /Figure 1: skin must be one of drawn, realistic/);
assert.throws(() => readScene({...scene, figures: [{...scene.figures[0], character: 'angel', skin: 'drawn'}]}, anySize), /Figure 1: Angel has no skins to choose/);
const built = await buildScene(again);
assert.equal(built.rigs[0].skin, 'realistic');
assert.deepEqual(colourOf(built.rigs[0]), [40, 40, 200]);
console.log("A figure's skin survives Export and Import and reaches the render PASS");

// A chosen skin whose file is missing builds the body without a baked skin, as a missing skin file did before.
const nefertiti = {'models/human.json': modelJson(), 'models/human.bin': bytes.buffer.slice(0)};
await loadModels(async file => nefertiti[file] ?? null);
const bare = createCharacterRig('human');
assert.equal(bare.skin, 'baked');
assert.equal(bare.bakedMaterial, undefined);
console.log('A missing skin file leaves the body without a baked skin PASS');
