// Read a BVH motion file (CMU library, PoseMy.Art, Blender) into a posed skeleton (brief 948).
import * as T from '../vendor/three.module.js';

const AXES = {X: new T.Vector3(1, 0, 0), Y: new T.Vector3(0, 1, 0), Z: new T.Vector3(0, 0, 1)};

/** The hierarchy and the frames of a BVH file. */
export function parseBvh(text) {
  const words = text.split(/\s+/).filter(Boolean);
  let at = 0;
  const next = () => { if (at >= words.length) throw Error('BVH ended early'); return words[at++]; };
  const expect = word => { const got = next(); if (got.toUpperCase() !== word) throw Error(`BVH: expected ${word}, found ${got}`); };
  expect('HIERARCHY');
  const joints = [];
  const readJoint = (name, parent) => {
    const joint = {name, parent, offset: [0, 0, 0], channels: []};
    joints.push(joint);
    expect('{');
    for (let word = next(); word !== '}'; word = next()) {
      const key = word.toUpperCase();
      if (key === 'OFFSET') joint.offset = [+next(), +next(), +next()];
      else if (key === 'CHANNELS') joint.channels = Array.from({length: +next()}, next);
      else if (key === 'JOINT') readJoint(next(), joint);
      else if (key === 'END') { next(); readJoint(`${name}_end`, joint); }
      else throw Error(`BVH: unexpected ${word} in ${name}`);
    }
  };
  expect('ROOT');
  readJoint(next(), null);
  expect('MOTION');
  if (next().toUpperCase() !== 'FRAMES:') throw Error('BVH: expected Frames:');
  const count = +next();
  if (next().toUpperCase() !== 'FRAME' || next().toUpperCase() !== 'TIME:') throw Error('BVH: expected Frame Time:');
  const frameTime = +next();
  const width = joints.reduce((sum, joint) => sum + joint.channels.length, 0);
  const frames = Array.from({length: count}, () => Array.from({length: width}, () => +next()));
  if (frames.some(frame => frame.some(n => !Number.isFinite(n)))) throw Error('BVH: a frame value is not a number');
  return {joints, frames, frameTime: frameTime > 0 ? frameTime : 1 / 30};
}

/** One joint's place and turn from its channels (the rest pose when values is null). */
function localMotion(joint, values) {
  const position = new T.Vector3(...joint.offset);
  const turn = new T.Quaternion();
  joint.channels.forEach((channel, k) => {
    const value = values ? values[k] : 0;
    const axis = channel[0].toUpperCase();
    if (/position$/i.test(channel)) { if (values) position.setComponent('XYZ'.indexOf(axis), value); }
    else turn.multiply(new T.Quaternion().setFromAxisAngle(AXES[axis], T.MathUtils.degToRad(value)));
  });
  return {position, turn};
}

/** World place and turn of every joint in one frame, and in the rest pose (zero turns, offsets only). */
export function bvhSkeleton(bvh, frameIndex = 0) {
  const frame = bvh.frames[frameIndex];
  if (!frame) throw Error(`BVH has ${bvh.frames.length} frames; frame ${frameIndex} does not exist`);
  const bones = new Map();
  const placed = new Map();   // by joint, not name: some files repeat a name (two "rThumb" bones)
  let column = 0;
  for (const joint of bvh.joints) {
    const values = frame.slice(column, column += joint.channels.length);
    const posed = localMotion(joint, values), rest = localMotion(joint, null);
    const parent = joint.parent && placed.get(joint.parent);
    const place = (motion, parentPos, parentTurn) => ({
      pos: parentPos ? motion.position.clone().applyQuaternion(parentTurn).add(parentPos) : motion.position.clone(),
      turn: parentTurn ? parentTurn.clone().multiply(motion.turn) : motion.turn.clone(),
    });
    const now = place(posed, parent?.pos, parent?.turn), before = place(rest, parent?.restPos, parent?.restTurn);
    const bone = {name: joint.name, parent: joint.parent?.name ?? null, pos: now.pos, turn: now.turn, restPos: before.pos, restTurn: before.turn};
    placed.set(joint, bone);
    if (!bones.has(joint.name)) bones.set(joint.name, bone);   // the first bone of a repeated name is the one mapped
  }
  return {bones, frames: bvh.frames.length};
}
