// Props (brief 947 follow-up, 2026-12-21): things a figure carries on one of its joints, so they follow the pose.
// A figure lists them as `props: [{prop, joint, offset, turn, scale}]`; joint, offset, turn and scale fall back to the
// prop's own. Offsets are metres and turns degrees in the joint's frame, at the Angel's size: a bigger character's
// props grow with it. A skinned body's bones sit apart from the rig's joints (they copy only the turns), so a prop
// stands on the body's own bone (`rig.keypoint`), turned as the joint is. Each prop is built from three.js shapes,
// like the Angel; the hand (hand-prop.js) and the horns and tail (devil-props.js) are models.
import * as T from './vendor/three.module.js';
import {JOINTS} from './rig.js';
import {addWingFeathers, bodyWingRoot} from './wings.js';
import {buildHand, handMaterial, hideOwnHand, poseHand} from './hand-prop.js';
import {devilPiece, poseDevilPiece, readDevilFields} from './devil-props.js';
import {GENITAL_POSE_WORDS, buildGenitals, poseGenitals, removeGenitals} from './genital-prop.js';

const shade = (color, metalness = 0, roughness = 0.6) => new T.MeshStandardMaterial({color, metalness, roughness});
const GOLD = shade(0xcab17c, 0.55, 0.42), STEEL = shade(0xb7c2cc, 0.8, 0.25), BRONZE = shade(0x9a7440, 0.6, 0.4),
  LEATHER = shade(0x4a3121, 0, 0.85);

/** Add a shape to a prop's group at x, y, z. */
function part(group, geometry, material, [x, y, z] = [0, 0, 0]) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

/** The Angel's broken halo: two arcs of one ring, standing behind the crown. */
function buildHalo() {
  const group = new T.Group();
  for (const [start, length] of [[0.13, 2.77], [3.23, 2.68]]) part(group, new T.TorusGeometry(0.164, 0.011, 10, 64, length), GOLD).rotation.z = start;
  return group;
}

/** A broadsword's blade outline from the guard (y = 0) to the point: broad at the guard, narrowing a little, then
 * meeting in a point over its last 17 cm. */
function bladeShape(length = 0.62, base = 0.1, shoulder = 0.08, pointLength = 0.17) {
  const shape = new T.Shape();
  shape.moveTo(-base / 2, 0);
  shape.lineTo(-shoulder / 2, length - pointLength);
  shape.lineTo(0, length);
  shape.lineTo(shoulder / 2, length - pointLength);
  shape.lineTo(base / 2, 0);
  shape.closePath();
  return shape;
}

/** A straight broadsword along +y from the grip: a round pommel, a leather grip, a cross-guard and a tapered blade. */
function buildSword() {
  const group = new T.Group();
  part(group, new T.SphereGeometry(0.045, 16, 12), BRONZE, [0, -0.13, 0]);
  part(group, new T.CylinderGeometry(0.018, 0.02, 0.19, 16), LEATHER, [0, 0, 0]);
  part(group, new T.BoxGeometry(0.26, 0.035, 0.05), BRONZE, [0, 0.105, 0]);
  const blade = new T.ExtrudeGeometry(bladeShape(), {depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1});
  blade.translate(0, 0, -0.003);
  part(group, blade, STEEL, [0, 0.12, 0]);
  return group;
}

/** A long straight knife along +y from the grip: a plain dark grip and one rigid single-edged blade, no guard and no
 * pommel, about three feet in all (a hillman's knife, the Khyber kind); an image model copies a sword's guard and
 * pommel from the render, so a knife is a knife here. */
function buildKnife() {
  const group = new T.Group();
  part(group, new T.CylinderGeometry(0.017, 0.019, 0.16, 16), LEATHER, [0, 0, 0]);
  const shape = new T.Shape();
  shape.moveTo(-0.022, 0);
  shape.lineTo(-0.022, 0.62);
  shape.lineTo(0, 0.76);
  shape.lineTo(0.014, 0.62);
  shape.lineTo(0.018, 0);
  shape.closePath();
  const blade = new T.ExtrudeGeometry(shape, {depth: 0.004, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 1});
  blade.translate(0, 0, -0.002);
  part(group, blade, STEEL, [0, 0.08, 0]);
  return group;
}

