// Draw a scene through ComfyUI workflows from the command line: the same job as the editor's Draw panel.
import {spawnSync} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {load, dump} from './dist/vendor/js-yaml.mjs';
import {ComfyClient} from './dist/comfy.js';
import {drawSize, drawSteps, readWorkflow} from './dist/workflows.js';
import {CHARACTERS} from './dist/characters.js';
import {activeFigure, firstStepPrompt, laterStepPrompt} from './dist/scene.js';
import {withDefaults} from './dist/scene-defaults.js';

const USAGE = `Usage: node draw.mjs <scene.yaml|preset> <output-directory> --prompt "<text>" [--workflow zimage-depth.yaml]
  [--then klein-edit.yaml] [--then-prompt "<text>"] [--seeds 2] [--first-seed 1] [--quick]
  [--reference <picture>] [--no-character-prompt] [--no-pose-prompt] [--background <picture>] [--overlay <picture>] [--comfy http://127.0.0.1:8199]
Workflows are read from dist/workflows/ unless a path is given. ComfyUI must already be running.
The reference defaults to the one the edited figure's character names; the prompt carries each figure's own words
and pose description (led by the character's name when there are several).`;
const here = path.dirname(fileURLToPath(import.meta.url));
const {values: options, positionals} = parseArgs({allowPositionals: true, options: {
  prompt: {type: 'string'}, workflow: {type: 'string', default: 'zimage-depth.yaml'}, then: {type: 'string'}, 'then-prompt': {type: 'string'},
  seeds: {type: 'string', default: '2'}, 'first-seed': {type: 'string', default: '1'}, quick: {type: 'boolean', default: false},
  reference: {type: 'string'}, background: {type: 'string'}, overlay: {type: 'string'}, comfy: {type: 'string', default: process.env.COMFY_URL || 'http://127.0.0.1:8199'},
  'character-prompt': {type: 'boolean', default: true}, 'pose-prompt': {type: 'boolean', default: true},
  help: {type: 'boolean', default: false},
}, allowNegative: true});
if (options.help || positionals.length !== 2 || !options.prompt) { console.log(USAGE); process.exit(options.help ? 0 : 2); }
const [sceneInput, out] = positionals;

/** Read a workflow by bare name from dist/workflows/, or by path. */
function workflowFile(name) {
  const file = name.includes('/') || name.includes('\\') ? path.resolve(name) : path.join(here, 'dist/workflows', name);
  return readWorkflow(other => readFile(path.join(path.dirname(file), path.basename(other)), 'utf8'), load, path.basename(file));
}

const passes = path.join(out, 'passes');
const rendered = spawnSync(process.execPath, [path.join(here, 'render.mjs'), sceneInput, passes], {encoding: 'utf8'});
if (rendered.status !== 0) { console.error(rendered.stderr || rendered.stdout); process.exit(1); }
const scene = withDefaults(load(await readFile(path.join(passes, 'scene.yaml'), 'utf8')));   // the written scene leaves its defaults out
const size = drawSize(scene.resolution, options.quick);
const character = CHARACTERS[activeFigure(scene).character];   // the reference is the edited figure's
const ownReference = character.reference ? path.join(here, 'dist', character.reference) : undefined;
const files = {depth: path.join(passes, 'aether-depth.png'), pose: path.join(passes, 'aether-pose.png'), rgb: path.join(passes, 'aether-rgb.png'),
  character: options.reference || ownReference, background: options.background, overlay: options.overlay};
const picture = async source => {
  if (!files[source]) throw new Error(`No picture for source "${source}": pass --${source === 'character' ? 'reference' : source}`);
  return new Blob([await readFile(files[source])], {type: 'image/png'});
};
const steps = [{workflow: await workflowFile(options.workflow)}];
const prompt = firstStepPrompt(scene, options.prompt, {character: options['character-prompt'] && steps[0].workflow.character_prompt !== false, pose: options['pose-prompt']});
if (options.then) steps.push({workflow: await workflowFile(options.then), prompt: options['then-prompt'] && laterStepPrompt(scene, options['then-prompt'], {pose: options['pose-prompt']})});
const client = new ComfyClient(options.comfy);
const results = await drawSteps(client, steps, {
  prompt, seeds: options.quick ? 1 : Number(options.seeds), firstSeed: Number(options['first-seed']), size, picture,
  onEvent: event => { if (event.kind !== 'waiting') console.error(`${event.kind} seed ${event.seed} step ${event.step + 1}`); },
});
await mkdir(out, {recursive: true});
for (const result of results) {
  const stem = path.join(out, `s${result.seed}-step${result.step + 1}`);
  await writeFile(stem + '.png', Buffer.from(await result.blob.arrayBuffer()));
  await writeFile(stem + '.api.json', JSON.stringify(result.graph, null, 1));
}
await writeFile(path.join(out, 'job.yaml'), dump({prompt, character: character.id, size, comfy: options.comfy, steps: steps.map(step => ({workflow: step.workflow.name, file: step.workflow.file, prompt: step.prompt}))}));
console.log(JSON.stringify({output: path.resolve(out), pictures: results.map(result => `s${result.seed}-step${result.step + 1}.png`), size}, null, 1));
