// The female centaur (B-39): the Hyborian woman's body (a rigged MakeHuman body, CC0) from the hips up, on one of the
// existing horses (Quaternius, CC0) with its neck and head folded away. Two animations play at once: the figure's
// `horse: {clip, time}` poses the horse by its own clips (Idle, Walk, Gallop, ...) and joints, and the figure's own
// joints, pose words and `motion:` pose the woman, whose hips ride where the horse's neck began and rise, fall and
// pitch with its gait. The horse turns with the figure's root, and the figure's root height lifts the whole creature, so
// on_ground stands it on its hooves. Needs the Hyborian woman's model and the horse's file; nothing of its own.
import * as T from '../vendor/three.module.js';
import {animalReady, createAnimal, placeAnimal, restClip} from '../animals.js';
import {bakedMaterial, makeSkinnedBody} from '../skinned.js';
import {skinsFor} from './hyborian.js';
import {boneHead, withoutLegs} from './lower-body.js';

export const HORSES = ['horse', 'horse-white'];
const STAND_ROOT = 0.99;      // the root's height on a figure standing at rest (Angel units): the horse on the floor
const HIP_CUT = -0.03;         // metres below the hips' joints where the woman's body ends, inside the base of the horse's neck
const SEAT = [0, 0.06, 0.04];  // the woman's root above the base of the horse's neck, metres in the horse's frame (ledger #348: "sit higher")
const COAT = [0.22, 0];        // metres above the hips' joints where her skin starts to turn to the horse's coat, and where it is all coat
const FOLDED = 1e-3;          // the horse's upper neck scaled to this: it and the head fold away, and the neck's thick base
                              // rises into her waist as the horse's shoulders (ledger #348: "one bone structure")
const PITCH_SHARE = 1;        // how much of the horse's chest pitch the woman takes

/** The horse a figure's `horse:` names, else the brown one. */
export const horseOf = figure => HORSES.includes(figure?.horse?.model) ? figure.horse.model : 'horse';

/** The horse's pose for a figure: its clip at a moment and joint turns, the rest clip at 0 when none is given. */
export function horseEntry(id, horse) {
  return {model: id, clip: horse?.clip ?? restClip(id), time: horse?.time ?? 0, position: [0, 0, 0], turn: 0, size: 1,
    ...(horse?.joints ? {joints: horse.joints} : {})};
}

/** A node of a built animal by bone name. */
const boneNode = (animal, name) => animal.nodes.find(node => node.name === name);

/** The horse's chest turn in the holder's frame, now. */
function chestTurn(horse, holder) {
  const chest = boneNode(horse, 'Torso3') ?? boneNode(horse, 'Torso2');
  return holder.getWorldQuaternion(new T.Quaternion()).invert().multiply(chest.getWorldQuaternion(new T.Quaternion()));
}

/** A built horse inside the figure: wearing its own colours under every look, its size its own whatever the figure's. */
function addHorse(rig, id) {
  const horse = createAnimal(id), holder = new T.Group();
  holder.name = 'Centaur horse';
  for (const mesh of horse.meshes) mesh.material.userData.ownColour = true;
  holder.add(horse.actor);
  rig.actor.add(holder);
  holder.scale.setScalar(1 / rig.actor.scale.x);
  placeAnimal(horse, horseEntry(id));
  const main = horse.meshes[0].material.color.clone().convertLinearToSRGB();   // the coat: the file's first material, Main
  return {horse, holder, rest: chestTurn(horse, holder), coat: [main.r * 255, main.g * 255, main.b * 255]};
}

const warned = new Set();
/** The figure's horse, built on first use and built again when the scene names the other one; null (said once) when
 * its file is missing. */
function horseFor(rig, id) {
  if (rig.centaur?.id === id) return rig.centaur;
  if (!animalReady(id)) {
    if (!warned.has(id)) console.warn(`warning: the centaur's horse (models/animals/${id}.glb) is missing, so she shows as a woman without legs; fetch it with node tools/fetch-animals.mjs`);
    warned.add(id);
    return null;
  }
  if (rig.centaur) {
    rig.centaur.holder.removeFromParent();
    for (const mesh of rig.centaur.horse.meshes) { mesh.geometry.dispose(); mesh.material.dispose(); }
  }
  return rig.centaur = {...addHorse(rig, id), id};
}

/** The figure's root yaw (about the vertical), as a turn. */
function yawOf(root) {
  const euler = new T.Euler().setFromQuaternion(root.quaternion, 'YXZ');
  return new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), euler.y);
}

