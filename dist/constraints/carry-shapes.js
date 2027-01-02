// The carry's words as data (B-32): for each `how`, the carried figure's pose (joint turns in degrees, its own frame),
// the two points whose line is laid along the carrier, which way that line and the carried figure's front run in the
// carrier's frame, where the first point goes, which parts rest on which of the carrier's, where the carrier's hands
// hold, and where the carried figure's arm goes. Made here (B-31: no outside pose data), CC0 with the rest of Aether.
import * as T from '../vendor/three.module.js';
import {TRUNK} from './overlap.js';
import {builtOf, jointPoint} from './points.js';
import {ownWay, trunkAxis} from './pair-place.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** The carried figure's own left and front in the world, from its pelvis. */
function carriedAxes(world, ref) {
  const turn = builtOf(world, ref).joints.root.getWorldQuaternion(new T.Quaternion());
  return {left: V(1, 0, 0).applyQuaternion(turn), front: V(0, 0, 1).applyQuaternion(turn)};
}

/** A point in front of a carrier: from its spine joint, `left` toward its left, `front` forward, `up` up (metres). */
const carrierSpot = (world, a, axes, left, front, up) => jointPoint(builtOf(world, a), 'spine').addScaledVector(axes.left, left).addScaledVector(axes.front, front).addScaledVector(axes.up, up);

/** A point along a figure's forearm, most of the way to the wrist: where a carried body rests on it. */
const forearm = (world, a, side) => jointPoint(builtOf(world, a), 'elbow' + side).lerp(jointPoint(builtOf(world, a), 'wrist' + side), 0.6);

/** A point on a limb's axis, a share of the way from one joint to the next. */
const limbAxis = (world, ref, from, to, share) => jointPoint(builtOf(world, ref), from).lerp(jointPoint(builtOf(world, ref), to), share);

/** The two points of each carry whose line is laid along the carrier, each a joint or two joints' middle. */
export const SUPPORTS = Object.freeze({
  cradle: [{joints: ['neck']}, {joints: ['kneeL', 'kneeR']}],
  over_shoulder: [{joints: ['root']}, {joints: ['chest']}],
});

/** Each carry: `joints` the carried pose; `arms` where the carrier's hands go first; `along` and `facing` the carried
 * line and front in the carrier's frame; `first` where the first support goes; `fit` how far it may slide along the
 * carrier's front to keep clear of it; `rests` what rests on what; `holds` the carrier's hands on the carried body and
 * `hugs` the carried hands on the carrier (each a hand and its ways: a ray's segments, start and way out); `limp` a
 * carried hand laid by its own side. */
const BACK = 50 * Math.PI / 180;   // over the shoulder: how far the carried trunk leans back from straight down

