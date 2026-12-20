// A stand-in ComfyUI for tests: answers the endpoints Aether uses and records what it was sent. No GPU, no models.
import http from 'node:http';

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c6360f8cfc000000301010018dd8db40000000049454e44ae426082', 'hex');

/** Start the stand-in on a free loopback port; resolves to {url, uploads, prompts, close}. */
export function startFakeComfy({pollsBeforeDone = 1} = {}) {
  const uploads = [], prompts = [], polls = new Map();
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks), url = new URL(request.url, 'http://fake');
    const json = (value, status = 200) => response.writeHead(status, {'Content-Type': 'application/json'}).end(JSON.stringify(value));
    if (url.pathname === '/system_stats') return json({system: {comfyui_version: 'fake'}});
    if (url.pathname === '/upload/image') {
      const name = /filename="([^"]+)"/.exec(body.toString('latin1'))[1];
      uploads.push({name, bytes: body.length});
      return json({name, subfolder: '', type: 'input'});
    }
    if (url.pathname === '/prompt' && request.method === 'POST') {
      const {prompt} = JSON.parse(body);
      const id = 'p' + (prompts.length + 1);
      prompts.push({id, graph: prompt});
      return json({prompt_id: id, number: prompts.length, node_errors: {}});
    }
    if (url.pathname === '/queue' && request.method === 'GET') {
      const pending = prompts.filter(entry => (polls.get(entry.id) || 0) < pollsBeforeDone).map((entry, index) => [index, entry.id]);
      return json({queue_running: [], queue_pending: pending});
    }
    if (url.pathname === '/queue' && request.method === 'POST') return json({});
    if (url.pathname.startsWith('/history/')) {
      const id = decodeURIComponent(url.pathname.slice(9)), entry = prompts.find(item => item.id === id);
      const count = (polls.get(id) || 0) + 1;
      polls.set(id, count);
      if (!entry || count <= pollsBeforeDone) return json({});
      const text = JSON.stringify(entry.graph);
      if (text.includes('FAIL')) {
        return json({[id]: {outputs: {}, status: {status_str: 'error', completed: false, messages: [['execution_error', {exception_message: 'stand-in failure'}]]}}});
      }
      return json({[id]: {outputs: {save: {images: [{filename: id + '.png', subfolder: '', type: 'output'}]}}, status: {status_str: 'success', completed: true}}});
    }
    if (url.pathname === '/view') return response.writeHead(200, {'Content-Type': 'image/png'}).end(PNG);
    json({error: 'not found'}, 404);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`, uploads, prompts,
    close: () => new Promise(done => server.close(done)),
  })));
}
