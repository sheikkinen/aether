// Studio output sizes (dist/resolutions.js): one list for the studio's menu, its scene loader and render.mjs. A scene
// written for the command line at a size the menu lacks (B-18's 768x512 test scenes) must fail here, not in the studio.
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {load} from '../dist/vendor/js-yaml.mjs';
import {newScene, readScene} from '../dist/scene.js';
import {PRESETS} from '../dist/rig.js';
import {renderSize, STUDIO_RESOLUTIONS, studioSize, studioSizesText} from '../dist/resolutions.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();

// The rule: the five menu sizes pass, 768x512 (renderable) does not.
for (const {size} of STUDIO_RESOLUTIONS) assert.ok(studioSize(size), `${size} is a studio size`);
assert.equal(studioSize([768, 512]), false, '768x512 is not a studio size');
assert.equal(renderSize([768, 512]), true, 'but the renderer could draw it');
assert.equal(studioSize([1024, 1536]), true);
assert.equal(studioSize([1536, 1024, 1]), true, 'only width and height are compared');
assert.match(studioSizesText(), /^1280x720, 1024x1024, 1536x1024, 1024x1536, 1920x1080$/);

// The studio's loader refuses a scene at 768x512 with the message the operator saw.
const scene = {...newScene('standing'), resolution: [768, 512]};
assert.throws(() => readScene(structuredClone(scene), studioSize), /Unsupported output dimensions/);
assert.deepEqual(readScene({...structuredClone(scene), resolution: [1536, 1024]}, studioSize).resolution, [1536, 1024]);

// The menu has no sizes of its own in the page: app.js builds it from the list.
const page = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
assert.match(page, /<select id="resolution"><\/select>/, 'index.html leaves the size menu empty for app.js to fill');
assert.match(await readFile(new URL('../dist/app.js', import.meta.url), 'utf8'), /STUDIO_RESOLUTIONS\.map/);

// Every new scene and every committed sample scene opens in the studio.
for (const key of Object.keys(PRESETS)) assert.ok(studioSize(newScene(key).resolution), `preset ${key} has a studio size`);
const examples = new URL('../examples/', import.meta.url);
const samples = (await readdir(examples)).filter(name => /\.ya?ml$/.test(name));
assert.ok(samples.length > 0, 'there are sample scenes to check');
for (const name of samples) {
  const raw = load(await readFile(new URL(name, examples), 'utf8'));
  assert.doesNotThrow(() => readScene(raw, studioSize), `examples/${name} opens in the studio`);
}
console.log(`PASS resolutions: ${STUDIO_RESOLUTIONS.length} studio sizes, ${samples.length} sample scene(s) open in the studio`);