export const CARRIED = Object.freeze({
  cradle: {   // 978-R7-04: the thighs 8 degrees apart (at 4 the right went 11 mm into the left)
    joints: {spine: [12, 0, 0], chest: [6, 0, 0], neck: [12, 0, 0], hipL: [-55, 0, 8], hipR: [-55, 0, -8], kneeL: [90, 0, 0], kneeR: [90, 0, 0],
      ankleL: [20, 0, 0], ankleR: [20, 0, 0]},
    carrier: {},
    arms: [{hand: 'leftHand', elbow: 'down', spot: (world, a, axes) => carrierSpot(world, a, axes, 0.26, 0.36, 0.24)},
      {hand: 'rightHand', elbow: 'down', spot: (world, a, axes) => carrierSpot(world, a, axes, -0.28, 0.4, 0)}],
    along: (world, a, axes) => forearm(world, a, 'R').sub(forearm(world, a, 'L')).normalize().addScaledVector(axes.up, -0.15),   // upper back to knees: left arm to right
    facing: axes => axes.up.clone().addScaledVector(axes.front, -0.5),            // chest up and toward the carrier
    first: (world, a, axes) => forearm(world, a, 'L').addScaledVector(axes.up, 0.16),
    fit: [0, 0.2],
    rests: [{name: 'back on left forearm or hand', parts: ['chest', 'belly'], on: ['forearmL', 'handL']},
      {name: 'knees on right forearm or hand', parts: ['thighL', 'thighR', 'shinL', 'shinR'], on: ['forearmR', 'handR'],   // a hand's
        near: {joints: ['kneeL', 'kneeR'], within: 0.1}}],   // segment takes in its fingers, so the name says hand (978-R6-04: the knees lay
      // on his fingers); only the skin within 10 cm of a knee counts (978-R8-05: a finger on the upper thigh read as the knees)
    holds: [
      {hand: 'leftHand', ways: [['spine', 0.5], ['spine', 0.8], ['chest', 0.1]].map(([from, share]) => ({segments: TRUNK, radius: 0.04,
        from: (world, b) => trunkAxis(world, b, from, from === 'spine' ? 'chest' : 'neck', share),
        way: (world, b) => { const own = carriedAxes(world, b); return own.left.addScaledVector(own.front, -0.6); }}))},   // round the far side of the waist, the forearm under the back
      {hand: 'rightHand', ways: [0.9, 0.8].map(share => ({segments: new Set(['thighL']), from: (world, b) => limbAxis(world, b, 'hipL', 'kneeL', share),
        way: (world, b) => carriedAxes(world, b).left.addScaledVector(V(0, -1, 0), 0.8)}))},                           // over the far thigh, by the knee (978-R8-05)
    ],
    hugs: [{hand: 'rightHand', ways: [...[[-0.6, 0.25], [0.6, 0.25], [0, 0.6]].map(([side, share]) => ({segments: new Set(['head', 'chest']),   // round the neck,
      from: (world, a) => trunkAxis(world, a, 'neck', 'head', share), way: (world, a) => ownWay(world, a, side, -1)})),
    {segments: TRUNK, from: (world, a) => trunkAxis(world, a, 'chest', 'neck', 0.7), way: (world, a) => ownWay(world, a, -0.3, 1, 0.3)}]}],   // else on the far shoulder
    limp: [{hand: 'leftHand', at: (world, b) => { const own = carriedAxes(world, b); return jointPoint(builtOf(world, b), 'hipL').addScaledVector(own.left, 0.1).addScaledVector(own.front, 0.08); }}],
  },
  over_shoulder: {   // 978-R6: the neck straight (bent, the chin went 5 mm into the chest)
    joints: {spine: [10, 0, 0], chest: [5, 0, 0], neck: [0, 0, 0], hipL: [-90, 0, 4], hipR: [-90, 0, -4], kneeL: [15, 0, 0], kneeR: [15, 0, 0],
      shoulderL: [-165, 0, 15], shoulderR: [-165, 0, -15], elbowL: [-15, 0, 0], elbowR: [-15, 0, 0]},
    carrier: {spine: [8, 0, 0]},   // bent forward a little under the weight
    arms: [],
    along: (world, a, axes) => axes.up.clone().negate().multiplyScalar(Math.cos(BACK)).addScaledVector(axes.front, -Math.sin(BACK)),   // pelvis to chest, back from straight down
    facing: axes => axes.front.clone(),                                           // the carried front toward the carrier's back
    first: (world, a, axes) => jointPoint(builtOf(world, a), 'shoulderR').addScaledVector(axes.left, -0.07).addScaledVector(axes.up, 0.16),
    fit: [-0.08, 0.2],
    backOff: true,                                                               // a fuller body slides back down his back
    rests: [{name: 'belly on right shoulder', parts: ['pelvis', 'belly'], on: ['upperArmR', 'chest']}],
    holds: [{hand: 'rightHand', ways: ['R', 'L'].flatMap(side => [0.6, 0.45].map(share => ({segments: new Set(['thigh' + side]), radius: 0.04,   // over the back of a thigh
      from: (world, b) => limbAxis(world, b, 'hip' + side, 'knee' + side, share), way: (world, b, axes) => axes.front.clone()})))}],
    hugs: [],
    limp: [],
    hang: ['L', 'R'],   // 978-R6-07: both arms hang down his back (carry.js hangArm)
  },
});
