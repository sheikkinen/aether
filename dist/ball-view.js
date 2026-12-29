// The ball body seen (B-38): a solved scene's figures drawn as their balls (balls.js), one colour per figure, with the
// balls that go into another body in red and a forearm or hand ball inside its own trunk in orange, so an overlap is
// seen in a picture instead of worked out. Only a view: nothing here moves a figure.
import * as T from './vendor/three.module.js';
import {placedBalls} from './constraints/ball-contact.js';
import {LIMIT} from './constraints/skin-distance.js';

const FIGURE_COLOURS = [0x7f9fc4, 0xd2b07e, 0x8fbf8a, 0xb58fc4];   // one per figure, in turn
const INTO_OTHER = 0xd8342a, INTO_OWN = 0xf09a28;
const REACHING = new Set(['forearmL', 'handL', 'forearmR', 'handR']);
const TRUNK = new Set(['pelvis', 'belly', 'chest']);
const SPHERE = new T.SphereGeometry(1, 14, 10);

/** Whether two placed balls go into each other by more than the one limit. */
const pressed = (body, a, other, b) => body.balls[a].radius + other.balls[b].radius - body.at[a].distanceTo(other.at[b]) > LIMIT;

/** Each figure's balls with what each one goes into: [{name, body, marks: ['other' | 'own' | null]}]. */
export function ballMarks(world) {
  const figures = world.state.figures.map((figure, index) => ({name: figure.name, body: placedBalls(world, {kind: 'figure', index})}));
  for (const [i, mine] of figures.entries()) {
    mine.marks = mine.body.balls.map((ball, a) => {
      if (figures.some((theirs, j) => j !== i && theirs.body.balls.some((_, b) => pressed(mine.body, a, theirs.body, b)))) return 'other';
      if (REACHING.has(ball.segment) && mine.body.balls.some((own, b) => TRUNK.has(own.segment) && pressed(mine.body, a, mine.body, b))) return 'own';
      return null;
    });
  }
  return figures;
}

/** The report line: how many balls each figure has and how many go where they may not. */
export function ballLine(figures) {
  const count = mark => figures.reduce((sum, each) => sum + each.marks.filter(m => m === mark).length, 0);
  return `balls: ${figures.map(each => `${each.name} ${each.body.balls.length}`).join(', ')}; ${count('other')} into another (red), ${count('own')} in its own trunk (orange)`;
}

/** Show the figures as balls in the scene (their bodies hidden) and give the way back: {line, restore()}. */
export function showBalls(world, scene) {
  const figures = ballMarks(world), hidden = [], group = new T.Group();
  for (const rig of world.rigs.slice(0, figures.length)) rig.actor.traverse(node => { if (node.isMesh && node.visible) { node.visible = false; hidden.push(node); } });
  const materials = new Map();
  const material = colour => materials.get(colour) ?? materials.set(colour, new T.MeshStandardMaterial({color: colour, roughness: 0.7})).get(colour);
  figures.forEach((figure, i) => figure.body.balls.forEach((ball, a) => {
    const mark = figure.marks[a], sphere = new T.Mesh(SPHERE, material(mark === 'other' ? INTO_OTHER : mark === 'own' ? INTO_OWN : FIGURE_COLOURS[i % FIGURE_COLOURS.length]));
    sphere.position.copy(figure.body.at[a]);
    sphere.scale.setScalar(ball.radius);
    group.add(sphere);
  }));
  scene.add(group);
  scene.updateMatrixWorld(true);
  return {line: ballLine(figures), restore() {
    scene.remove(group);
    for (const node of hidden) node.visible = true;
  }};
}
