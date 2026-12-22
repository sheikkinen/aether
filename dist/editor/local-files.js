// Character files picked from the user's disk (docs/local-character-files-plan.md): bodies, skins and drawn views the
// page does not serve, kept in this tab only and found by file name. Nothing is uploaded.
const picked = new Map();   // file name -> File

/** The last part of a path: 'models/conan.json' and 'a\\b\\conan.json' both give 'conan.json'. */
export const fileName = path => String(path).split(/[\\/]/).pop();

/** Keep picked files by name (a later pick of the same name replaces the earlier); gives how many were taken. */
export function keepPicked(files) {
  let taken = 0;
  for (const file of files) {
    picked.set(file.name, file);
    taken += 1;
  }
  return taken;
}

/** Whether a file of this path's name was picked. */
export const isPicked = path => picked.has(fileName(path));

/** A page file: the picked file of the same name if there is one, else the page's own (`fetchImpl`, normally fetch). */
export async function readLocalFirst(path, fetchImpl = globalThis.fetch) {
  const file = picked.get(fileName(path));
  return file ? new Response(file) : fetchImpl(path);
}

/** Forget every picked file (tests). */
export function forgetPicked() {
  picked.clear();
}