/** The props there are: how each is built and where it sits unless the scene says otherwise. */
export const PROPS = {
  halo: {name: 'Halo', build: buildHalo, joint: 'head', offset: [0, 0.13, -0.11], turn: [0, 0, 0], scale: 1},
  sword: {name: 'Sword', build: buildSword, joint: 'wristR', offset: [0, -0.07, 0.01], turn: [150, 0, 0], scale: 1},
  knife: {name: 'Knife', build: buildKnife, joint: 'wristR', offset: [0, -0.07, 0.01], turn: [150, 0, 0], scale: 1},
  // A pair, one wing on each wing joint, posed by those joints; the roots find the body's back (wings.js), and an
  // offset moves both (x mirrored), in the chest's frame.
  wings: {name: 'Wings', build: side => addWingFeathers(new T.Group(), side), joint: 'chest', offset: [0, 0, 0], turn: [0, 0, 0], scale: 1,
    pieces: [{joint: 'wingL', side: 1}, {joint: 'wingR', side: -1}]},
  // A second pair of arms: not built here but the skinned body's own arms copied onto their own joints
  // (second-arms.js); the prop shows them. It takes no joint, offset, turn or scale.
  arms: {name: 'Second arms', limb: true},
  // A hand with fingers on a wrist (B-26, hand-prop.js): a model, not shapes; it replaces the figure's own hand and
  // takes its grip. It takes a wrist joint and a scale only.
  hand: {name: 'Hand', joint: 'wristR', offset: [0, 0, 0], turn: [0, 0, 0], scale: 1, hand: true},
  // Devil props (B-30, devil-props.js): models placed on the body's own surface; a shape word, a tail's tip, a colour
  // and a scale, no offset or turn.
  horns: {name: 'Horns', joint: 'head', scale: 1, devil: true},
  tail: {name: 'Tail', joint: 'root', scale: 1, devil: true},
  // A penis and scrotum with bones of their own on the pelvis (B-29, genital-prop.js): a model; it hides the body's own
  // genitals when its model marks them, wears the body's skin, and its shaft takes a word (`pose`). It takes the root
  // joint, an offset, a scale and a pose.
  genitals: {name: 'Genitals', joint: 'root', offset: [0, 0, 0], turn: [0, 0, 0], scale: 1, genitals: true},
};

/** Whether a figure wears a second pair of arms (the arms prop) and so has their joints to pose. */
export const wearsArms = figure => (figure.props ?? []).some(given => given.prop === 'arms');

/** Whether a figure has wings to pose: the Angel's own, or the wings prop. */
export const wearsWings = figure => figure.character === 'angel' || (figure.props ?? []).some(given => given.prop === 'wings');

export const MAX_PROPS = 8;
const JOINT_IDS = new Set(JOINTS.map(([id]) => id));
const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const triple = (value, limit) => Array.isArray(value) && value.length === 3 && value.every(n => number(n, -limit, limit));

/** The fields a prop's kind refuses: arms take none, wings no joint or turn, a hand only a wrist and a scale. */
function checkKindFields(raw, what) {
  const own = PROPS[raw.prop];
  if (own.limb && ['joint', 'offset', 'turn', 'scale'].some(key => raw[key] !== undefined)) throw Error(`${what}: arms take no joint, offset, turn or scale (pose the second arm joints)`);
  if (own.pieces && (raw.joint !== undefined || raw.turn !== undefined)) throw Error(`${what}: ${raw.prop} take no joint or turn (pose the wing joints)`);
  if (own.hand && (raw.offset !== undefined || raw.turn !== undefined || (raw.joint !== undefined && !/^wrist2?[LR]$/.test(raw.joint)))) {
    throw Error(`${what}: a hand takes a wrist joint (wristL, wristR, wrist2L, wrist2R) and a scale only`);
  }
  if (own.genitals && (raw.turn !== undefined || (raw.joint !== undefined && raw.joint !== 'root'))) throw Error(`${what}: genitals take the root joint, an offset, a scale and a pose only`);
  if (raw.pose !== undefined && !own.genitals) throw Error(`${what}: only genitals take a pose`);
  if (raw.pose !== undefined && !GENITAL_POSE_WORDS.includes(raw.pose)) throw Error(`${what}: pose must be one of ${GENITAL_POSE_WORDS.join(', ')}`);
}

