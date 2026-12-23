// The scene the hand tests (B-25) stage: the Angel's mannequins, which need no model file.
import {newScene, poseFigure, readScene} from '../dist/scene.js';

/** A scene of the Angel's mannequins named after `names`, each at x = 0.8 k, with these constraints. */
export function sceneOf(names, constraints = []) {
  const scene = newScene('standing');
  scene.figures = names.map((name, k) => ({...poseFigure('standing', 'angel', [0.8 * k, 0]), name}));
  scene.camera = {position: [0, 1.2, 5], target: [0, 1, 0], fov: 40, projection: 'perspective', orthoScale: 3.6};
  return readScene({...scene, constraints}, () => true);
}
