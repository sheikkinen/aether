// A scene in a link (B-24): render.html#yaml=<URL-encoded YAML>, or #z=<base64url of deflate-raw YAML> for a scene too
// long for a plain link; #beats&yaml=... renders every beat. The part after # never leaves the browser. Also the page's
// text: the report lines and an error with its hint, which an agent reads instead of the picture.
import {hintFor} from './hints.js';

/** The base64url text of bytes. */
const toBase64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The bytes of base64url text (also plain base64). */
function fromBase64url(text) {
  const plain = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  return Uint8Array.from(atob(plain + '='.repeat((4 - plain.length % 4) % 4)), c => c.charCodeAt(0));
}

/** Text run through a browser compression stream ('deflate-raw'), one way or the other. */
async function streamed(bytes, Stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer());
}

/** Percent-decode a link's text; text a browser left partly encoded, or with a bare %, is decoded where it can be. */
function percentDecoded(text) {
  try { return decodeURIComponent(text); }
  catch { return text.replace(/%[0-9A-Fa-f]{2}/g, code => { try { return decodeURIComponent(code); } catch { return code; } }); }
}

/** Read a link's hash ("#beats&yaml=...", "#closeup=<name>&yaml=..." or "#z=..."): {yaml, beats} and the close-up's
 * name when one is asked for (B-27); an error says how to write the link. */
export async function sceneFromHash(hash) {
  const text = hash.replace(/^#/, ''), at = text.search(/(^|&)(yaml|z)=/);
  if (at < 0) throw Error('The link holds no scene: write render.html#yaml=<the scene YAML, URL-encoded>');
  const flags = text.slice(0, at).split('&').filter(Boolean), rest = text.slice(at).replace(/^&/, '');
  let [, kind, value] = /^(yaml|z)=([\s\S]*)$/.exec(rest);
  const trailing = /&beats$/.test(value);   // "...&beats" after the scene is read as the flag too
  if (trailing) value = value.slice(0, -'&beats'.length);
  const beats = flags.includes('beats') || trailing, balls = flags.includes('balls'), named = flags.find(flag => flag.startsWith('closeup='));
  const asked = {...(named ? {closeup: percentDecoded(named.slice('closeup='.length))} : {}), ...(balls ? {balls} : {})};
  if (kind === 'yaml') return {yaml: percentDecoded(value), beats, ...asked};
  try {
    return {yaml: new TextDecoder().decode(await streamed(fromBase64url(percentDecoded(value)), DecompressionStream)), beats, ...asked};
  } catch {
    throw Error('#z= must be base64url of the YAML compressed with raw deflate (see AGENTS.md); or use #yaml= with the YAML URL-encoded');
  }
}

/** The hash of a link to a scene: #yaml= (URL-encoded) or, with compress, #z= (base64url of raw deflate); with
 * closeup, only that close-up is drawn (B-27). */
export async function hashForScene(yaml, {beats = false, compress = false, closeup = null} = {}) {
  const flag = (beats ? 'beats&' : '') + (closeup ? `closeup=${encodeURIComponent(closeup)}&` : '');
  if (!compress) return `#${flag}yaml=${encodeURIComponent(yaml)}`;
  return `#${flag}z=${toBase64url(await streamed(new TextEncoder().encode(yaml), CompressionStream))}`;
}

/** An error as the page shows it: the `Error:` line and, when one fits, the `Hint:` line. */
export function errorLines(error) {
  const message = String(error?.message ?? error), hint = hintFor(`${error?.name ?? 'Error'}: ${message}`.replace(/^Error: /, ''));
  return [`Error: ${message}`, ...(hint ? [`Hint: ${hint}`] : [])];
}
