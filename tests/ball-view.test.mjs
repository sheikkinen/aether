// The ball body seen (B-38): --balls draws each figure as its collision balls, a ball in another body red. Two Angel
// mannequins (no model file), their arm balls only, fitted once in the test (a whole body takes half a minute).
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {sceneOf} from './hand-fixtures.mjs';
import {solveWorld} from '../dist/constraints/solve.js';
import {ballKey, fitBalls, placeBalls, storedBody} from '../dist/constraints/balls.js';
import {touchingParts} from '../dist/constraints/sampled-fit.js';
import {placeFigure} from '../dist/scene.js';
import {ballLine, ballMarks, showBalls} from '../dist/ball-view.js';

await loadPosesFromDisk();
const test = (name, run) => Promise.resolve().then(run).then(() => console.log(name, 'PASS'));
const ARM_PARTS = new Set(['upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR']);
const fits = new Map();
globalThis.aetherBallStore = {get: key => fits.get(key) ?? null, set: (key, value) => fits.set(key, value)};

/** Two mannequins `gap` metres apart side by side, built, as a world: {world, built}. */
async function pairAt(gap) {
  const scene = sceneOf(['A', 'B']);
  scene.figures[1].position[0] = gap;
  const built = await buildScene(scene);
  const key = ballKey(built.rigs[0], scene.figures[0]);
  if (!fits.has(key)) {
    const figure = scene.figures[0], refresh = () => placeFigure(built.rigs[0], figure, false), balls = fitBalls(built.rigs[0], ARM_PARTS);
    fits.set(key, storedBody(balls, touchingParts(balls, () => placeBalls(balls), figure, refresh)));   // an arm with its own forearm is how it is built
  }
  return {world: solveWorld(scene, built), built};
}

await test('Figures apart have no red balls; arms side by side in each other are red, and the line counts them', async () => {
  const apart = ballMarks((await pairAt(1.4)).world), close = ballMarks((await pairAt(0.5)).world);
  assert.ok(apart.every(figure => figure.marks.every(mark => mark === null)));
  const red = close.flatMap(figure => figure.body.balls.filter((_, a) => figure.marks[a] === 'other').map(ball => ball.segment));
  assert.ok(red.length > 0 && red.every(segment => ARM_PARTS.has(segment)), red.join(' '));
  assert.match(ballLine(close), /^balls: A \d+, B \d+; [1-9]\d* into another \(red, the second figure's magenta\), \d+ in another part of its own body \(orange\)$/, ballLine(close));
});

await test('Showing the balls hides the bodies and adds one sphere per ball; restoring puts the bodies back', async () => {
  const {world, built} = await pairAt(0.5), shown = new Set();
  built.rigs.forEach(rig => rig.actor.traverse(node => { if (node.isMesh && node.visible) shown.add(node); }));
  const view = showBalls(world, built.scene), spheres = built.scene.children.at(-1).children;
  assert.equal(spheres.length, ballMarks(world).reduce((sum, figure) => sum + figure.body.balls.length, 0));
  assert.ok(spheres.every(sphere => sphere.geometry instanceof T.SphereGeometry));
  assert.ok([...shown].every(node => !node.visible));
  view.restore();
  assert.ok([...shown].every(node => node.visible));
  assert.ok(!built.scene.children.includes(spheres[0].parent));
});
