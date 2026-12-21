// Read Aether's pose files from dist/poses/ in Node (the command-line renderer and the tests).
import {readFile} from 'node:fs/promises';
import {load} from '../dist/vendor/js-yaml.mjs';
import {loadPoses} from '../dist/rig.js';

/** Fill rig.js's PRESETS from dist/poses/. */
export const loadPosesFromDisk = () => loadPoses(name => readFile(new URL('../dist/poses/' + name, import.meta.url), 'utf8'), load);
