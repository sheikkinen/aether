// Props in a scene (docs/props-plan.md, 2026-12-22): fixed meshes placed, turned and sized, with no moves. A scene lists
// them under its top-level `props:`, each with its model, a place, a turn about the vertical and a size against its
// own (file units are metres). A figure's own `props:` (things it carries, props.js) is another list. They show in the
// RGB and depth passes; the pose pass (a human skeleton) leaves them out. Each wears its own base-colour picture when
// the page can decode it (a node script builds it in its base colour). The files are CC0 and not part of the
// repository: the Pages workflow fetches them from the props-cc0 release into dist/models/props/. A prop whose file is
// missing cannot be chosen.
import * as T from './vendor/three.module.js';
import {readGltf} from './import/gltf.js';
import {addSceneRoots, buildMeshes, buildNodes} from './import/gltf-three.js';

export const MAX_SCENE_PROPS = 8;
export const CONTACT_KINDS = Object.freeze(['pin', 'rest', 'grip']);

/** The cross's points (B-20), measured off its mesh (models/props/cross.glb, built from beams): the figure hung on it
 * faces +Z, so its left wrist is nailed at +X. */
const CROSS_POINTS = {
  leftNail: {at: [0.66, 2.13, 0.02], kind: 'pin', facing: [0, 0, 1]},     // the crossbeam's front is at z -0.02; a wrist's middle 4 cm before it
  rightNail: {at: [-0.66, 2.13, 0.02], kind: 'pin', facing: [0, 0, 1]},
  feetNail: {at: [0, 0.7, 0.07], kind: 'pin', facing: [0, 0, 1]},       // the ankles, heels against the upright, over the footrest
  footrest: {at: [0, 0.58, 0.18], kind: 'rest', facing: [0, 1, 0]},       // the footrest's top, 0.34 wide, from the upright to z 0.2
  top: [0, 3.0, -0.11],
};

/** Each prop: id, menu name, file beside index.html, the words a drawing prompt uses for it, its named points for
 * constraints (B-18), and whether it is terrain (B-21: on_ground stands things on its surface where it lies under them): metres in the prop's own frame as it stands centred on the floor at size 1, read off its mesh.
 * A point is [x, y, z] (a plain place), or a contact point (B-20) {at: [x, y, z], kind: pin | rest | grip, facing:
 * [x, y, z]}: a body part nailed there, resting on its surface, or a hand closed on it, the surface facing that way. */
export const SCENE_PROP_LIST = [
  ['triceratops', 'Triceratops skeleton (fallen)', 'a fallen triceratops skeleton lying on its side', {
    skull: [-0.8, 0.42, 2.3],          // the upturned side of the skull near its edge, knee high
    hornTip: [-0.19, 0.76, 2.95], lowerHornTip: [-1.23, 0.11, 2.25], frill: [-0.04, 1.66, 1.44],
    ribcage: [0.25, 1.26, 0.43], pelvis: [0.82, 1.46, -1.0], tail: [-0.2, 0.15, -2.8]}],
  ['cross', 'Wooden cross', 'a rough wooden Latin cross with a small footrest', CROSS_POINTS],
  ['hill', 'Hill (terrain)', 'a low bare hill of dry earth', {crest: [0, 1.2, 0]}, true],   // B-21: about 8 m across, 1.2 m high
].map(([id, name, prompt, points, terrain = false]) => Object.freeze({id, name, file: `models/props/${id}.glb`, prompt, points: Object.freeze(points), terrain}));
export const SCENE_PROPS = Object.fromEntries(SCENE_PROP_LIST.map(prop => [prop.id, prop]));   // and props from files (local-props.js)

/** Add or replace a prop opened from a file (B-22, local-props.js): {id, name, prompt, points, local, missing}. */
export function registerSceneProp(prop) {
  SCENE_PROPS[prop.id] = Object.freeze({file: null, terrain: false, ...prop, points: Object.freeze(prop.points ?? {})});
}

/** A point as a contact point: {at, kind, facing}; a plain [x, y, z] has no kind or facing (null). */
export const contactPoint = point => Array.isArray(point) ? {at: point, kind: null, facing: null} : point;

/** A prop entry's points: its model's, with the scene's own `points:` added or moved over them (B-20). */
export const propPoints = entry => ({...(SCENE_PROPS[entry.model]?.points ?? {}), ...(entry.points ?? {})});

/** Whether a prop entry carries contact points (pin, rest or grip): such a prop keeps size 1 (B-21), since its points
 * would move with the size and the body held on them would not. */
export const hasContactPoints = entry => Object.values(propPoints(entry)).some(point => contactPoint(point).kind);

const isTriple = (value, limit) => Array.isArray(value) && value.length === 3 && value.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit);

/** Check a scene prop's own `points:` (name to [x, y, z] or {at, kind, facing}); returns a copy, or null when absent. */
export function readPropPoints(raw, who) {
  if (raw === undefined || raw === null) return null;
  const fail = message => { throw Error(`${who}: ${message}`); };
  if (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > 16) fail('points must map at most 16 names to points');
  return Object.fromEntries(Object.entries(raw).map(([name, point]) => {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)) fail(`point name ${name} must be a word`);
    if (isTriple(point, 30)) return [name, point.slice()];
    const {at, kind, facing, ...rest} = point ?? {};
    if (!isTriple(at, 30)) fail(`point ${name} needs at: [x, y, z] metres`);
    if (!CONTACT_KINDS.includes(kind)) fail(`point ${name}: kind must be ${CONTACT_KINDS.join(', ')}`);
    if (!isTriple(facing, 1e3) || Math.hypot(...facing) < 1e-6) fail(`point ${name}: facing must be a direction [x, y, z]`);
    if (Object.keys(rest).length) fail(`point ${name} takes no ${Object.keys(rest)[0]}`);
    return [name, {at: at.slice(), kind, facing: facing.slice()}];
  }));
}

