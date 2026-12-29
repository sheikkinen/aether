// One scene built from a scene file's state (brief 948, addendum 12): every figure in its look, placed and posed with
// its props, every animal at its moment, every prop in its place, the box around them all and the camera. The headless tools build their
// scenes here, so whatever a scene holds reaches every picture; the editor keeps its rigs between edits and uses the
// same per-figure step (dressFigure), animal step (placeAnimal) and prop step (placeSceneProp).
import * as T from './vendor/three.module.js';
import {createCharacterRig} from './characters.js';
import {setFigureHeight} from './figure-height.js';
import {createAnimal, placeAnimal} from './animals.js';
import {createSceneProp, placeSceneProp} from './scene-props.js';
import {placeFigure, sceneBounds} from './scene.js';
import {setLook} from './texture.js';
import {rollCamera} from './camera/roll.js';

/** Dress a figure's rig in a look (none keeps it as built; textures for the textured look) and place and pose it. */
export function dressFigure(rig, figure, {look = figure.look, textures = null, halo = false} = {}) {
  if (look) setLook(rig, look, textures, (posed, captured) => placeFigure(posed, captured, false));
  placeFigure(rig, figure, halo);
}

/** The 3D scene of a scene state: {scene, rigs, animals, props, bounds}. texturesFor(character) gives a textured look's
 * pictures (none: the look without them); halo shows the Angel's halo (the scene's own setting by default). */
export async function buildScene(state, {texturesFor = null, halo = state.halo} = {}) {
  const scene = new T.Scene(), rigs = [];
  scene.userData.lights = state.lights ?? null;   // B-34: the CPU renderer reads them here
  for (const figure of state.figures) {
    const rig = createCharacterRig(figure.character, figure.skin);
    setFigureHeight(rig, figure.height);   // B-24
    const textures = figure.look === 'textured' && texturesFor ? await texturesFor(figure.character) : null;
    dressFigure(rig, figure, {textures, halo});
    rigs.push(rig);
    scene.add(rig.actor);
  }
  const animals = (state.animals || []).map(entry => {
    const animal = createAnimal(entry.model);
    placeAnimal(animal, entry);
    scene.add(animal.actor);
    return animal;
  });
  const props = (state.props || []).map(entry => {
    const prop = createSceneProp(entry.model);
    placeSceneProp(prop, entry);
    scene.add(prop.actor);
    return prop;
  });
  return {scene, rigs, animals, props, bounds: sceneBounds(rigs, animals, props)};
}

/** The camera of a scene's camera entry for a picture width by height, rolled by its roll (B-19). */
export function sceneCamera(entry, width, height) {
  const aspect = width / height;
  const camera = entry.projection === 'orthographic'
    ? new T.OrthographicCamera(-entry.orthoScale * aspect / 2, entry.orthoScale * aspect / 2, entry.orthoScale / 2, -entry.orthoScale / 2, .01, 100)
    : new T.PerspectiveCamera(entry.fov, aspect, .01, 100);
  camera.position.set(...entry.position);
  camera.lookAt(new T.Vector3(...entry.target));
  return rollCamera(camera, entry.roll);   // B-19: every pass sees through the rolled camera
}
