// The devil props (B-30): horns on a figure's head and a tail from the base of its spine, shaped by words. CI has no
// models, so small stand-ins (tests/devil-fixtures.mjs) take the Blender models' place on the Angel's mannequin.
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {hasDevilModel, hornPlace, resetDevilWarnings, setDevilModel, tailTurns} from '../dist/devil-props.js';
import {readProps} from '../dist/props.js';
import {buildScene} from '../dist/build-scene.js';
import {overlapLines} from '../dist/constraints/overlap.js';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {sceneOf} from './hand-fixtures.mjs';
import {readScene} from '../dist/scene.js';
import {smallHorns, smallTail} from './devil-fixtures.mjs';
import {loadPosesFromDisk} from '../node/poses.mjs';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
setDevilModel('horns', smallHorns());
setDevilModel('tail', smallTail());

/** A mannequin named A wearing these props (read as a scene reads them), built and posed; `at` places it. */
async function wearing(props, change = figure => figure) {
  const scene = sceneOf(['A'], []);
  scene.figures[0] = change({...scene.figures[0], props: readProps(props, 'A')});
  const {rigs: [rig]} = await buildScene(scene);
  return {rig, scene, piece: kind => rig.propNodes.find(piece => piece.devil === kind)};
}

const world = mesh => mesh.getWorldPosition(V());
const headFrame = rig => ({at: rig.joints.head.getWorldPosition(V()), back: rig.joints.head.getWorldQuaternion(new T.Quaternion()).invert()});
const inHead = (rig, point) => { const {at, back} = headFrame(rig); return point.clone().sub(at).applyQuaternion(back); };

