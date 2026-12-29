// The ball body seen (B-38): a solved scene's figures drawn as their balls (balls.js), one colour per figure; a ball
// that goes into another body takes its figure's warning colour (the first figure's red, the second's magenta) and a
// forearm or hand ball inside its own trunk orange, so whose part is in whom is seen in a picture instead of worked out.
// Only a view: nothing here moves a figure.
import * as T from './vendor/three.module.js';
import {placedBalls} from './constraints/ball-contact.js';
import {LIMIT} from './constraints/skin-distance.js';

const FIGURE_COLOURS = [0x7f9fc4, 0xd2b07e, 0x8fbf8a, 0xb58fc4];   // one per figure, in turn
const INTO_OTHER = [0xd8342a, 0xc0399b, 0xe0603a, 0x9a2fd0], INTO_OWN = 0xf09a28;   // a figure's ball in another body, by figure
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
  return `balls: ${figures.map(each => `${each.name} ${each.body.balls.length}`).join(', ')}; ${count('other')} into another (red, the second figure's magenta), ${count('own')} in its own trunk (orange)`;
}

/** Show the figures as balls in the scene (their bodies hidden; `only`, a figure's index, draws that one's balls alone)
 * and give the way back: {line, restore()}. */
export function showBalls(world, scene, only = null) {
  const figures = ballMarks(world), hidden = [], group = new T.Group();
  for (const rig of world.rigs.slice(0, figures.length)) rig.actor.traverse(node => { if (node.isMesh && node.visible) { node.visible = false; hidden.push(node); } });
  const materials = new Map();
  const material = colour => materials.get(colour) ?? materials.set(colour, new T.MeshStandardMaterial({color: colour, roughness: 0.7})).get(colour);
  figures.forEach((figure, i) => (only === null || only === i) && figure.body.balls.forEach((ball, a) => {
    const mark = figure.marks[a], colour = mark === 'other' ? INTO_OTHER[i % INTO_OTHER.length] : mark === 'own' ? INTO_OWN : FIGURE_COLOURS[i % FIGURE_COLOURS.length];
    const sphere = new T.Mesh(SPHERE, material(colour));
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
