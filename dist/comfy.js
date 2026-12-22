// A small client for a ComfyUI server that is already running: upload pictures, queue a graph, wait, fetch results.
// Aether never starts, stops or reconfigures ComfyUI; it only queues in ComfyUI's own queue.

export class ComfyError extends Error {}

/** Talk to one ComfyUI by its base URL (e.g. '/comfy' through serve.mjs, or 'http://127.0.0.1:8199'). */
export class ComfyClient {
  constructor(base, {fetchImpl = (...words) => globalThis.fetch(...words), pollMs = 1000} = {}) {
    this.base = base.replace(/\/$/, '');
    this.fetch = fetchImpl;
    this.pollMs = pollMs;
    this.clientId = 'aether-' + Math.random().toString(36).slice(2, 10);
  }

  /** One request; a refused connection becomes a plain message naming the URL. */
  async call(path, options) {
    let response;
    try {
      response = await this.fetch(this.base + path, options);
    } catch {
      throw new ComfyError(`ComfyUI is not reachable at ${this.base}. Start it there, or change the URL.`);
    }
    if (response.status === 502) throw new ComfyError(await response.text().catch(() => `ComfyUI is not reachable through ${this.base}.`));
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ComfyError(`ComfyUI answered ${response.status} to ${path}${text ? ': ' + text.slice(0, 300) : ''}`);
    }
    return response;
  }

  /** True when ComfyUI answers; the system stats are returned for display. */
  async ping() {
    return (await this.call('/system_stats')).json();
  }

  /** Upload a picture (a Blob) into ComfyUI's input folder; returns the name ComfyUI stored it under. */
  async upload(name, blob) {
    const form = new FormData();
    form.append('image', blob, name);
    form.append('overwrite', 'true');
    const answer = await (await this.call('/upload/image', {method: 'POST', body: form})).json();
    return answer.subfolder ? `${answer.subfolder}/${answer.name}` : answer.name;
  }

  /** Queue an API-format graph; returns its prompt id. */
  async queue(graph) {
    const body = JSON.stringify({prompt: graph, client_id: this.clientId});
    const answer = await (await this.call('/prompt', {method: 'POST', headers: {'Content-Type': 'application/json'}, body})).json();
    if (answer.node_errors && Object.keys(answer.node_errors).length) {
      throw new ComfyError('ComfyUI refused the graph: ' + JSON.stringify(answer.node_errors).slice(0, 400));
    }
    return answer.prompt_id;
  }

  /** Where a queued prompt stands: 'running', a 1-based place in the waiting line, or null when gone from the queue. */
  async place(promptId) {
    const line = await (await this.call('/queue')).json();
    if ((line.queue_running || []).some(entry => entry[1] === promptId)) return 'running';
    const waiting = (line.queue_pending || []).slice().sort((a, b) => a[0] - b[0]).findIndex(entry => entry[1] === promptId);
    return waiting < 0 ? null : waiting + 1;
  }

  /** Wait until a prompt is done; reports its place while waiting; returns the output pictures' descriptions. */
  async wait(promptId, onPlace = () => {}, isCancelled = () => false) {
    for (;;) {
      if (isCancelled()) throw new ComfyError('Cancelled');
      const history = await (await this.call('/history/' + encodeURIComponent(promptId))).json();
      const entry = history[promptId];
      if (entry) {
        const state = entry.status || {};
        if (state.status_str === 'error') {
          const message = (state.messages || []).find(item => item[0] === 'execution_error');
          throw new ComfyError('ComfyUI failed: ' + (message ? message[1].exception_message : 'see the ComfyUI console'));
        }
        const pictures = Object.values(entry.outputs || {}).flatMap(output => output.images || []);
        if (pictures.length || state.completed) return pictures.filter(picture => picture.type !== 'temp');
      }
      onPlace(await this.place(promptId));
      await new Promise(resolve => setTimeout(resolve, this.pollMs));
    }
  }

  /** Fetch one output picture as a Blob. */
  async picture({filename, subfolder = '', type = 'output'}) {
    const query = new URLSearchParams({filename, subfolder, type});
    return (await this.call('/view?' + query)).blob();
  }

  /** Take queued prompts out of the waiting line (a running one finishes). */
  async unqueue(promptIds) {
    await this.call('/queue', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({delete: promptIds})});
  }
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

/** Where the Draw card finds ComfyUI: a ?comfy= address in the page link, else the one saved last time, else '/comfy'
 * when the studio runs on this machine under serve.mjs, else a ComfyUI on this machine's default port. `auto` says
 * whether to connect on load: only through serve.mjs, so a public page never reaches into the visitor's machine
 * before they ask. */
export function comfyAddress(search, saved, hostname) {
  const asked = new URLSearchParams(search).get('comfy');
  const local = LOCAL_HOSTS.includes(hostname);
  const url = (asked || saved || (local ? '/comfy' : 'http://127.0.0.1:8199')).trim();
  return {url, auto: url === '/comfy', fromLink: !!asked};
}