/** Check a figure's prop list (absent stays absent) and return it with only the fields it gave. */
export function readProps(props, who) {
  if (props === undefined) return undefined;
  if (!Array.isArray(props) || props.length > MAX_PROPS) throw Error(`${who}: props must be a list of at most ${MAX_PROPS}`);
  return props.map((raw, i) => {
    const what = `${who}, prop ${i + 1}`;
    if (!raw || !Object.hasOwn(PROPS, raw.prop)) throw Error(`${what}: prop must be one of ${Object.keys(PROPS).join(', ')}`);
    const prop = {prop: raw.prop};
    checkKindFields(raw, what);
    if (PROPS[raw.prop].devil) readDevilFields(raw, prop, what);
    else if (['shape', 'tip', 'color'].some(key => raw[key] !== undefined)) throw Error(`${what}: shape, tip and color are the horns' and tail's`);
    if (raw.joint !== undefined) { if (!JOINT_IDS.has(raw.joint)) throw Error(`${what}: unknown joint ${raw.joint}`); prop.joint = raw.joint; }
    if (raw.offset !== undefined) { if (!triple(raw.offset, 2)) throw Error(`${what}: offset must be [x, y, z] within 2 m`); prop.offset = raw.offset.slice(); }
    if (raw.turn !== undefined) { if (!triple(raw.turn, 180)) throw Error(`${what}: turn must be [x, y, z] degrees within 180`); prop.turn = raw.turn.slice(); }
    if (raw.scale !== undefined) { if (!number(raw.scale, 0.1, 5)) throw Error(`${what}: scale must be 0.1 to 5`); prop.scale = raw.scale; }
    if (raw.pose !== undefined) prop.pose = raw.pose;
    return prop;
  });
}

/** Build a figure's props into its rig, replacing the ones it carried; an unchanged list is left as it is. */
function buildProps(rig, props) {
  const key = JSON.stringify(props);
  if (rig.propsKey === key) return;
  for (const piece of rig.propNodes ?? []) {
    piece.node.removeFromParent();
    piece.node.traverse(child => child.geometry?.dispose());
    if (piece.hand) hideOwnHand(rig, piece.joint, false);
    if (piece.genitals) removeGenitals(rig, piece);
  }
  if (rig.secondArms) rig.secondArms.visible = props.some(given => PROPS[given.prop].limb);
  rig.propNodes = props.filter(given => !PROPS[given.prop].limb).flatMap(given => {
    if (PROPS[given.prop].hand) return handPiece(rig, given);
    if (PROPS[given.prop].devil) return devilPiece(rig, given);
    if (PROPS[given.prop].genitals) return genitalPiece(rig, given);
    const own = PROPS[given.prop], offset = new T.Vector3(...(given.offset ?? own.offset)), scale = given.scale ?? own.scale;
    const turn = new T.Quaternion().setFromEuler(new T.Euler(...(given.turn ?? own.turn).map(T.MathUtils.degToRad), 'XYZ'));
    return (own.pieces ?? [{joint: given.joint ?? own.joint}]).map(({joint, side}) => {
      const node = own.build(side);
      node.name = own.name;
      node.matrixAutoUpdate = false;
      rig.actor.add(node);
      return {node, joint, side, offset: side ? offset.clone().setX(offset.x * side) : offset, turn, scale};
    });
  });
  rig.bodyFingerHands ??= rig.fingerHands ?? [];
  rig.fingerHands = [...new Set([...rig.bodyFingerHands, ...rig.propNodes.flatMap(piece => piece.hand?.chain ? [piece.side] : [])])];
  rig.overlapSamples = null;   // the hands changed the surface (constraints/overlap.js)
  rig.propsKey = key;
}

