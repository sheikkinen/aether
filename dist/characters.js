import * as T from './vendor/three.module.js';
import {createRig} from './rig.js';
import {CHARACTER_LIST} from './characters/index.js';
import {readModel} from './skinned.js';
import {loadHandModel} from './hand-prop.js';
import {loadDevilModels} from './devil-models.js';
import {loadGenitalModel} from './genital-prop.js';
import {isLocalName, localFile} from './import/local-names.js';

/** Every character by id, from its own file in characters/, and those opened from files (`local:<file name>`, B-22). */
export const CHARACTERS = Object.fromEntries(CHARACTER_LIST.map(character => [character.id, Object.freeze(character)]));

const MODELS = {};   // loaded skinned-body models by character id; each keeps its loaded skins by skin id (`skins`)

/** A character's baked skins as [{id, name, file}], the default first: its `skins` list, or its one `skin` file as
 * the skin `baked`, or none. */
export function skinsOf(character) {
  if (character.skins) return character.skins;
  return character.skin ? [{id: 'baked', name: 'Baked', file: character.skin}] : [];
}

/** The id of the skin a figure of this character wears: `skin` when the character has it, else the default (or null). */
export function skinFor(characterId, skin) {
  const skins = skinsOf(CHARACTERS[characterId]);
  return skins.some(entry => entry.id === skin) ? skin : skins[0]?.id ?? null;
}

/** Load each character's model (`model`: a path without .json/.bin) and its baked skins (skinsOf: image paths) by
 * `read(path, kind)`, kind 'text', 'binary' or 'image', which gives text, an ArrayBuffer or {width, height, data} (RGBA
 * rows from the top), or null when the file is missing; a character whose model is missing cannot be built, a skin
 * whose file is missing cannot be worn. A later call reads the skins still missing (files picked from disk since). */
export async function loadModels(read) {
  for (const character of CHARACTER_LIST) {
    if (!character.model) continue;
    if (!MODELS[character.id]) {
      const [json, bytes, mouth] = await Promise.all([read(character.model + '.json', 'text'), read(character.model + '.bin', 'binary'),
        read(character.model + '.mouth.json', 'text')]);   // the mouth shapes, when they are there (mouth.js)
      if (!json || !bytes) continue;
      MODELS[character.id] = {...readModel(json, bytes), ...(mouth ? {mouth: JSON.parse(mouth)} : {}), skins: {}};
    }
    const worn = MODELS[character.id].skins, missing = skinsOf(character).filter(entry => !worn[entry.id]);
    const found = await Promise.all(missing.map(entry => read(entry.file, 'image')));
    missing.forEach((entry, i) => { if (found[i]) worn[entry.id] = found[i]; });
  }
  await loadHandModel(read);   // the hand prop's model (B-26), when it is there
  await loadDevilModels(read);   // the horns' and tail's (B-30), when they are there
  await loadGenitalModel(read);   // the genital prop's model (B-29), when it is there
}

/** Add or replace a character opened from a file (B-22): its definition, and its loaded model with its skins by id. */
export function registerCharacter(character, model = null) {
  CHARACTERS[character.id] = Object.freeze(character);
  if (model) MODELS[character.id] = {...model, skins: model.skins ?? {}};
  else delete MODELS[character.id];
}

/** A scene's `local:` character whose file is not open yet: shown as the Angel's mannequin, named "(file missing)". */
function expectLocalCharacter(id) {
  if (CHARACTERS[id]) return;
  const file = localFile(id);
  registerCharacter({id, name: `${file} (file missing)`, description: `Opened from ${file}: find the file to see its body`, scale: 1,
    reference: null, prompt: '', model: id, local: true, missing: true});
}

/** Whether a character's body model has been loaded. */
export const hasModel = id => Boolean(MODELS[id]);

/** Whether a character's skin (by id) has its file loaded. */
export const hasSkin = (id, skin) => Boolean(MODELS[id]?.skins[skin]);

/** Whether a character can be built: it needs no model, its model is loaded, or it has a body of its own without one. */
export const characterReady = id => !CHARACTERS[id].model || CHARACTERS[id].modelOptional || Boolean(MODELS[id]);

/** A figure's character id: its `character`, else the plain mannequin (a version 1 file's figure: the Angel, as it was). */
export function characterFor(scene, fallback = 'mannequin') {
  if (!Object.hasOwn(scene, 'character')) return fallback;
  const {character} = scene;
  if (isLocalName(character)) expectLocalCharacter(character);
  if (typeof character !== 'string' || !Object.hasOwn(CHARACTERS, character)) {
    const names = Object.keys(CHARACTERS);
    throw new Error(`Unknown character. Choose ${names.slice(0, -1).join(', ')}, or ${names.at(-1)}.`);
  }
  return character;
}

/** A rig of a character wearing the skin `skin` (an id; absent or unknown: the default). Its body is built from the
 * loaded model when there is one; `rig.skin` names the skin chosen, worn when its file is loaded. */
