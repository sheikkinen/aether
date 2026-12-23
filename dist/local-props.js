// Props from the user's disk (B-22): Prop file… takes a .glb or .gltf, which becomes a prop named `local:<file name>`,
// placed, turned and sized like the built-in ones, with no points of its own until Add point gives it some (the scene's
// `points:`). A scene naming one whose file is not open yet still opens: the prop shows as "(file missing)" and is
// built empty until Find file… gives it. Nothing is uploaded.
import {readGltf} from './import/gltf.js';
import {localFile, localName, localStem} from './import/local-names.js';
import {decodeInBrowser, registerSceneProp, SCENE_PROPS, setScenePropFile} from './scene-props.js';

/** A scene's `local:` prop whose file is not open yet: registered as missing, so the scene opens without it. */
export function expectLocalProp(id) {
  if (SCENE_PROPS[id]) return;
  registerSceneProp({id, name: `${localFile(id)} (file missing)`, prompt: 'a ' + localStem(id), local: true, missing: true});
}

/** Open a prop file (its name and bytes); decode(bytes, mimeType) turns its picture into one. Gives its `local:` name. */
export async function addPropFile(fileName, bytes, decode = decodeInBrowser) {
  const id = localName(fileName);
  let file;
  try { file = await readGltf(new Uint8Array(bytes)); }
  catch (error) { throw Error(`${fileName}: ${error.message}`); }
  if (!file.json.meshes?.length) throw Error(`${fileName}: it has no mesh`);
  await setScenePropFile(id, file, decode);
  registerSceneProp({id, name: localStem(id), prompt: 'a ' + localStem(id).replace(/[-_]+/g, ' '), local: true});
  return id;
}

/** The `local:` props of a scene whose files are not open yet. */
export const missingProps = state => [...new Set((state.props || []).map(entry => entry.model))].filter(id => SCENE_PROPS[id]?.missing);
