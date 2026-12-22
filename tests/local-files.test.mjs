// Character files picked from disk: found by file name, before the page's own (docs/local-character-files-plan.md).
import assert from 'node:assert/strict';
import {fileName, forgetPicked, isPicked, keepPicked, readLocalFirst} from '../dist/editor/local-files.js';

const served = [];
const fakeFetch = async path => { served.push(path); return new Response('page:' + path); };

assert.equal(fileName('models/conan.json'), 'conan.json');
assert.equal(fileName('C:\\x\\references\\conan-front.png'), 'conan-front.png');

assert.equal(await (await readLocalFirst('models/conan.json', fakeFetch)).text(), 'page:models/conan.json');
assert.equal(keepPicked([new File(['mine'], 'conan.json'), new File(['skin'], 'conan-skin.png')]), 2);
assert.ok(isPicked('models/conan.json'));
assert.ok(!isPicked('models/human.json'));
assert.equal(await (await readLocalFirst('models/conan.json', fakeFetch)).text(), 'mine');
assert.equal(await (await readLocalFirst('references/conan-skin.png', fakeFetch)).text(), 'skin');   // by name, any folder
keepPicked([new File(['newer'], 'conan.json')]);
assert.equal(await (await readLocalFirst('models/conan.json', fakeFetch)).text(), 'newer');
assert.deepEqual(served, ['models/conan.json']);
forgetPicked();
assert.ok(!isPicked('models/conan.json'));
console.log('Character files from disk: by name, before the page, a later pick wins PASS');
