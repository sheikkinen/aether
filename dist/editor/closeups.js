// The close-ups row (backlog B-15): save the current view as a close-up, look through one again, give it its picture
// file, or remove it. A close-up is its camera (and later its picture); render.mjs lays the pictures in place.
import {$, editor, status} from './context.js';
import {cameraFromState, draw, syncCamera} from './view.js';
import {MAX_CLOSEUPS} from '../scene.js';

const list = () => editor.state.closeups || [];

/** Save the view as it is now as a close-up named from the name box (or numbered). */
export function saveViewAsCloseup() {
  syncCamera();
  const closeups = list(), typed = $('closeupName').value.trim().slice(0, 40);
  if (closeups.length >= MAX_CLOSEUPS) return status(`A scene keeps at most ${MAX_CLOSEUPS} close-ups`, true);
  let name = typed || 'close-up ' + (closeups.length + 1);
  for (let n = 2; closeups.some(c => c.name === name); n++) name = (typed || 'close-up') + ' ' + n;
  const {position, target, fov, roll} = editor.state.camera;
  editor.state.closeups = [...closeups, {name, camera: {position: position.slice(), target: target.slice(), fov, ...(roll ? {roll} : {})}}];
  $('closeupName').value = '';
  closeupControls();
  status('Close-up saved: ' + name);
}

/** Look through a close-up's camera. */
function viewCloseup(closeup) {
  const camera = editor.state.camera;
  Object.assign(camera, {position: closeup.camera.position.slice(), target: closeup.camera.target.slice(), fov: Math.max(15, closeup.camera.fov), projection: 'perspective'});   // the scene camera's own floor
  delete camera.shot;   // B-19: the close-up's own camera, its own roll or none
  if (closeup.camera.roll) camera.roll = closeup.camera.roll;
  else delete camera.roll;
  cameraFromState();
  draw();
  status('Viewing close-up: ' + closeup.name);
}

/** Ask for the close-up's picture and keep its file name (the picture is laid in by render.mjs). */
function pickCloseupPicture(closeup) {
  const input = Object.assign(document.createElement('input'), {type: 'file', accept: 'image/png'});
  input.onchange = () => {
    if (!input.files[0]) return;
    closeup.file = input.files[0].name;
    closeupControls();
    status(`Close-up ${closeup.name}: ${closeup.file}`);
  };
  input.click();
}

/** Drop a close-up from the scene. */
function removeCloseup(closeup) {
  editor.state.closeups = list().filter(c => c !== closeup);
  if (!editor.state.closeups.length) delete editor.state.closeups;
  closeupControls();
  status('Close-up removed: ' + closeup.name);
}

/** One row per close-up: its name and picture, and View, Picture and Remove. */
export function closeupControls() {
  const box = $('closeupList');
  box.replaceChildren(...list().map(closeup => {
    const row = document.createElement('div'), label = document.createElement('b'), buttons = document.createElement('div');
    row.className = 'closeup';
    label.textContent = closeup.name + ' · ' + (closeup.file || 'no picture yet');
    buttons.className = 'export-grid three';
    for (const [text, act] of [['View', viewCloseup], ['Picture…', pickCloseupPicture], ['Remove', removeCloseup]]) {
      const button = document.createElement('button');
      button.textContent = text;
      button.onclick = () => act(closeup);
      buttons.append(button);
    }
    row.append(label, buttons);
    return row;
  }));
}
