// Characters from the user's disk (B-22): New character… takes a rigged, skinned .glb or .gltf (MakeHuman/MPFB, Mixamo,
// Daz Genesis or SMPL skeleton), finds its skeleton by the bone maps and adds it to the character menu under its file's
// name, `local:<file name>` in the scene, with no code. Its base-colour picture is its textured look. Nothing is uploaded.
import * as T from './vendor/three.module.js';
import {CHARACTERS, registerCharacter} from './characters.js';
import {createRig} from './rig.js';
import {readGltf} from './import/gltf.js';
import {characterFromGltf} from './import/character-file.js';
import {localName, localStem} from './import/local-names.js';
import {baseColourImage} from './scene-props.js';
import {bakedMaterial, makeSkinnedBody} from './skinned.js';

const OWN_SKIN = 'own';

/** A picture in a browser as {width, height, data} (RGBA rows from the top), or null where the page cannot decode it. */
export async function pixelsInBrowser(bytes, mimeType) {
  if (typeof createImageBitmap !== 'function') return null;
  const bitmap = await createImageBitmap(new Blob([bytes], {type: mimeType}));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

/** The Angel's leg, hip to ankle, against which a body's own leg gives its size. */
function angelLeg() {
  const rig = createRig();
  rig.actor.updateMatrixWorld(true);
  const at = id => rig.joints[id].getWorldPosition(new T.Vector3());
  return at('hipL').distanceTo(at('ankleL'));
}

/** The figure's size against the Angel: its leg in metres (a file in centimetres is read as such), kept to 0.6–1.4. */
export function sizeAgainstAngel(legLength) {
  const metres = legLength > 10 ? legLength / 100 : legLength;
  return Math.min(1.4, Math.max(0.6, Math.round(metres / angelLeg() * 1000) / 1000));
}

/** Build the body on a rig: the skinned model, wearing its own picture in the textured look. */
function buildOwnBody(THREE, rig, model) {
  if (model.skin) rig.bakedMaterial = bakedMaterial(THREE, model.skin);
  return makeSkinnedBody(THREE, rig, model, new THREE.MeshStandardMaterial({color: 0xc4a084, roughness: 0.8}));
}

/** Open a character file (its name and bytes); decode(bytes, mimeType) gives a picture's pixels. Gives its `local:` id;
 * throws a plain message when the skeleton matches no bone map (naming the missing bones). */
export async function addCharacterFile(fileName, bytes, decode = pixelsInBrowser) {
  const id = localName(fileName);
  let file;
  try { file = await readGltf(new Uint8Array(bytes)); }
  catch (error) { throw Error(`${fileName}: ${error.message}`); }
  const made = characterFromGltf(file, fileName);
  const image = baseColourImage(file, file.json.materials?.[made.material]);
  const picture = image ? await decode(image.bytes, image.mimeType) : null;
  registerCharacter({id, name: localStem(id), description: `From ${fileName} (${made.profile} skeleton` + (made.loosePoints ? `; ${made.loosePoints} point${made.loosePoints === 1 ? '' : 's'} held by no bone stay with the pelvis` : '') + ')', scale: sizeAgainstAngel(made.legLength),
    reference: null, prompt: '', model: id, local: true, skins: picture ? [{id: OWN_SKIN, name: 'Own', file: id}] : [], build: buildOwnBody},
  {...made.model, skins: picture ? {[OWN_SKIN]: picture} : {}});
  return id;
}

/** The `local:` characters of a scene whose files are not open yet. */
export const missingCharacters = state => [...new Set(state.figures.map(figure => figure.character))].filter(id => CHARACTERS[id]?.missing);
