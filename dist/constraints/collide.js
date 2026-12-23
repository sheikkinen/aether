// The collision check (B-20): after a solve, each figure attached to a prop is tested against the boxes of the prop's
// meshes (a cross's upright, crossbeam and footrest each have their own). Reported in `constraint_report:`, never
// solved: a body part inside the wood away from its nails is a fault for the scene's author to see.
import * as T from '../vendor/three.module.js';
import {builtOf} from './points.js';
import {spotsOf} from './attach.js';
import {JOINTS} from '../rig.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const NAIL = 0.2;       // a hand or foot fixed at a nail or rest spot may lie on the wood within this, metres
const SAMPLES = 4000;   // body vertices tested, at most
const CLEAR = 0.005;    // deeper than this into a box is a touch, metres
const TOUCH = 0.02;     // deeper than this is inside the wood (B-18's 2 cm tolerance)

/** A body's vertices in the world, every few taken: the skin's (as posed), else every shape mesh's. */
export function bodyVertices(rig) {
  rig.actor.updateMatrixWorld(true);
  const meshes = [];
  rig.actor.traverse(node => { if (node.isMesh && node.visible && node.geometry?.attributes?.position) meshes.push(node); });
  const total = meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0), step = Math.max(1, Math.ceil(total / SAMPLES)), out = [];
  for (const mesh of meshes) {
    const count = mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i += step) out.push((mesh.isSkinnedMesh ? mesh.getVertexPosition(i, V()) : V().fromBufferAttribute(mesh.geometry.attributes.position, i)).applyMatrix4(mesh.matrixWorld));
  }
  return out;
}

/** How deep a world point is inside a mesh's own box (oriented with the mesh), metres (0 outside). */
function depthIn({box, toLocal, scale}, world) {
  const p = world.clone().applyMatrix4(toLocal);
  if (!box.containsPoint(p)) return 0;
  return scale * Math.min(p.x - box.min.x, box.max.x - p.x, p.y - box.min.y, box.max.y - p.y, p.z - box.min.z, box.max.z - p.z);
}

/** The boxes of a prop's meshes, each in its mesh's own frame, so a turned prop's boxes turn with it (B-21: world-axis
 * boxes of a turned beam grew around the body and reported a false collision). */
function meshBoxes(prop) {
  prop.actor.updateMatrixWorld(true);
  return prop.meshes.map(mesh => {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    return {box: mesh.geometry.boundingBox, toLocal: mesh.matrixWorld.clone().invert(), scale: mesh.matrixWorld.getMaxScaleOnAxis()};
  });
}

/** The joint of a figure nearest a world point. */
function nearestJoint(rig, p) {
  return JOINTS.map(([id]) => [id, rig.joints[id]?.getWorldPosition(V()).distanceTo(p) ?? Infinity]).sort((a, b) => a[1] - b[1])[0][0];
}

/** One line per figure and prop it is attached to: clear, or how deep the body goes into the wood and where. */
export function collisionLines(world, list) {
  const pairs = new Map();
  for (const c of list.filter(each => each.kind === 'attach' && each.to.kind === 'prop')) {
    const key = `${c.parts[0].index}:${c.to.index}`;
    if (!pairs.has(key)) pairs.set(key, {figure: c.parts[0].index, prop: c.to.index, spots: []});
    pairs.get(key).spots.push(...spotsOf(world, c));
  }
  return [...pairs.values()].map(({figure, prop, spots}) => {
    const rig = builtOf(world, {kind: 'figure', index: figure}), boxes = meshBoxes(builtOf(world, {kind: 'prop', index: prop}));
    let worst = {depth: 0, at: null};
    for (const p of bodyVertices(rig)) {
      if (spots.some(spot => spot.distanceTo(p) < NAIL)) continue;
      const depth = Math.max(...boxes.map(box => depthIn(box, p)));
      if (depth > worst.depth) worst = {depth, at: p};
    }
    const who = `${world.state.figures[figure].name} and ${world.state.props[prop].model}`;
    const cm = (worst.depth * 100).toFixed(1);
    if (worst.depth < CLEAR) return `collision: ${who}: clear`;
    if (worst.depth <= TOUCH) return `collision: ${who}: touches the prop near ${nearestJoint(rig, worst.at)} (${cm} cm)`;
    return `collision: ${who}: the body is ${cm} cm inside the prop near ${nearestJoint(rig, worst.at)}`;
  });
}
