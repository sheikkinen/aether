// Names of files opened from the user's disk (B-22): a scene names such a prop or character `local:<file name>`, and
// the studio asks for the file again when the scene is opened. Nothing is uploaded.

const LOCAL = /^local:[^\\/:*?"<>|]{1,120}\.(glb|gltf)$/i;

/** Whether a model or character name is a file's `local:` name. */
export const isLocalName = name => typeof name === 'string' && LOCAL.test(name);

/** The `local:` name of a picked file ('thief.glb' gives 'local:thief.glb'); a path keeps only its last part. */
export function localName(fileName) {
  const name = 'local:' + String(fileName).split(/[\\/]/).pop();
  if (!isLocalName(name)) throw Error(`${fileName}: choose a .glb or .gltf file (a name of at most 120 letters)`);
  return name;
}

/** The file name in a `local:` name. */
export const localFile = name => name.slice('local:'.length);

/** The file name without its .glb or .gltf: the name shown in menus. */
export const localStem = name => localFile(name).replace(/\.(glb|gltf)$/i, '');
