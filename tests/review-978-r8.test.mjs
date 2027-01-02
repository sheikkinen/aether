// Codex review 978, round 8: a skin triangle belongs to the part most of its corners belong to (R8-01: a chest triangle with
// two upper-arm corners is the arm's), and an elbow the judge finds folded gets less room at that twist for the rest of the
// solve, only near that twist and only for the figures moved (R8-03). Plain data, no model.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {triangleSegment} from '../dist/constraints/overlap.js';
import {tightenRooms} from '../dist/constraints/elbow-room.js';

// A mesh of four vertices, each carried wholly by one bone: 0 and 1 by the left upper arm, 2 by the left clavicle (the
// chest's), 3 by the spine.
const bone = name => Object.assign(new T.Bone(), {name});
const bones = [bone('UpperArm.L'), bone('Clavicle.L'), bone('Spine')];
const heaviest = [0, 0, 1, 2];
const geometry = new T.BufferGeometry();
geometry.setAttribute('position', new T.Float32BufferAttribute(new Array(12).fill(0), 3));
geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(heaviest.flatMap(b => [b, 0, 0, 0]), 4));
geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(heaviest.flatMap(() => [1, 0, 0, 0]), 4));
const mesh = {geometry, skeleton: {bones}};
assert.equal(triangleSegment(mesh, [2, 0, 1]), 'upperArmL', 'two upper-arm corners make an arm triangle, whatever its first corner');
assert.equal(triangleSegment(mesh, [0, 2, 3]), 'upperArmL', 'three different parts: the first corner\'s');
assert.equal(triangleSegment(mesh, [0, 2, 2]), 'chest', 'two clavicle corners make a chest triangle');

// The judge found figure 0's left elbow folded at a bend of 95 degrees and a twist of -56 (as a solve pass leaves it), and
// figure 1's right elbow, which this solve does not move.
const world = {state: {figures: [{joints: {elbowL: [-95, -56, 0]}}, {joints: {elbowR: [-120, 10, 0]}}]}};
const faults = [{own: true, crease: 'elbow', part: 'forearmL', figures: [0]}, {own: true, crease: 'elbow', part: 'upperArmL', figures: [0]},
  {own: true, crease: 'fold', part: 'upperArmR', figures: [0]}, {own: true, crease: 'elbow', part: 'forearmR', figures: [1]}];
assert.equal(tightenRooms(world, faults, [0]), 1, 'one elbow lowered: both ways of one elbow are one elbow; a trunk fold and an unmoved figure are not');
assert.deepEqual(world.elbowCuts.get('0L'), [{twist: -56, bend: 87}], 'the room at that twist sits 8 degrees below the bend found folded');
assert.equal(world.elbowCuts.get('1R'), undefined, 'an elbow of a figure not moved keeps its room');
console.log('review 978 round 8: triangle part and lowered elbow room PASS');
