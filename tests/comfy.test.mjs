// ComfyUI client, workflow files and chained drawing against a stand-in ComfyUI: no GPU, no real ComfyUI.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from '../dist/vendor/js-yaml.mjs';
import {ComfyClient, ComfyError, comfyAddress} from '../dist/comfy.js';
import {checkWorkflow, drawSize, drawSteps, fillGraph, readWorkflow} from '../dist/workflows.js';
import {startFakeComfy} from './fake-comfy.mjs';

const folder = new URL('../dist/workflows/', import.meta.url);
const readText = name => readFile(new URL(name, folder), 'utf8');
const read = file => readWorkflow(readText, load, file);

for (const file of load(await readText('index.yaml'))) await read(file);
console.log('Bundled workflows check against their graphs PASS');

const zimage = await read('zimage-depth.yaml'), klein = await read('klein-edit.yaml');
const filled = fillGraph(zimage, {prompt: 'a man', seed: 7, width: 640, height: 368, pictures: {depth: 'd.png'}});
assert.equal(filled.text.inputs.text, 'a man');
assert.equal(filled.sample.inputs.seed, 7);
assert.deepEqual([filled.latent.inputs.width, filled.control_scale.inputs.height], [640, 368]);
assert.equal(filled.control_load.inputs.image, 'd.png');
assert.equal(filled.controlled.inputs.strength, 0.9);
assert.equal(zimage.graph.text.inputs.text, 'PROMPT', 'filling leaves the loaded graph unchanged');
assert.throws(() => fillGraph(zimage, {prompt: 'x', seed: 1, width: 64, height: 64}), /Depth control/);
assert.throws(() => checkWorkflow({...zimage, seed: [['nope', 'seed']]}, zimage.graph, 'bad.yaml'), /node "nope"/);
assert.throws(() => checkWorkflow({...zimage, seed: [['sample', 'nope']]}, zimage.graph, 'bad.yaml'), /no input "nope"/);
assert.deepEqual(drawSize([1280, 720]), [1280, 720]);
assert.deepEqual(drawSize([1280, 720], true), [640, 368]);
const posed = fillGraph(await read('zimage-pose.yaml'), {prompt: 'a man', seed: 3, width: 640, height: 368, pictures: {pose: 'p.png'}});
assert.equal(posed.control_load.inputs.image, 'p.png');
assert.equal(posed.controlled.inputs.strength, 0.8);
console.log('Filling and checking workflows PASS');

const fake = await startFakeComfy({pollsBeforeDone: 2});
const client = new ComfyClient(fake.url, {pollMs: 5});
assert.equal((await client.ping()).system.comfyui_version, 'fake');
const places = [];
const pictureFor = async source => new Blob([source], {type: 'image/png'});
const results = await drawSteps(client, [{workflow: zimage}, {workflow: klein}], {
  prompt: 'Conan carries her', seeds: 2, firstSeed: 100, size: [640, 352], picture: pictureFor,
  onEvent: event => event.kind === 'waiting' && places.push(event.place),
});
assert.equal(results.length, 4);
assert.deepEqual(results.map(result => [result.seed, result.step]), [[100, 0], [100, 1], [101, 0], [101, 1]]);
assert.equal(fake.prompts.length, 4);
assert.equal(fake.prompts[1].graph.load0.inputs.image, 'aether-s100-step0.png', 'klein takes z-image\'s result first');
assert.equal(fake.prompts[1].graph.load1.inputs.image, 'aether-character-reference.png');
assert.equal(fake.prompts[2].graph.sample.inputs.seed, 101);
assert.equal(fake.uploads.filter(upload => upload.name === 'aether-depth-depth.png').length, 1, 'a pass is uploaded once per job');
assert.ok(places.includes(1), 'the waiting place is reported');
console.log('Chained z-image then klein through the stand-in PASS');

await assert.rejects(drawSteps(client, [{workflow: zimage, prompt: 'FAIL'}], {seeds: 1, firstSeed: 1, size: [64, 64], picture: pictureFor}), /stand-in failure/);
await assert.rejects(drawSteps(client, [{workflow: zimage}], {prompt: 'x', seeds: 1, firstSeed: 1, size: [64, 64], picture: pictureFor, isCancelled: () => true}), /Cancelled/);
await fake.close();
await assert.rejects(new ComfyClient(fake.url).ping(), error => error instanceof ComfyError && error.message.includes('not reachable at ' + fake.url));
console.log('Errors, cancelling and an unreachable ComfyUI PASS');

// Where the Draw card finds ComfyUI: the page link, then the saved address, then serve.mjs's /comfy on this machine,
// else the local default port; only /comfy (or an address in the link) connects on load.
assert.deepEqual(comfyAddress('', null, 'localhost'), {url: '/comfy', auto: true, fromLink: false});
assert.deepEqual(comfyAddress('', null, 'sheikkinen.github.io'), {url: 'http://127.0.0.1:8199', auto: false, fromLink: false});
assert.deepEqual(comfyAddress('', 'http://127.0.0.1:8188', 'sheikkinen.github.io'), {url: 'http://127.0.0.1:8188', auto: false, fromLink: false});
assert.deepEqual(comfyAddress('?comfy=http://127.0.0.1:8199', '/comfy', 'sheikkinen.github.io'), {url: 'http://127.0.0.1:8199', auto: false, fromLink: true});
console.log('ComfyUI address: the link, then the saved one, then /comfy on this machine PASS');
