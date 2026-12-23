// A prop in the scene list (docs/props-plan.md): its place (X, Y, Z, turn, size) in the place block a figure uses, and
// no move block, as a prop has no moves; adding and removing one.
import {hasContactPoints, MAX_SCENE_PROPS, SCENE_PROPS, scenePropBounds} from '../scene-props.js';
import {newSceneProp, REACH, MAX_HEIGHT} from '../scene.js';
import {$, editor, status} from './context.js';
import {bounds, draw, viewPreset} from './view.js';
import {applyAll} from './figures.js';
import {range} from './range.js';
import {contactPointControls} from './contact-points.js';

/** The scene's props (none: an empty list). */
export const sceneProps = () => editor.state.props || [];

/** The prop's line in the scene list. */
export const propLabel = entry => SCENE_PROPS[entry.model].name;

/** Place every prop again and show the change. */
function changed() {
  applyAll();
  draw();
}

/** The chosen prop's place sliders; its move block says it has none. */
export function propControls(entry) {
  const place = $('placeControls'), move = $('moveControls');
  place.replaceChildren();
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'A prop stands still: it has no moves.';
  const points = document.createElement('div');
  move.replaceChildren(note, points);
  contactPointControls(points, entry, editor.prop);   // B-20
  const slider = (label, min, max, step, value, set) => range(place, label, min, max, step, value, given => {
    set(given);
    changed();
  });
  ['X m', 'Y m', 'Z m'].forEach((label, i) => slider(label, i === 1 ? 0 : -REACH, i === 1 ? MAX_HEIGHT : REACH, .01,
    entry.position[i], value => { entry.position[i] = value; }));
  slider('Turn °', -180, 180, 1, entry.turn, value => { entry.turn = value; });
  if (!hasContactPoints(entry)) slider('Size', .25, 4, .01, entry.size, value => { entry.size = value; });
  else {   // B-21: a held body does not scale with the prop, so its contact points would no longer fit it
    const fixed = document.createElement('p');
    fixed.className = 'note';
    fixed.textContent = 'Size stays 1: contact points do not scale with the body.';
    place.append(fixed);
  }
}

/** A new prop of this model, standing just right of what is in the scene; gives its place in the list, or -1 when full. */
export function addSceneProp(model) {
  if (sceneProps().length >= MAX_SCENE_PROPS) return -1;
  const rightEdge = bounds().max.x, entry = newSceneProp(model, [0, 0]);
  editor.state.props = [...sceneProps(), entry];
  applyAll();
  // built at x = 0 and centred there, its box's right side is half its width
  const halfWidth = scenePropBounds(editor.props.at(-1)).max.x;
  entry.position[0] = Math.min(REACH, Math.round((rightEdge + halfWidth + .3) * 100) / 100);
  changed();
  // a prop may be metres long: frame it in with the rest, unless the user has set the camera by hand
  if ($('view').value !== 'custom') viewPreset($('view').value);
  status('Added ' + SCENE_PROPS[model].name);
  return editor.state.props.length - 1;
}

/** Remove the chosen prop. */
export function removeSceneProp() {
  const list = sceneProps();
  if (!list.length) return;
  const [gone] = list.splice(editor.prop, 1);
  if (!list.length) delete editor.state.props;
  editor.prop = Math.max(0, editor.prop - 1);
  changed();
  status('Removed ' + SCENE_PROPS[gone.model].name);
}