let warnedGenitals = false;
/** A genital prop's piece on the pelvis; none, with one warning, when the model is not loaded. */
function genitalPiece(rig, given) {
  const built = buildGenitals(rig);
  if (!built) {
    if (!warnedGenitals) console.warn('warning: the genital prop needs models/genitals.json and genitals.bin (node tools/cut-genitals.mjs); it is skipped');
    warnedGenitals = true;
    return [];
  }
  built.node.name = PROPS.genitals.name;
  built.node.matrixAutoUpdate = false;
  rig.actor.add(built.node);
  return [{...built, genitals: {scale: given.scale ?? 1, offset: given.offset ?? [0, 0, 0], pose: given.pose ?? 'hang'}}];
}

let warnedHand = false;
/** A hand prop's piece on its wrist, its own hand hidden; none, with one warning, when the model is not loaded. */
function handPiece(rig, given) {
  const joint = given.joint ?? PROPS.hand.joint, built = buildHand(rig, joint, handMaterial(rig, joint));
  if (!built) {
    if (!warnedHand) console.warn('warning: the hand prop needs models/hand.json and hand.bin (node tools/fetch-characters.mjs); it is skipped');
    warnedHand = true;
    return [];
  }
  built.node.name = PROPS.hand.name;
  built.node.matrixAutoUpdate = false;
  rig.actor.add(built.node);
  hideOwnHand(rig, joint, true);
  return [{...built, scale: given.scale ?? 1}];
}

/** Where a prop piece stands in the world: a wing on the body's back, else its joint's bone or the joint itself. */
function propAnchor(rig, joint, side) {
  if (!rig.keypoint) return rig.joints[joint].getWorldPosition(new T.Vector3());
  if (!side) return rig.keypoint(joint);
  const [x, y, z] = bodyWingRoot(rig), chest = rig.joints.chest;
  const size = chest.getWorldScale(new T.Vector3()).x;
  return rig.keypoint('chest').add(new T.Vector3(x * side, y, z).multiplyScalar(size).applyQuaternion(chest.getWorldQuaternion(new T.Quaternion())));
}

/** Hang a figure's props where their joints are now: on the body's own bone when it has one, else on the joint; a
 * hand prop takes the figure's grip (`hands`). */
export function attachProps(rig, props = [], hands = null) {
  buildProps(rig, props);
  if (!rig.propNodes.length) return;
  rig.actor.updateMatrixWorld(true);
  const toActor = rig.actor.matrixWorld.clone().invert();
  for (const piece of rig.propNodes) {
    const {node, joint, side, offset, turn, scale} = piece;
    if (piece.hand) { poseHand(rig, piece, hands, scale, toActor); continue; }
    if (piece.devil) { poseDevilPiece(rig, piece, toActor); continue; }
    if (piece.genitals) { poseGenitals(rig, piece, piece.genitals, toActor); continue; }
    const bone = rig.joints[joint], size = bone.getWorldScale(new T.Vector3()).x, facing = bone.getWorldQuaternion(new T.Quaternion());
    const frame = side ? rig.joints.chest.getWorldQuaternion(new T.Quaternion()) : facing;   // a wing's offset is in the chest's frame
    const at = propAnchor(rig, joint, side).add(offset.clone().multiplyScalar(size).applyQuaternion(frame));
    const fit = side && rig.keypoint ? rig.wingFit : 1;   // wings sized to the body's shoulders (wings.js)
    const world = new T.Matrix4().compose(at, facing.multiply(turn), new T.Vector3().setScalar(size * scale * fit));
    node.matrix.copy(toActor.clone().multiply(world));
    node.updateMatrixWorld(true);
  }
}
