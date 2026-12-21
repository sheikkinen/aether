// Props (brief 947 follow-up, 2026-12-21): things a figure carries on one of its joints, so they follow the pose.
// A figure lists them as `props: [{prop, joint, offset, turn, scale}]`; joint, offset, turn and scale fall back to the
// prop's own. Offsets are metres and turns degrees in the joint's frame, at the Angel's size: a bigger character's
// props grow with it. A skinned body's bones sit apart from the rig's joints (they copy only the turns), so a prop
// stands on the body's own bone (`rig.keypoint`), turned as the joint is. Each prop is built from three.js shapes,
// like the Angel; none comes from a model file.
import * as T from './vendor/three.module.js';
import {JOINTS} from './rig.js';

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

/** A straight broadsword along +y from the grip: pommel, grip, cross-guard, blade with a point. */
function buildSword() {
  const group = new T.Group();
  part(group, new T.SphereGeometry(0.022, 16, 12), BRONZE, [0, -0.11, 0]);
  part(group, new T.CylinderGeometry(0.016, 0.018, 0.18, 16), LEATHER, [0, 0, 0]);
  part(group, new T.BoxGeometry(0.2, 0.025, 0.035), BRONZE, [0, 0.1, 0]);
  part(group, new T.BoxGeometry(0.05, 0.72, 0.008), STEEL, [0, 0.47, 0]);
  const point = part(group, new T.CylinderGeometry(0, 0.035, 0.1, 4, 1), STEEL, [0, 0.88, 0]);
  point.scale.set(1, 1, 0.16);
  point.rotation.y = Math.PI / 4;
  return group;
}

/** The props there are: how each is built and where it sits unless the scene says otherwise. */
export const PROPS = {
  halo: {name: 'Halo', build: buildHalo, joint: 'head', offset: [0, 0.19, -0.04], turn: [0, 0, 0], scale: 1},
  sword: {name: 'Sword', build: buildSword, joint: 'wristR', offset: [0, -0.07, 0.01], turn: [90, 0, 0], scale: 1},
};

export const MAX_PROPS = 8;
const JOINT_IDS = new Set(JOINTS.map(([id]) => id));
const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const triple = (value, limit) => Array.isArray(value) && value.length === 3 && value.every(n => number(n, -limit, limit));

/** Check a figure's prop list (absent stays absent) and return it with only the fields it gave. */
export function readProps(props, who) {
  if (props === undefined) return undefined;
  if (!Array.isArray(props) || props.length > MAX_PROPS) throw Error(`${who}: props must be a list of at most ${MAX_PROPS}`);
  return props.map((raw, i) => {
    const what = `${who}, prop ${i + 1}`;
    if (!raw || !Object.hasOwn(PROPS, raw.prop)) throw Error(`${what}: prop must be one of ${Object.keys(PROPS).join(', ')}`);
    const prop = {prop: raw.prop};
    if (raw.joint !== undefined) { if (!JOINT_IDS.has(raw.joint)) throw Error(`${what}: unknown joint ${raw.joint}`); prop.joint = raw.joint; }
    if (raw.offset !== undefined) { if (!triple(raw.offset, 2)) throw Error(`${what}: offset must be [x, y, z] within 2 m`); prop.offset = raw.offset.slice(); }
    if (raw.turn !== undefined) { if (!triple(raw.turn, 180)) throw Error(`${what}: turn must be [x, y, z] degrees within 180`); prop.turn = raw.turn.slice(); }
    if (raw.scale !== undefined) { if (!number(raw.scale, 0.1, 5)) throw Error(`${what}: scale must be 0.1 to 5`); prop.scale = raw.scale; }
    return prop;
  });
}

/** Build a figure's props into its rig, replacing the ones it carried; an unchanged list is left as it is. */
function buildProps(rig, props) {
  const key = JSON.stringify(props);
  if (rig.propsKey === key) return;
  for (const {node} of rig.propNodes ?? []) {
    node.removeFromParent();
    node.traverse(child => child.geometry?.dispose());
  }
  rig.propNodes = props.map(given => {
    const own = PROPS[given.prop], node = own.build();
    node.name = own.name;
    node.matrixAutoUpdate = false;
    rig.actor.add(node);
    const turn = new T.Quaternion().setFromEuler(new T.Euler(...(given.turn ?? own.turn).map(T.MathUtils.degToRad), 'XYZ'));
    return {node, joint: given.joint ?? own.joint, offset: new T.Vector3(...(given.offset ?? own.offset)), turn, scale: given.scale ?? own.scale};
  });
  rig.propsKey = key;
}

/** Hang a figure's props where their joints are now: on the body's own bone when it has one, else on the joint. */
export function attachProps(rig, props = []) {
  buildProps(rig, props);
  if (!rig.propNodes.length) return;
  rig.actor.updateMatrixWorld(true);
  const toActor = rig.actor.matrixWorld.clone().invert();
  for (const {node, joint, offset, turn, scale} of rig.propNodes) {
    const bone = rig.joints[joint], size = bone.getWorldScale(new T.Vector3()).x, facing = bone.getWorldQuaternion(new T.Quaternion());
    const anchor = rig.keypoint ? rig.keypoint(joint) : bone.getWorldPosition(new T.Vector3());
    const at = anchor.add(offset.clone().multiplyScalar(size).applyQuaternion(facing));
    const world = new T.Matrix4().compose(at, facing.multiply(turn), new T.Vector3().setScalar(size * scale));
    node.matrix.copy(toActor.clone().multiply(world));
    node.updateMatrixWorld(true);
  }
}
