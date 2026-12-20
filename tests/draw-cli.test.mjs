// The command-line draw and serve.mjs's forwarding to ComfyUI, both against the stand-in ComfyUI.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ComfyClient} from '../dist/comfy.js';
import {startFakeComfy} from './fake-comfy.mjs';

/** Run a command without blocking this process, so the stand-in ComfyUI in it can answer. */
function runNode(words, cwd) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, words, {cwd});
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', status => resolve({status, stdout, stderr}));
  });
}
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fake = await startFakeComfy();
const out = await mkdtemp(path.join(tmpdir(), 'aether-draw-'));
try {
  const run = await runNode(['draw.mjs', 'carrying', out, '--prompt', 'a man carries a woman', '--then', 'klein-edit.yaml',
    '--reference', path.join(root, 'dist/workflows/klein-edit.api.json'), '--seeds', '1', '--quick', '--comfy', fake.url], root);
  assert.equal(run.status, 0, run.stderr);
  const files = await readdir(out);
  for (const name of ['s1-step1.png', 's1-step1.api.json', 's1-step2.png', 's1-step2.api.json', 'job.yaml', 'passes']) assert.ok(files.includes(name), name);
  assert.equal(fake.prompts[0].graph.latent.inputs.width, 640);
  assert.equal(fake.prompts[1].graph.load0.inputs.image, 'aether-s1-step0.png');
  assert.match(fake.prompts[0].graph.text.inputs.text, /^A huge, broad-shouldered barbarian.* a man carries a woman He stands with his feet planted apart.* her face\.$/, 'Conan\'s own words first, the pose\'s description last');
  console.log('Command-line draw, z-image then klein, PASS');

  const missing = await runNode(['draw.mjs', 'standing', out, '--prompt', 'x', '--workflow', 'klein-edit.yaml', '--comfy', fake.url], root);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /--reference/);
  console.log('A missing reference picture is named PASS');

  for (const [comfy, expectOk] of [[fake.url, true], ['http://127.0.0.1:9', false]]) {
    const port = 18000 + Math.floor(Math.random() * 1000);
    const server = spawn(process.execPath, ['serve.mjs'], {cwd: root, env: {...process.env, PORT: String(port), COMFY_URL: comfy}});
    await new Promise(resolve => server.stdout.once('data', resolve));
    const client = new ComfyClient(`http://127.0.0.1:${port}/comfy`);
    if (expectOk) assert.equal((await client.ping()).system.comfyui_version, 'fake');
    else await assert.rejects(client.ping(), /not reachable at http:\/\/127\.0\.0\.1:9/);
    server.kill();
  }
  console.log('serve.mjs forwards /comfy/ and reports an unreachable ComfyUI PASS');
} finally {
  await fake.close();
  await rm(out, {recursive: true, force: true});
}
