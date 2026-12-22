// A loaded scene keeps its overlay and background pictures (dist/editor/scene-pictures.js): an open picture whose file
// the new scene names stays, a picture chosen with the scene is matched by name, anything else must be loaded.
import assert from 'node:assert/strict';
import {pictureName, picturesForScene} from '../dist/editor/scene-pictures.js';

const temple = {name: 'temple-of-ishtar.png'}, sketch = {name: 'Sketch.PNG'};
const previous = {background: {file: 'temple-of-ishtar.png'}, overlay: {file: 'old.png', opacity: 0.5, shown: true}};
const open = {background: temple, overlay: {name: 'old.png'}};

assert.equal(pictureName('../content/backgrounds/Temple.png'), 'temple.png');
assert.equal(pictureName('C:\\pictures\\a.png'), 'a.png');
assert.equal(pictureName(undefined), '');

// the same background in the next scene stays loaded; an overlay the new scene does not name is dropped
let found = picturesForScene({background: {file: 'temple-of-ishtar.png'}}, previous, open);
assert.equal(found.background, temple);
assert.equal(found.overlay, null);

// a different background is not kept; a picture chosen with the scene is matched by name, case ignored
found = picturesForScene({background: {file: 'ruins.png'}, overlay: {file: 'sketch.png', opacity: 1, shown: true}}, previous, open, [sketch]);
assert.equal(found.background, null);
assert.equal(found.overlay, sketch);

// a scene with no pictures gets none, whatever is open
found = picturesForScene({}, previous, open, [temple]);
assert.deepEqual(found, {overlay: null, background: null});

// a path in the scene matches the picked file's bare name
found = picturesForScene({background: {file: 'backgrounds/temple-of-ishtar.png'}}, {}, {}, [temple]);
assert.equal(found.background, temple);

console.log('scene pictures: ok');
