// The library of human moves any figure can take (brief 948, addendum 11): Quaternius's Universal Animation Library 1
// and 2 (CC0), fetched into dist/motions/ by tools/fetch-motions.mjs and not part of the repository. A file that is
// missing is left out of the move menu.
import {motionKey, readMotion} from './import/motion.js';

/** Each library file beside index.html and the name its moves are grouped under. */
export const MOTION_LIBRARY = [
  {file: 'quaternius-ual1.glb', title: 'Universal Animation Library'},
  {file: 'quaternius-ual2.glb', title: 'Universal Animation Library 2'},
].map(entry => Object.freeze({...entry, path: 'motions/' + entry.file}));

/** Read every library file that is present by read(path, 'binary') (an ArrayBuffer, or null when it is missing).
 * Gives the read motions by motionKey, each with its title. */
export async function loadMotionLibrary(read) {
  const motions = {};
  for (const {file, title, path} of MOTION_LIBRARY) {
    const bytes = await read(path, 'binary');
    if (bytes) motions[motionKey(file)] = Object.assign(await readMotion(file, new Uint8Array(bytes)), {title});
  }
  return motions;
}

/** A move's name in words: "Sword_Regular_A" is "Sword regular A", "Walk_Loop" is "Walk". */
export function moveLabel(name) {
  const words = String(name).replace(/_Loop$/i, '').replace(/_RM$/, ' (moving)').replaceAll('_', ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase().replace(/\b([a-z])\b/g, letter => letter.toUpperCase());
}
