// B-28: the constraint modules import each other in one direction only. Walks the static imports of every file under
// dist/ (the vendored libraries aside) and fails on any import cycle that passes through dist/constraints/.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== 'vendor' && name !== 'models') walk(full); } else if (name.endsWith('.js')) files.push(full);
  }
})(dist);

/** The files a module imports or re-exports from by a relative path. */
function importsOf(file) {
  const text = readFileSync(file, 'utf8'), found = [];
  for (const match of text.matchAll(/^\s*(?:import|export)\b[^;'"]*?from\s*['"](\.[^'"]+)['"]/gm)) found.push(path.resolve(path.dirname(file), match[1]));
  for (const match of text.matchAll(/^\s*import\s*['"](\.[^'"]+)['"]/gm)) found.push(path.resolve(path.dirname(file), match[1]));
  return found.filter(target => files.includes(target));
}

/** The groups of files that reach each other (Tarjan's strongly connected components) with more than one member. */
function cycles() {
  const edges = new Map(files.map(file => [file, importsOf(file)])), index = new Map(), low = new Map(), onStack = new Set(), stack = [], groups = [];
  let counter = 0;
  const visit = file => {
    index.set(file, counter); low.set(file, counter++); stack.push(file); onStack.add(file);
    for (const next of edges.get(file)) {
      if (!index.has(next)) { visit(next); low.set(file, Math.min(low.get(file), low.get(next))); }
      else if (onStack.has(next)) low.set(file, Math.min(low.get(file), index.get(next)));
    }
    if (low.get(file) !== index.get(file)) return;
    const group = [];
    let top;
    do { top = stack.pop(); onStack.delete(top); group.push(top); } while (top !== file);
    if (group.length > 1) groups.push(group.map(each => path.relative(dist, each).replaceAll('\\', '/')).sort());
  };
  for (const file of files) if (!index.has(file)) visit(file);
  return groups;
}

const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));

await test('No import cycle passes through dist/constraints/', () => {
  const bad = cycles().filter(group => group.some(file => file.startsWith('constraints/')));
  assert.deepEqual(bad, [], 'import cycle: ' + JSON.stringify(bad));
});

await test('The hand word lists live in constraints/hand-words.js, which imports no constraint module but the data tables', () => {
  const own = importsOf(path.join(dist, 'constraints', 'hand-words.js')).map(file => path.basename(file));
  assert.deepEqual(own.filter(name => name !== 'figure-points.js' && name !== 'grips.js'), []);
});