export function createCharacterRig(character, skin) {
  const rig = createRig();
  rig.character = character;
  rig.skin = skinFor(character, skin);
  const {build, scale, plain} = CHARACTERS[character];
  if (!build) return plain ? plainRig(rig) : rig;
  if (!characterReady(character)) {   // B-23: the mannequin stands in until the model is fetched
    warnMissing(character);
    return plainRig(rig);
  }
  rig.actor.traverse(node => { if (node.isMesh) node.visible = false; });
  rig.markerNodes.wingL.visible = false;
  rig.markerNodes.wingR.visible = false;
  rig.actor.scale.setScalar(scale);
  const model = MODELS[character] && {...MODELS[character], skin: MODELS[character].skins[rig.skin] ?? null};   // build() reads model.skin
  const refreshBody = build(T, rig, model);
  if (!MODELS[character]) applyFit(rig, CHARACTERS[character].fit);   // the fit shapes a hand-built body; a model is its own shape
  const applyAngelPose = rig.apply;
  rig.apply = state => {
    applyAngelPose({...state, halo: false});   // the figure scales about the floor: the scene's root height is the Angel's, so feet that touch the floor on the Angel touch it on every character
    refreshBody?.(state.hands, state.mouth, state);   // B-25: the figure's grip; its mouth shape (mouth.js)
  };
  return rig;
}

const warned = new Set();
/** Say once per character that its model is missing and the mannequin stands in, with the command that fetches it. */
function warnMissing(character) {
  if (warned.has(character)) return;
  warned.add(character);
  const {name, model} = CHARACTERS[character];
  console.warn(`warning: ${name}'s model ${model}.json/.bin is missing, so a mannequin stands in; fetch it with node tools/fetch-characters.mjs`);
}

/** The Angel's body with its wings and halo taken off: the plain mannequin. */
function plainRig(rig) {
  rig.plain = true;
  for (const part of [rig.joints.wingL, rig.joints.wingR, rig.halo]) part.clear();
  rig.markerNodes.wingL.visible = false;
  rig.markerNodes.wingR.visible = false;
  return rig;
}

/** Reshape a built body by a character's `fit` ({joint: [across, depth, forward]}; a side's joints are named without
 * L or R): each skin part on those joints is scaled across (its joint's x) and in depth (z) about the bone, its offset
 * with it, then moved forward by `forward` (a real spine runs along the back, the body in front of it). The numbers
 * come from measuring the mesh against drawn views (brief 947). */
export function applyFit(rig, fit = {}) {
  for (const [name, joint] of Object.entries(rig.joints)) {
    const [across, depth, forward = 0] = fit[name.replace(/[LR]$/, '')] || [];
    if (!across) continue;
    for (const part of joint.children) {
      if (!part.isMesh || !part.visible || part.material.userData.clothing) continue;
      part.scale.x *= across; part.scale.z *= depth; part.position.x *= across; part.position.z = part.position.z * depth + forward;
    }
  }
}

const drawnOf = new WeakMap();   // geometry -> the vertices a visible triangle draws (978-R1-03)
const AREA = 1e-10;               // square metres: a triangle smaller than this at rest is collapsed and draws nothing

/** The vertices of a skinned mesh that a triangle of real area draws and that carry skin weight: a collapsed triangle's
 * corner (zero area, zero weight, left under the feet by the exporter) is no part of the body's surface (978-R1-03). */
export function drawnVertices(geometry) {
  if (drawnOf.has(geometry)) return drawnOf.get(geometry);
  const {position, skinWeight} = geometry.attributes, index = geometry.index, out = new Set();
  const first = new T.Vector3(), second = new T.Vector3(), third = new T.Vector3();
  const weighted = i => !skinWeight || [0, 1, 2, 3].some(k => skinWeight.getComponent(i, k) > 0);
  const count = index ? index.count : position.count;
  for (let t = 0; t + 2 < count; t += 3) {
    const corners = [0, 1, 2].map(k => (index ? index.getX(t + k) : t + k));
    first.fromBufferAttribute(position, corners[0]); second.fromBufferAttribute(position, corners[1]); third.fromBufferAttribute(position, corners[2]);
    if (second.sub(first).cross(third.sub(first)).length() / 2 < AREA) continue;
    for (const corner of corners) if (weighted(corner)) out.add(corner);
  }
  const list = [...out];
  drawnOf.set(geometry, list);
  return list;
}

export function characterBounds(rig) {
  rig.actor.updateMatrixWorld(true);
  if (rig.character === 'angel' || rig.plain) return new T.Box3().setFromObject(rig.actor, true);   // B-21: precise, as the gown's own box is kept from its first pose
  const bounds = new T.Box3();
  const meshBounds = new T.Box3(), corner = new T.Vector3();
  rig.actor.traverseVisible(node => {
    if (node.isSkinnedMesh) {   // the posed skin's box over the vertices it draws (978-R1-03: not a collapsed triangle's corner)
      meshBounds.makeEmpty();
      for (const i of drawnVertices(node.geometry)) meshBounds.expandByPoint(node.getVertexPosition(i, corner));
      bounds.union(meshBounds.applyMatrix4(node.matrixWorld));
    } else if (node.isMesh) {
      meshBounds.setFromBufferAttribute(node.geometry.attributes.position);
      bounds.union(meshBounds.applyMatrix4(node.matrixWorld));
    }
  });
  return bounds;
}

export function disposeCharacterRig(rig) {
  const resources = new Set();
  for (const group of [rig.actor, rig.markers]) {
    group.removeFromParent();
    group.traverse(node => {
      if (node.isMesh) {
        resources.add(node.geometry);
        for (const material of [node.material].flat()) resources.add(material);
      }
    });
  }
  for (const resource of resources) resource.dispose();
}