await test('horns and tail take a shape word, a tip, a colour and a scale; no offset, turn or other joint', () => {
  assert.deepEqual(readProps([{prop: 'horns', shape: 'ram', color: '#222222', scale: 1.2}], 'A'), [{prop: 'horns', shape: 'ram', color: '#222222', scale: 1.2}]);
  assert.deepEqual(readProps([{prop: 'tail', joint: 'root', shape: 'curl', tip: 'plain'}], 'A'), [{prop: 'tail', joint: 'root', shape: 'curl', tip: 'plain'}]);
  assert.throws(() => readProps([{prop: 'horns', shape: 'curl'}], 'A'), /horns shape must be one of curved, ram, straight/);
  assert.throws(() => readProps([{prop: 'tail', shape: 'wag'}], 'A'), /tail shape must be one of hang, curl, raise, wrap/);
  assert.throws(() => readProps([{prop: 'horns', tip: 'spade'}], 'A'), /tip is a tail's/);
  assert.throws(() => readProps([{prop: 'tail', offset: [0, 0, 0]}], 'A'), /take no offset or turn/);
  assert.throws(() => readProps([{prop: 'horns', joint: 'chest'}], 'A'), /horns go on the head joint/);
  assert.throws(() => readProps([{prop: 'tail', color: 'red'}], 'A'), /color must be #rrggbb/);
  assert.throws(() => readProps([{prop: 'halo', shape: 'ram'}], 'A'), /shape, tip and color are the horns' and tail's/);
});

await test('A scene wearing horns or a tail asks for their model files', () => {
  const raw = {figures: [{character: 'angel', props: [{prop: 'horns'}, {prop: 'tail'}]}]};
  const files = neededFiles(namedModels(raw));
  for (const file of ['models/horns.json', 'models/horns.bin', 'models/tail.json', 'models/tail.bin']) assert.ok(files.has(file), file);
  assert.ok(!neededFiles(namedModels({figures: [{character: 'angel'}]})).has('models/tail.json'));
});

await test('Without its model a devil prop is skipped with a warning, and the figure still builds', async () => {
  setDevilModel('tail', null);
  resetDevilWarnings();
  const warn = console.warn, said = [];
  console.warn = line => said.push(line);
  try {
    const {piece} = await wearing([{prop: 'tail'}]);
    assert.equal(piece('tail'), undefined);
  } finally { console.warn = warn; setDevilModel('tail', smallTail()); }
  assert.equal(said.length, 1);
  assert.match(said[0], /tail prop needs models\/tail.json/);
  assert.ok(hasDevilModel('tail'));
});

await test('Horns stand a pair on the skull at the temples: mirrored, above the eyes, in the front half of the head', async () => {
  const {rig, piece} = await wearing([{prop: 'horns'}]);
  const [left, right] = piece('horns').node.children.map(mesh => inHead(rig, world(mesh)));
  assert.ok(left.x > 0.02 && Math.abs(left.x + right.x) < 1e-6, `mirrored across the middle (${left.x.toFixed(3)}, ${right.x.toFixed(3)})`);
  assert.ok(Math.abs(left.y - right.y) < 1e-6 && Math.abs(left.z - right.z) < 1e-6);
  assert.ok(left.y > 0.103 * 1.2, `above the eyes (${left.y.toFixed(3)} m over the head joint)`);
  assert.ok(left.z > 0, 'in front of the head joint, over the forehead');
});

await test('Horns follow the head as it turns and tilts', async () => {
  const before = await wearing([{prop: 'horns'}]), turned = await wearing([{prop: 'horns'}], figure => ({...figure, joints: {...figure.joints, head: [20, 40, 0]}}));
  for (const {rig, piece} of [before, turned]) {
    const local = piece('horns').node.children.map(mesh => inHead(rig, world(mesh)));
    assert.ok(local[0].distanceTo(inHead(before.rig, world(before.piece('horns').node.children[0]))) < 1e-4, 'the same place on the head');
  }
  assert.ok(world(turned.piece('horns').node.children[0]).distanceTo(world(before.piece('horns').node.children[0])) > 0.02, 'and moved with it in the world');
});

await test('Horns are sized to the skull: a head twice as wide puts them twice as far apart, twice as big', () => {
  const skull = radius => {
    const out = [];
    for (let i = 0; i < 2000; i++) {
      const u = (i * 0.618034) % 1, v = (i / 2000), theta = 2 * Math.PI * u, phi = Math.acos(1 - 2 * v);
      out.push(V(radius * Math.sin(phi) * Math.cos(theta), radius + radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta)));
    }
    return out;
  };
  const small = hornPlace(skull(0.09)), big = hornPlace(skull(0.18));
  assert.ok(Math.abs(big.half / small.half - 2) < 0.1, `half-widths ${small.half.toFixed(3)} and ${big.half.toFixed(3)}`);
  assert.ok(Math.abs(big.base.x / small.base.x - 2) < 0.15, 'the base moves out with the skull');
  assert.ok(small.base.y > 0.09 * 1.3 && small.base.z > 0 && small.lean.y > Math.abs(small.lean.x), `on the upper front of the skull, leaning more up than out (${small.base.y.toFixed(3)}, lean ${small.lean.y.toFixed(2)})`);
});

/** The tail's root, tip and the figure's root joint in the world, and how far the chain reaches. */
async function tailOf(shape, extra = {}) {
  const {rig, scene, piece} = await wearing([{prop: 'tail', shape, ...extra}]), tail = piece('tail');
  const bones = tail.bones, root = world(bones[0]), tip = world(bones.at(-1)), hips = rig.joints.root.getWorldPosition(V());
  return {rig, scene, tail, root, tip, hips, reach: tip.distanceTo(root), size: tail.fit.size};
}

await test('A tail grows from the back of the pelvis on the midline, sized by the legs', async () => {
  const {root, hips, size, rig} = await tailOf('hang');
  assert.ok(Math.abs(root.x - hips.x) < 0.01, 'on the midline');
  assert.ok(root.z < hips.z - 0.05, `behind the pelvis (${(hips.z - root.z).toFixed(3)} m)`);
  assert.ok(root.y > hips.y - 0.05 && root.y < rig.joints.spine.getWorldPosition(V()).y, 'between the hips and the spine');
  const leg = ['hipL', 'kneeL', 'ankleL'].map(id => rig.joints[id].getWorldPosition(V())), legLength = leg[0].distanceTo(leg[1]) + leg[1].distanceTo(leg[2]);
  assert.ok(Math.abs(size * 0.75 - 0.85 * legLength) < 1e-6, 'its length 0.85 of the leg');
  const bigger = await tailOf('hang', {scale: 1.5});
  assert.ok(Math.abs(bigger.reach / (await tailOf('hang')).reach - 1.5) < 0.01, 'scale grows it');
});

await test('The chain words shape the tail: hang drops it, raise lifts it, curl rolls it up, wrap carries it round the side', async () => {
  const hang = await tailOf('hang'), raise = await tailOf('raise'), curl = await tailOf('curl'), wrap = await tailOf('wrap');
  assert.ok(hang.tip.y < hang.root.y - 0.3, `hang: the tip ${(hang.root.y - hang.tip.y).toFixed(2)} m below the root`);
  assert.ok(raise.tip.y > raise.root.y + 0.3, `raise: the tip ${(raise.tip.y - raise.root.y).toFixed(2)} m above the root`);
  assert.ok(curl.reach < 0.6 * hang.reach, `curl: rolled up, reaching ${curl.reach.toFixed(2)} against ${hang.reach.toFixed(2)}`);
  assert.ok(wrap.tip.x > wrap.hips.x + 0.1 && wrap.tip.z > wrap.root.z + 0.1, 'wrap: round the left side, forward of the root');
  assert.ok(Math.abs(wrap.tip.y - wrap.root.y) < 0.15, 'wrap: about the hips\' height');
  const bend = turns => turns.reduce((sum, q) => sum + 2 * Math.acos(Math.min(1, Math.abs(q.w))), 0);
  assert.ok(T.MathUtils.radToDeg(bend(tailTurns('curl'))) > 270, 'curl turns through most of a circle');
});

await test('A plain tip leaves the spade off; a colour paints it', async () => {
  const spade = await tailOf('hang'), plain = await tailOf('hang', {tip: 'plain', color: '#112233'});
  const triangles = tail => tail.mesh.geometry.index.count / 3;
  assert.equal(triangles(spade.tail) - triangles(plain.tail), 1);
  assert.equal(plain.tail.mesh.material.color.getHexString(), new T.Color('#112233').getHexString());
});

await test('The overlap line covers the tail: clear as it hangs, reported when it passes into its own body or another figure', async () => {
  const hang = await tailOf('hang');
  assert.deepEqual(overlapLines(hang.scene.figures, [hang.rig]).lines, ['overlap: A: clear']);
  const leaning = await wearing([{prop: 'tail', shape: 'raise'}], figure => ({...figure, joints: {...figure.joints, spine: [-50, 0, 0], chest: [-25, 0, 0]}}));
  assert.match(overlapLines(leaning.scene.figures, [leaning.rig]).lines.join('\n'), /A's tail is [\d.]+ cm inside its own chest/, 'leaning back into a raised tail');
  const scene = sceneOf(['A', 'B'], []);
  scene.figures[0] = {...scene.figures[0], position: [0, scene.figures[0].position[1], 0], props: readProps([{prop: 'tail', shape: 'raise'}], 'A')};
  scene.figures[1] = {...scene.figures[1], position: [0, scene.figures[1].position[1], -0.5]};
  const {rigs} = await buildScene(scene);
  assert.match(overlapLines(scene.figures, rigs).lines.join('\n'), /A's tail is [\d.]+ cm inside B/);
});

await test('Every pass draws the props, and a close-up on the face frames the horns', async () => {
  const {stageScene} = await import('../dist/stage.js'), {sceneCamera} = await import('../dist/build-scene.js');
  const {colourPass, depthPass, maskPass, softwareView} = await import('../dist/passes.js'), {hornPoints} = await import('../dist/devil-props.js');
  const drawn = async props => {
    const raw = sceneOf(['A'], []);
    raw.figures[0] = {...raw.figures[0], props};
    const scene = readScene({...raw, camera: {...raw.camera, shot: 'close-up, front, on a'}}, () => true);
    const built = await buildScene(scene), {bounds} = stageScene(scene, built), camera = sceneCamera(scene.camera, 96, 96), view = softwareView(96, 96);
    const colour = colourPass(view, built.scene, camera), depth = depthPass(view, built.scene, camera, bounds), mask = maskPass(depth, 96, 96);
    const red = [...Array(96 * 96).keys()].filter(i => colour[i * 4] > 80 && colour[i * 4] > 2.5 * colour[i * 4 + 1]).length;
    return {red, covered: [...Array(96 * 96).keys()].filter(i => mask[i * 4]).length, tips: hornPoints(built.rigs[0]).map(p => p.clone().project(camera))};
  };
  const bare = await drawn([]), horned = await drawn([{prop: 'horns', color: '#c01010'}]);
  assert.ok(horned.red > 10 && bare.red === 0, `the horns show red in the colour picture (${horned.red} pixels)`);
  assert.ok(horned.covered > 0 && horned.tips.length > 0);
  assert.ok(horned.tips.every(p => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1), 'every horn point inside the close-up');
});
