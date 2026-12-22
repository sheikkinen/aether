// Which picture a newly loaded scene gets for its overlay and background, so a scene does not need its pictures loaded
// again each time: a picture already open is kept when the new scene names the same file, and a picture chosen together
// with the scene file is matched by its name. The studio's pictures/ folder is tried after these (files.js).
export const PICTURE_KINDS = ['overlay', 'background'];

/** A file name without its folders, in lower case, so a path written in a scene matches the picked file's name. */
export function pictureName(file) {
  return String(file ?? '').split(/[\\/]/).pop().toLowerCase();
}

/** For each picture kind the scene names, the picture to use: the open one if its file name matches, else one of the
 * chosen files by name, else null. `previous` is the scene that was open, `open` its loaded pictures. */
export function picturesForScene(scene, previous, open, chosen = []) {
  const found = {};
  for (const kind of PICTURE_KINDS) {
    const wanted = scene[kind] ? pictureName(scene[kind].file) : '';
    const kept = wanted && open[kind] && pictureName(previous?.[kind]?.file) === wanted ? open[kind] : null;
    found[kind] = wanted ? kept ?? chosen.find(file => pictureName(file.name) === wanted) ?? null : null;
  }
  return found;
}
