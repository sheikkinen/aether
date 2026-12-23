// Errors of render.mjs (B-23): one `Error:` line, a `Hint:` line from dist/hints.js, the stack only with --debug.
import {hintFor} from '../dist/hints.js';

export {hintFor};

/** Print an error as `Error: <message>` and a one-line hint; the stack only with debug. */
export function reportError(error, debug) {
  console.error(`Error: ${error.message}`);
  const hint = hintFor(`${error.name}: ${error.message}`.replace(/^Error: /, ''));
  if (hint) console.error(`Hint: ${hint}`);
  if (debug) console.error(error.stack);
}