const LOADED = {};   // each loaded prop: its read glTF file and its decoded base-colour picture (null without one)

/** A picture stored in a read glTF file decoded for the page, or null where the page cannot decode pictures. */
export async function decodeInBrowser(bytes, mimeType) {
  if (typeof createImageBitmap !== 'function') return null;
  return createImageBitmap(new Blob([bytes], {type: mimeType}), {imageOrientation: 'none', colorSpaceConversion: 'none'});
}

/** The bytes and kind of the picture a material's base colour uses, or null when it has none. */
export function baseColourImage(file, gltfMaterial) {
  const {json, buffers} = file, at = gltfMaterial?.pbrMetallicRoughness?.baseColorTexture?.index;
  const image = json.images?.[json.textures?.[at]?.source];
  if (!image || image.bufferView === undefined) return null;
  const view = json.bufferViews[image.bufferView], bytes = buffers[view.buffer];
  return {bytes: bytes.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength), mimeType: image.mimeType};
}

/** A three.js texture over a decoded picture, laid out as glTF lays its pictures (no flip, repeating). */
export function pictureTexture(picture) {
  const texture = new T.Texture(picture);
  Object.assign(texture, {flipY: false, colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping});
  texture.needsUpdate = true;
  return texture;
}

/** Give a prop its read glTF file; decode(bytes, mimeType) turns its first material's base-colour picture into a picture. */
export async function setScenePropFile(id, file, decode = decodeInBrowser) {
  const image = baseColourImage(file, file.json.materials?.[0]);
  const picture = image ? await decode(image.bytes, image.mimeType) : null;
  LOADED[id] = {file, texture: picture ? pictureTexture(picture) : null};
}

/** Load every prop file by read(path, 'binary'), which gives an ArrayBuffer or null when the file is missing. */
export async function loadSceneProps(read) {
  for (const {id, file} of SCENE_PROP_LIST) {
    if (LOADED[id]) continue;
    const bytes = await read(file, 'binary');
    if (bytes) await setScenePropFile(id, await readGltf(new Uint8Array(bytes)));
  }
}

/** Whether a prop's file is loaded. */
export const scenePropReady = id => Boolean(LOADED[id]);

/** Whether a loaded prop wears its picture (false in a node script, or for a file without one). */
export const scenePropTextured = id => Boolean(LOADED[id]?.texture);

/** A material for a glTF material: its base colour, times its picture when the prop has one. */
function propMaterial(gltfMaterial, texture) {
  const pbr = gltfMaterial?.pbrMetallicRoughness ?? {}, [r, g, b] = pbr.baseColorFactor ?? [1, 1, 1, 1];
  const map = pbr.baseColorTexture !== undefined ? texture : null;
  return new T.MeshStandardMaterial({color: new T.Color().setRGB(r, g, b), map, roughness: 0.85, metalness: 0});
}

/** Where the built-in props come from (B-23: a missing-file error names it). */
const PROPS_FETCH = 'get it from the props-cc0 release: gh release download props-cc0 -R sheikkinen/aether -D dist/models/props';

/** A prop built from its loaded file, standing centred on the floor at the origin at its own size. */
export function createSceneProp(id) {
  const loaded = LOADED[id];
  if (!loaded && SCENE_PROPS[id]?.missing) return {id, actor: new T.Group(), meshes: [], missing: true};   // a file not found yet: nothing to show
  if (!loaded) throw Error(`${SCENE_PROPS[id]?.name ?? id}'s model ${SCENE_PROPS[id]?.file ?? ''} is missing: ${PROPS_FETCH}`);
  const {file, texture} = loaded, actor = new T.Group(), body = new T.Group(), nodes = buildNodes(file.json);
  actor.add(body);
  addSceneRoots(file, nodes, body);
  const meshes = buildMeshes(file, nodes, at => propMaterial(file.json.materials?.[at], texture));
  const box = new T.Box3().setFromObject(body, true), centre = box.getCenter(new T.Vector3());
  body.position.set(-centre.x, -box.min.y, -centre.z);
  actor.updateMatrixWorld(true);
  return {id, actor, meshes};
}

/** Place a prop from its scene entry ({model, position, turn, size}). */
export function placeSceneProp(prop, entry) {
  prop.actor.position.fromArray(entry.position);
  prop.actor.rotation.set(0, T.MathUtils.degToRad(entry.turn), 0);
  prop.actor.scale.setScalar(entry.size);
  prop.actor.updateMatrixWorld(true);
}

/** The box around a placed prop, in the world (its meshes' own boxes carried along: a little loose when turned). */
export function scenePropBounds(prop) {
  if (prop.missing) return new T.Box3().setFromCenterAndSize(prop.actor.position, new T.Vector3());   // its place alone
  prop.actor.updateMatrixWorld(true);
  return new T.Box3().setFromObject(prop.actor);
}

/** Throw a plain message when a scene's prop cannot be built: its file is missing. */
export function checkSceneProp(entry) {
  const prop = SCENE_PROPS[entry.model];
  if (prop.missing) return;   // a file to find again: the scene opens without it (B-22)
  if (!scenePropReady(entry.model)) throw Error(`${prop.name}'s model ${prop.file} is missing: ${PROPS_FETCH}`);
}

/** Free a prop's geometry and materials (its picture stays, shared by every copy). */
export function disposeSceneProp(prop) {
  prop.actor.removeFromParent();
  for (const mesh of prop.meshes) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}