/** Pose the horse from the figure's `horse:` and seat the woman's root on it: moved to the seat, turned as the figure's
 * root turns about the vertical and pitched with the horse's chest; the root's own lean and roll (a runner's) are not
 * hers, her spine and chest bend as posed. */
export function seatOnHorse(rig, centaur, state) {
  const {horse, holder, rest, id} = centaur, root = rig.joints.root;
  placeAnimal(horse, horseEntry(id, state.horse));
  holder.position.set(0, (state.rootY ?? STAND_ROOT) - STAND_ROOT, 0);
  holder.quaternion.copy(yawOf(root));
  const neck = boneNode(horse, 'Neck1');
  (neck.children.find(child => child.isBone || child.isObject3D) ?? neck).scale.setScalar(FOLDED);   // Neck2 on the horse
  rig.actor.updateMatrixWorld(true);
  const seat = holder.worldToLocal(neck.getWorldPosition(new T.Vector3())).add(new T.Vector3(...SEAT).multiplyScalar(1 / holder.scale.x));
  const target = holder.localToWorld(seat), parent = root.parent;
  root.position.add(parent.worldToLocal(target.clone()).sub(parent.worldToLocal(root.getWorldPosition(new T.Vector3()))));
  const pitch = new T.Quaternion().slerp(chestTurn(horse, holder).multiply(rest.clone().invert()), PITCH_SHARE);
  const turned = holder.getWorldQuaternion(new T.Quaternion()).multiply(pitch);   // the root is the horse's chest: its turn, the horse's pitch
  root.quaternion.copy(parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(turned));
  rig.actor.updateMatrixWorld(true);
}

/** Each point's share of the horse's coat colour: none above the waist, all of it on the hips, smooth between. */
export function coatShares(model, hips) {
  const [top, full] = COAT.map(metres => hips + metres), position = model.arrays.position, shares = new Float32Array(position.length / 3);
  for (let i = 0; i < shares.length; i++) {
    const t = Math.min(1, Math.max(0, (top - position[i * 3 + 1]) / (top - full)));
    shares[i] = t * t * (3 - 2 * t);
  }
  return shares;
}

/** The baked skin painted toward the horse's coat by each point's share, so hips and horse read as one body. */
function coatedSkin(material, rig, shares) {
  const paint = material.userData.paint;
  material.userData.paint = (geometry, corners, weights, pixels, j, mesh, camera, light = [1, 1, 1]) => {
    paint(geometry, corners, weights, pixels, j, mesh, camera, light);
    const coat = rig.centaur?.coat;
    if (!coat || corners.some(corner => corner >= shares.length)) return;
    const share = corners.reduce((sum, corner, c) => sum + shares[corner] * weights[c], 0);
    for (let k = 0; k < 3; k++) pixels[j + k] += (Math.min(255, coat[k] * light[k]) - pixels[j + k]) * share;
  };
  return material;
}

/** The centaur's body on a rig: the woman from the hips up, the horse below; its pose function poses both. */
function makeCentaurBody(THREE, rig, model) {
  const hips = (boneHead(model, 'Thigh.L')[1] + boneHead(model, 'Thigh.R')[1]) / 2;
  if (model.skin) rig.bakedMaterial = coatedSkin(bakedMaterial(THREE, model.skin), rig, coatShares(model, hips));
  const refresh = makeSkinnedBody(THREE, rig, withoutLegs(model, hips + HIP_CUT), new THREE.MeshStandardMaterial({color: 0xc4a084, roughness: 0.8}));
  rig.poseHidden = new Set([9, 10, 12, 13]);   // the OpenPose knees and ankles: the horse's legs are not a human's
  return function poseCentaur(hands, mouth, state = {}) {
    const centaur = horseFor(rig, horseOf(state));
    if (centaur) seatOnHorse(rig, centaur, state);
    return refresh(hands, mouth);
  };
}

/** The female centaur: the Hyborian woman's upper body on a horse. */
export const CHARACTER = {
  id: 'centaur',
  name: 'Female centaur',
  description: 'Skinned woman from the hips up on a horse: horse clips below, human poses and motions above',
  scale: 1.5,                        // the woman 1.5 times her own size, to match the horse (operator, ledger #348: "1.5 looks balanced")
  heights: [1.8, 3],                 // her crown above the floor, on the horse
  reference: null,
  model: 'models/hyborian-woman',
  skins: skinsFor('hyborian-woman'),
  animalOf: horseOf,                 // the animal file a figure needs (scene-files.js)
  prompt: 'A female centaur: a young woman with long dark hair from the hips up, joined at the chest to a brown horse\'s body.',
  build: makeCentaurBody,
};
