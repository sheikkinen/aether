// The Draw panel: send Aether's passes through ComfyUI workflows, show the results, save them with the graphs sent.
import {load, dump} from './vendor/js-yaml.mjs';
import {ComfyClient, comfyAddress} from './comfy.js';
import {drawSize, drawSteps, readWorkflow} from './workflows.js';
import {zipStore} from './zip.js';
import {readLocalFirst} from './editor/local-files.js';
import {CHARACTERS} from './characters.js';
import {activeFigure, firstStepPrompt, laterStepPrompt} from './scene.js';

const SOURCES = {depth: 'Depth pass', pose: 'Pose pass', rgb: 'RGB pass', previous: 'Step before', character: 'Character reference', background: 'Background picture', overlay: 'Overlay picture', file: 'A file…'};
const $ = id => document.getElementById(id);

/** Wire the panel to the editor; `editor` gives the scene, renders passes and takes overlay or background pictures. */
export function setupDrawPanel(editor) {
  const COMFY_KEY = 'aether.comfy';
  const savedAddress = () => { try { return localStorage.getItem(COMFY_KEY); } catch { return null; } };
  const address = comfyAddress(location.search, savedAddress(), location.hostname);
  let client = new ComfyClient(address.url);
  $('drawComfyUrl').value = address.url;
  const panel = {workflows: [], files: {}, references: {}, folder: null, cancelled: false, running: false, results: []};
  const say = (text, error = false) => { $('drawProgress').textContent = text; $('drawProgress').style.color = error ? '#e99d94' : ''; };

  async function connect() {
    const url = $('drawComfyUrl').value.trim() || '/comfy';
    if (url.replace(/\/$/, '') !== client.base) {
      client = new ComfyClient(url);
      try { localStorage.setItem(COMFY_KEY, url); } catch { /* private mode */ }
    }
    try {
      const stats = await client.ping();
      $('comfyState').textContent = 'ComfyUI ' + (stats.system?.comfyui_version || 'connected');
      $('comfyState').style.color = '#a3cdaf';
      return true;
    } catch (error) {
      $('comfyState').textContent = 'ComfyUI not reachable';
      $('comfyState').style.color = '#e99d94';
      say(error.message, true);
      return false;
    }
  }

  async function loadWorkflows() {
    const readText = async name => { const answer = await fetch('workflows/' + name); if (!answer.ok) throw Error('Missing workflows/' + name); return answer.text(); };
    for (const file of load(await readText('index.yaml'))) panel.workflows.push(await readWorkflow(readText, load, file));
    for (const select of [$('drawFirst'), $('drawThen')]) {
      for (const [index, workflow] of panel.workflows.entries()) select.add(new Option(workflow.name, index));
    }
    $('drawThen').value = '';
    showSlots();
  }

  function steps() {
    const chosen = [$('drawFirst').value, $('drawThen').value].filter(value => value !== '');
    return chosen.map((value, index) => ({workflow: panel.workflows[Number(value)], index}));
  }

  /** One row per picture slot and number of every chosen step, each slot with its source. */
  function showSlots() {
    const box = $('drawSlots');
    box.replaceChildren();
    $('drawThenPromptRow').hidden = $('drawThen').value === '';
    for (const {workflow, index} of steps()) {
      for (const [slot, spec] of Object.entries(workflow.pictures)) {
        const select = document.createElement('select');
        select.id = `source-${index}-${slot}`;
        for (const [key, label] of Object.entries(SOURCES)) if (key !== 'previous' || index > 0) select.add(new Option(label, key));
        select.value = index === 0 && spec.source === 'previous' ? 'rgb' : spec.source;
        select.onchange = () => { if (select.value === 'file') pickFile(`${index}-${slot}`); };
        box.append(row(`${index + 1}. ${spec.label || slot}`, select));
      }
      for (const [key, spec] of Object.entries(workflow.numbers)) {
        const input = Object.assign(document.createElement('input'), {type: 'number', id: `number-${index}-${key}`, value: spec.value, min: spec.min, max: spec.max, step: spec.step || 0.05});
        box.append(row(`${index + 1}. ${spec.label || key}`, input));
      }
    }
  }

  function row(text, control) {
    const label = document.createElement('label');
    label.className = 'inline-label';
    label.append(text, control);
    return label;
  }

  function pickFile(key) {
    const input = Object.assign(document.createElement('input'), {type: 'file', accept: 'image/*'});
    input.onchange = () => { if (input.files[0]) { panel.files[key] = input.files[0]; say('Picture for this slot: ' + input.files[0].name); } };
    input.click();
  }

  /** The edited figure's reference: one the operator picked this session, else the picture its character names. */
  async function reference() {
    const id = activeFigure(editor.state()).character, path = CHARACTERS[id].reference;
    if (panel.references[id]) return panel.references[id];
    if (!path) throw Error(`${CHARACTERS[id].name} has no reference picture: use "Reference…"`);
    const answer = await readLocalFirst(path);
    if (!answer.ok) throw Error(`${CHARACTERS[id].name}'s reference ${path} is missing: put it beside index.html or use "Reference…"`);
    return answer.blob();
  }

  /** The prompt of the first step: each figure's words and pose, as ticked, with the action (scene.js). */
  function firstPrompt() {
    return firstStepPrompt(editor.state(), $('drawPrompt').value.trim(), {character: $('drawCharacterPrompt').checked, pose: $('drawPosePrompt').checked});
  }

  /** A later step's own prompt with every figure's pose after it, when that is ticked. */
  function withPose(prompt) {
    return laterStepPrompt(editor.state(), prompt, {pose: $('drawPosePrompt').checked});
  }

  function showCharacterPrompt() {
    const figures = editor.state().figures;
    $('drawCharacterNote').textContent = figures.map(figure => `${CHARACTERS[figure.character].name}: ${CHARACTERS[figure.character].prompt || '(no words)'}`).join(' · ');
    $('drawPoseNote').textContent = 'Pose: ' + figures.map(figure => figure.description || '(no description)').join(' · ');
  }

  async function picture(source, slot, {index}, size) {
    if (['depth', 'pose', 'rgb'].includes(source)) return editor.passBlob(source, size);
    if (source === 'character') return reference();
    if (source === 'background' || source === 'overlay') {
      const blob = editor.picture(source);
      if (!blob) throw Error(`No ${source} picture is loaded`);
      return blob;
    }
    if (source === 'file') {
      const file = panel.files[`${index}-${slot}`];
      if (!file) throw Error('Choose the file for ' + slot);
      return file;
    }
    throw Error('Unknown picture source ' + source);
  }

  async function run() {
    if (panel.running) return;
    if (!await connect()) return;
    const chosen = steps(), quick = $('drawQuick').checked;
    if (!chosen.length) { say('Choose a workflow', true); return; }
    const size = drawSize(editor.state().resolution, quick), stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const job = chosen.map(({workflow, index}) => ({
      workflow,
      prompt: index > 0 && $('drawThenPrompt').value.trim() ? withPose($('drawThenPrompt').value.trim()) : undefined,
      sources: Object.fromEntries(Object.keys(workflow.pictures).map(slot => [slot, $(`source-${index}-${slot}`).value])),
      numbers: Object.fromEntries(Object.keys(workflow.numbers).map(key => [key, Number($(`number-${index}-${key}`).value)])),
    }));
    Object.assign(panel, {running: true, cancelled: false});
    $('drawGo').disabled = true;
    try {
      const results = await drawSteps(client, job, {
        prompt: firstPrompt(), seeds: quick ? 1 : Number($('drawSeeds').value), firstSeed: Number($('drawSeed').value), size,
        picture: (source, slot, context) => picture(source, slot, context, size),
        onEvent: event => report(event, size), isCancelled: () => panel.cancelled,
      });
      await save(results, job, size, stamp);
      say(`Drawn ${results.length} picture${results.length === 1 ? '' : 's'} at ${size.join(' × ')}`);
    } catch (error) {
      say(error.message, true);
    } finally {
      panel.running = false;
      $('drawGo').disabled = false;
    }
  }

  function report(event, size) {
    const what = `seed ${event.seed}, step ${event.step + 1}`;
    if (event.kind === 'queued') say(`Queued ${what} (${event.name}, ${size.join(' × ')})`);
    if (event.kind === 'waiting') say(event.place === 'running' ? `Drawing ${what}…` : event.place ? `Waiting in ComfyUI's queue, place ${event.place} (${what})` : `Finishing ${what}…`);
    if (event.kind === 'drawn') addResult(event.result);
  }

  function addResult(result) {
    panel.results.push(result);
    const card = document.createElement('div');
    card.className = 'draw-result';
    const image = Object.assign(document.createElement('img'), {src: URL.createObjectURL(result.blob), title: 'Click: lay over the mannequin', alt: `seed ${result.seed}`});
    image.onclick = () => editor.setPicture('overlay', result.blob, `seed${result.seed}-step${result.step + 1}.png`);
    const back = Object.assign(document.createElement('button'), {textContent: 'Background'});
    back.onclick = () => editor.setPicture('background', result.blob, `seed${result.seed}-step${result.step + 1}.png`);
    card.append(image, Object.assign(document.createElement('small'), {textContent: `seed ${result.seed} · ${result.step + 1}. ${result.workflow}`}), back);
    $('drawResults').prepend(card);
  }

  /** Results, the graphs sent, the pictures sent and a job note: into the picked folder, else one zip download. */
  async function save(results, job, size, stamp) {
    const files = [], sentOnce = new Set();
    for (const result of results) {
      const stem = `s${result.seed}-step${result.step + 1}`;
      files.push({name: stem + '.png', blob: result.blob}, {name: stem + '.api.json', blob: new Blob([JSON.stringify(result.graph, null, 1)])});
      for (const [slot, {source, blob}] of Object.entries(result.sent)) {
        const name = source === 'previous' ? null : `sent-step${result.step + 1}-${slot}-${source}.png`;
        if (name && !sentOnce.has(name)) { sentOnce.add(name); files.push({name, blob}); }
      }
    }
    const note = {prompt: firstPrompt(), size, steps: job.map(step => ({workflow: step.workflow.name, file: step.workflow.file, prompt: step.prompt, sources: step.sources, numbers: step.numbers})), scene: editor.state()};
    files.push({name: 'job.yaml', blob: new Blob([dump(note)])});
    if (panel.folder) {
      const folder = await panel.folder.getDirectoryHandle('aether-draw-' + stamp, {create: true});
      for (const file of files) { const writer = await (await folder.getFileHandle(file.name, {create: true})).createWritable(); await writer.write(file.blob); await writer.close(); }
      return;
    }
    const packed = await Promise.all(files.map(async file => ({name: file.name, bytes: new Uint8Array(await file.blob.arrayBuffer())})));
    editor.download(zipStore(packed), `aether-draw-${stamp}.zip`);
  }

  $('drawFirst').onchange = () => { showSlots(); const first = steps()[0]; if (first) $('drawCharacterPrompt').checked = first.workflow.character_prompt !== false; };
  for (const id of ['character', 'preset']) $(id).addEventListener('change', showCharacterPrompt);
  for (const id of ['figureList', 'figureAdd', 'figureRemove']) $(id).addEventListener('click', showCharacterPrompt);
  showCharacterPrompt();
  $('drawThen').onchange = showSlots;
  $('drawGo').onclick = run;
  $('drawCancel').onclick = () => { panel.cancelled = true; say('Cancelling after the picture being drawn…'); };
  $('drawFolder').onclick = async () => {
    if (!window.showDirectoryPicker) { say('This browser cannot pick a folder; each job downloads as a zip', true); return; }
    try { panel.folder = await window.showDirectoryPicker({mode: 'readwrite'}); say('Saving jobs into ' + panel.folder.name); } catch { /* the operator closed the picker */ }
  };
  $('drawReference').onclick = () => {
    const input = Object.assign(document.createElement('input'), {type: 'file', accept: 'image/*'});
    input.onchange = () => { const character = activeFigure(editor.state()).character; if (input.files[0]) { panel.references[character] = input.files[0]; say(`Reference for ${character}: ${input.files[0].name}`); } };
    input.click();
  };
  $('drawConnect').onclick = connect;
  $('drawComfyUrl').onkeydown = event => { if (event.key === 'Enter') connect(); };
  loadWorkflows().catch(error => say(error.message, true));
  if (address.auto || address.fromLink) connect();
  else $('comfyState').textContent = 'ComfyUI not connected';
}
