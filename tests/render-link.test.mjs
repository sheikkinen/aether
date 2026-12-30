// The render page's link and text (B-24): a scene read back from #yaml= and #z= links, the beats flag, the error and
// hint lines an agent reads, and the models a scene names (so the page fetches only those).
import assert from 'node:assert/strict';
import {errorLines, hashForScene, sceneFromHash} from '../dist/render-link.js';
import {namedModels} from '../dist/page-files.js';

async function test(name, body) {
  await body();
  console.log(name, 'PASS');
}

const SCENE = 'figures:\n  - {name: Conan, character: conan}\n  - {name: Kali}\ncamera: {shot: "medium two-shot, on conan and kali"}\n';

await test('A #yaml= link and a #z= link give back the scene as written, with or without beats', async () => {
  for (const compress of [false, true]) for (const beats of [false, true]) {
    const hash = await hashForScene(SCENE, {compress, beats});
    assert.ok(hash.startsWith(beats ? '#beats&' : compress ? '#z=' : '#yaml='), hash.slice(0, 12));
    assert.deepEqual(await sceneFromHash(hash), {yaml: SCENE, beats});
  }
  assert.ok((await hashForScene(SCENE.repeat(8), {compress: true})).length < (await hashForScene(SCENE.repeat(8))).length / 2, 'z is shorter');
});

await test('A hand-written link reads too: the beats flag after the scene, spaces left unencoded, a bare %', async () => {
  assert.equal((await sceneFromHash('#yaml=' + encodeURIComponent(SCENE) + '&beats')).beats, true);
  assert.equal((await sceneFromHash('#yaml=figures:%0A  - {name: a}')).yaml, 'figures:\n  - {name: a}');
  assert.equal((await sceneFromHash('#yaml=note: 100% sure')).yaml, 'note: 100% sure');
});

await test('A link with no scene, or a #z= that is not raw deflate, says how to write it', async () => {
  await assert.rejects(sceneFromHash(''), /render.html#yaml=/);
  await assert.rejects(sceneFromHash('#scene=abc'), /render.html#yaml=/);
  await assert.rejects(sceneFromHash('#z=bm90IGRlZmxhdGU'), /base64url of the YAML compressed with raw deflate/);
});

await test('An error shows as an Error: line and, when one fits, a Hint: line', () => {
  assert.deepEqual(errorLines(Error('camera.shot: a wide needs one subject')).length, 2);
  assert.match(errorLines(Error('camera.shot: a wide needs one subject'))[1], /^Hint: end the words with "on <name>"/);
  assert.deepEqual(errorLines(Error('something new')), ['Error: something new']);
});

await test('The page fetches only what the scene names: its characters, a textured skin, its animals and props', () => {
  const named = namedModels({figures: [{name: 'a', character: 'conan', look: 'textured'}, {name: 'b'}],
    animals: [{name: 'h', model: 'horse'}], props: [{name: 'c', model: 'cross'}], beats: [{name: 'x', animals: [{model: 'dog'}]}]});
  assert.deepEqual([...named.characters], ['conan', 'mannequin']);
  assert.deepEqual([...named.textured], ['conan']);
  assert.deepEqual([...named.animals], ['horse', 'dog']);
  assert.deepEqual([...named.props], ['cross']);
  assert.deepEqual([...namedModels(null).characters], []);
});

await test('#closeup=<name>& names the one close-up the page draws, plain or compressed, beside beats (B-27)', async () => {
  for (const compress of [false, true]) {
    const hash = await hashForScene(SCENE, {compress, closeup: 'praying hands'});
    assert.ok(hash.startsWith('#closeup=praying%20hands&'), hash.slice(0, 40));
    assert.deepEqual(await sceneFromHash(hash), {yaml: SCENE, beats: false, closeup: 'praying hands'});
  }
  assert.deepEqual(await sceneFromHash('#beats&closeup=hands&yaml=' + encodeURIComponent(SCENE)), {yaml: SCENE, beats: true, closeup: 'hands'});
});

await test('The balls flag before the scene is read, and a link without it has none', async () => {
  const hash = await hashForScene(SCENE, {compress: false, beats: false});
  assert.equal((await sceneFromHash('#balls&' + hash.replace(/^#/, ''))).balls, true);
  assert.equal((await sceneFromHash(hash)).balls, undefined);
  assert.equal((await sceneFromHash('#balls&beats&' + hash.replace(/^#/, ''))).beats, true);
});
