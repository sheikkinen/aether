// The editor's shared state: the scene being edited and what the user has selected. Every editor module reads and
// writes it here; nothing else keeps editor state. Layers, each importing only those before it:
// context -> view (3D viewport) -> figures (rigs, looks, animals and props) -> animal-panel, prop-panel and motion-panel -> panels (side
// panels, the scene list) -> closeups (kept views) -> viewpoints-panel (film shots, B-19) -> files (import, export, pictures) -> app.js (start-up and wiring); range.js is a slider any panel uses.
import * as T from '../vendor/three.module.js';
import {activeFigure} from '../scene.js';
import {wearsArms, wearsWings} from '../props.js';
import {isSecondArm} from '../rig.js';

/** The element with this id. */
export const $ = id => document.getElementById(id);

/** A Vector3 from an [x, y, z] array. */
export const V = array => new T.Vector3(...array);

/** Show a message in the status line, red when it is an error. */
export function status(message, error = false) {
  $('status').textContent = message;
  $('status').style.color = error ? '#e99d94' : '#a3cdaf';
}

export const editor = {
  state: null,             // the scene: figures, camera, resolution, pictures (scene.js); app.js makes the first once poses load
  selected: 'root',        // the joint the inspector edits
  mode: 'rgb',             // the pass the viewport shows: rgb, depth or pose
  rigs: [],                // one built rig per figure, in figure order
  animals: [],             // one built animal per scene animal, in order
  props: [],               // one built prop per scene prop, in order
  motions: {},             // read motion files by motionKey (file name), for the figures that carry one
  animal: 0,               // the animal the scene list's place and move blocks edit when one is chosen
  animalJoint: 'neck',     // the chosen animal's joint the inspector edits (B-14)
  prop: 0,                 // the prop the scene list's place block edits when one is chosen
  picked: 'figure',        // the kind of row chosen in the scene list: figure (the active one), animal or prop
  applying: false,         // true while the camera is set from the scene, so its change event is not a user's
  exportBusy: false,       // true while an export renders at output size
  pictures: {overlay: null, background: null},   // the loaded overlay and background picture files
  backdrop: null,          // the background picture as a texture behind the figures
  textures: {},            // each character's textured look once loaded (null while loading)
  textureErrors: {},       // why a character's drawn views could not load (shown under the look menu)
};

/** The figure being edited. */
export const F = () => activeFigure(editor.state);

/** Wings belong to the Angel and to a figure wearing the wings prop: when the active figure has none, a selected wing
 * falls back to the root. */
export function keepSelectionOnFigure() {
  if ((!wearsWings(F()) && editor.selected.startsWith('wing')) || (!wearsArms(F()) && isSecondArm(editor.selected))) editor.selected = 'root';
}
