// Workflow files: a ComfyUI API graph exported from ComfyUI plus a sidecar naming the fields Aether fills
// (prompt, seed, size, pictures, adjustable numbers). Nothing about a model is hard-coded here.

/** Check a sidecar against its graph; returns the workflow, or throws naming the first missing node or field. */
export function checkWorkflow(sidecar, graph, file = 'workflow') {
  if (!sidecar || typeof sidecar.name !== 'string') throw new Error(`${file}: a workflow needs a name`);
  if (!graph || typeof graph !== 'object') throw new Error(`${file}: the graph is missing or not ComfyUI API format`);
  const check = (fields, what) => {
    if (!Array.isArray(fields) || !fields.length) throw new Error(`${file}: ${what} names no fields`);
    for (const [node, field] of fields) {
      if (!graph[node]) throw new Error(`${file}: ${what} names node "${node}", which the graph does not have`);
      if (!(field in (graph[node].inputs || {}))) throw new Error(`${file}: node "${node}" has no input "${field}" (${what})`);
    }
  };
  for (const key of ['prompt', 'seed', 'width', 'height']) check(sidecar[key], key);
  for (const [slot, picture] of Object.entries(sidecar.pictures || {})) check(picture.fields, 'picture ' + slot);
  for (const [key, number] of Object.entries(sidecar.numbers || {})) check(number.fields, 'number ' + key);
  return {...sidecar, pictures: sidecar.pictures || {}, numbers: sidecar.numbers || {}, graph};
}

/** Read one sidecar and its graph with `readText(name)` (fetch in the page, the file system on the command line). */
export async function readWorkflow(readText, parseYaml, file) {
  const sidecar = parseYaml(await readText(file));
  const graph = JSON.parse(await readText(sidecar?.graph || ''));
  return {...checkWorkflow(sidecar, graph, file), file};
}

/** A copy of the workflow's graph with Aether's values written into the named fields. */
export function fillGraph(workflow, {prompt, seed, width, height, pictures = {}, numbers = {}}) {
  const graph = structuredClone(workflow.graph);
  const put = (fields, value) => { for (const [node, field] of fields) graph[node].inputs[field] = value; };
  put(workflow.prompt, prompt);
  put(workflow.seed, seed);
  put(workflow.width, width);
  put(workflow.height, height);
  for (const [slot, picture] of Object.entries(workflow.pictures)) {
    if (!pictures[slot]) throw new Error(`No picture for "${picture.label || slot}"`);
    put(picture.fields, pictures[slot]);
  }
  for (const [key, number] of Object.entries(workflow.numbers)) put(number.fields, numbers[key] ?? number.value);
  return graph;
}

/** Sizes the models accept: each side a multiple of 16. */
export function drawSize([width, height], quick = false) {
  const scale = quick ? 0.5 : 1, even = value => Math.max(256, Math.round(value * scale / 16) * 16);
  return [even(width), even(height)];
}

/**
 * Draw every seed through one or more workflow steps in turn; a step's 'previous' picture is the step before's result.
 * `picture(source, slot, context)` returns a Blob for a picture slot. `onEvent` gets {kind, ...} for the panel.
 * Returns [{seed, step, workflow, blob, graph, sent}] for every picture drawn.
 */
export async function drawSteps(client, steps, {prompt, seeds, firstSeed, size, picture, onEvent = () => {}, isCancelled = () => false}) {
  const results = [], uploaded = new Map();
  const uploadOnce = async (key, blob) => {
    if (!uploaded.has(key)) uploaded.set(key, await client.upload(key, blob));
    return uploaded.get(key);
  };
  for (let number = 0; number < seeds; number++) {
    const seed = firstSeed + number;
    let previous = null;
    for (const [index, step] of steps.entries()) {
      if (isCancelled()) throw new Error('Cancelled');
      const names = {}, sent = {};
      for (const [slot, spec] of Object.entries(step.workflow.pictures)) {
        const wanted = step.sources?.[slot] || spec.source, source = wanted === 'previous' && index === 0 ? 'rgb' : wanted;   // a first step has no step before: the RGB pass
        const blob = source === 'previous' ? previous : await picture(source, slot, {seed, index});
        if (!blob) throw new Error(`No picture for "${spec.label || slot}" (source: ${source})`);
        const key = source === 'previous' ? `aether-s${seed}-step${index - 1}.png` : `aether-${source}-${slot}.png`;
        names[slot] = source === 'previous' ? await client.upload(key, blob) : await uploadOnce(key, blob);
        sent[slot] = {source, blob};
      }
      const graph = fillGraph(step.workflow, {prompt: step.prompt ?? prompt, seed, width: size[0], height: size[1], pictures: names, numbers: step.numbers});
      onEvent({kind: 'queued', seed, step: index, name: step.workflow.name});
      const promptId = await client.queue(graph);
      const outputs = await client.wait(promptId, place => onEvent({kind: 'waiting', seed, step: index, place}), isCancelled);
      if (!outputs.length) throw new Error(`${step.workflow.name} returned no picture`);
      const blob = await client.picture(outputs[0]);
      results.push({seed, step: index, workflow: step.workflow.name, blob, graph, sent});
      onEvent({kind: 'drawn', seed, step: index, result: results.at(-1)});
      previous = blob;
    }
  }
  return results;
}
