// The outside-code handle in a browser page (B-34 phase 2): dist/api.js with the poses, models, local files and
// textured looks fetched from the site, the way the render page fetches them. Both pages set window.aether to one.
import {dump} from './vendor/js-yaml.mjs';
import {createAether} from './api.js';
import {loadForScene, loadServedLocals, texturesFor} from './page-files.js';

/** A handle that fetches what each scene names from the site. */
export const pageAether = () => createAether({prepare: raw => loadForScene(dump(raw)), after: loadServedLocals, texturesFor});
