// Files in and out: scene YAML, pose files from other tools, the exported passes, and the overlay and background
// pictures.
import * as T from '../vendor/three.module.js';
import {load, dump} from '../vendor/js-yaml.mjs';
import {importPose} from '../import/retarget.js';
import {isSkeletonFile, skeletonFromBytes} from '../import/skeleton-file.js';
import {readScene} from '../scene.js';
import {checkAnimal} from '../animals.js';
import {isSecondArm} from '../rig.js';
import {zipStore} from '../zip.js';
import {$, editor, F, keepSelectionOnFigure, status} from './context.js';
import {canvas, cameraFromState, draw, poseCanvas, renderPass, syncCamera} from './view.js';
import {applyAll} from './figures.js';
import {inspector, jointButtons, markCustom, refresh} from './panels.js';

const overlayImage = $('overlay');

/** Save a blob as a download named name. */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** A canvas as a PNG blob. */
function toBlob(source) {
  return new Promise((resolve, reject) => source.toBlob(blob => blob ? resolve(blob) : reject(Error('PNG encoding failed')), 'image/png'));
}

/** Render a pass at output size [w, h] and give it as a PNG blob. */
async function renderedBlob(pass, w, h) {
  renderPass(pass, w, h, true);
  return toBlob(pass === 'pose' ? poseCanvas : canvas);
}

/** One pass at [w, h] as a PNG blob, for the draw panel; refuses while another export runs. */
export async function passBlob(pass, [w, h]) {
  if (editor.exportBusy) throw Error('An export is running');
  editor.exportBusy = true;
  try {
    syncCamera();
    return await renderedBlob(pass, w, h);
  } finally {
    editor.exportBusy = false;
    draw();
  }
}

/** Run an export at output size, reporting its message or error, then show the preview again. */
async function exporting(work) {
  if (editor.exportBusy) return;
  editor.exportBusy = true;
  try {
    syncCamera();
    status(await work(...editor.state.resolution));
  } catch (error) {
    status(error.message, true);
  } finally {
    editor.exportBusy = false;
    draw();
  }
}

/** Download one pass (rgb, depth or pose) at output size. */
export function exportImage(pass) {
  return exporting(async (w, h) => {
    downloadBlob(await renderedBlob(pass, w, h), 'aether-' + pass + '.png');
    return pass.toUpperCase() + ' exported · ' + w + ' × ' + h;
  });
}

/** Download the three passes and the scene YAML in one ZIP. */
export function exportAll() {
  return exporting(async (w, h) => {
    const files = [];
    for (const pass of ['rgb', 'depth', 'pose']) {
      files.push({name: 'aether-' + pass + '.png', bytes: new Uint8Array(await (await renderedBlob(pass, w, h)).arrayBuffer())});
    }
    files.push({name: 'scene.yaml', bytes: new TextEncoder().encode(dump(editor.state))});
    downloadBlob(zipStore(files), 'aether-passes.zip');
    return 'RGB, depth, pose and YAML exported';
  });
}

/** The scene as YAML text, with the camera as the user left it. */
export function sceneText() {
  syncCamera();
  return dump(editor.state);
}

/** Replace the scene with one read from YAML text (only resolutions the menu offers); its pictures must be loaded again. */
export function applyYaml(text) {
  const next = readScene(load(text), size => [...$('resolution').options].some(option => option.value === size.join(',')));
  (next.animals || []).forEach(checkAnimal);
  editor.state = next;
  editor.animal = 0;
  editor.pictures.overlay = editor.pictures.background = null;
  overlayImage.src = '';
  if (editor.backdrop) editor.backdrop.dispose();
  editor.backdrop = null;
  pictureControls();
  keepSelectionOnFigure();
  applyAll();
  jointButtons();
  editor.applying = true;
  cameraFromState();
  editor.applying = false;
  $('view').value = 'custom';
  refresh();
  inspector();
  status('Imported scene YAML');
}

/** A BVH, glTF or GLB file poses the selected figure (brief 948): its bones are mapped onto Aether's joints, wings kept. */
async function importPoseFile(file) {
  const figure = F();
  const pose = importPose(await skeletonFromBytes(file.name, new Uint8Array(await file.arrayBuffer())), {character: figure.character});
  const kept = Object.fromEntries(Object.keys(figure.joints).filter(id => id.startsWith('wing') || isSecondArm(id)).map(id => [id, figure.joints[id]]));
  figure.joints = {...figure.joints, ...pose.joints, ...kept};   // wings and second arms keep their pose
  figure.position[1] = pose.rootY;
  figure.name = file.name.replace(/\.[^.]+$/, '');
  markCustom();
  applyAll();
  refresh();
  inspector();
  status('Imported pose from ' + file.name + ' (' + pose.profile + ' skeleton)');
}

/** Open a file from the Import button: a pose file poses the selected figure, anything else is read as a scene. */
export async function importFile(file) {
  try {
    if (isSkeletonFile(file.name)) await importPoseFile(file);
    else applyYaml(await file.text());
  } catch (error) {
    status(error.message, true);
  }
}

/** The overlay and background rows: each picture's file name, and the overlay's opacity and switch. */
export function pictureControls() {
  const {overlay, background} = editor.state, {pictures} = editor;
  $('overlayName').textContent = pictures.overlay ? overlay.file : (overlay ? overlay.file + ' (load it again)' : 'none');
  $('overlayShown').checked = !!overlay?.shown;
  $('overlayOpacity').value = overlay?.opacity ?? 0.5;
  $('backgroundName').textContent = pictures.background ? background.file : (background ? background.file + ' (load it again)' : 'none');
}

/** Lay a picture over the viewport ('overlay') or behind the mannequin ('background'); null clears it. */
export function setPicture(kind, blob, file) {
  const state = editor.state;
  editor.pictures[kind] = blob;
  if (kind === 'overlay') {
    if (overlayImage.src) URL.revokeObjectURL(overlayImage.src);
    overlayImage.src = blob ? URL.createObjectURL(blob) : '';
    if (blob) state.overlay = {file, opacity: state.overlay?.opacity ?? 0.5, shown: true};
    else delete state.overlay;
  } else {
    if (editor.backdrop) editor.backdrop.dispose();
    editor.backdrop = null;
    if (blob) {
      state.background = {file};
      createImageBitmap(blob, {imageOrientation: 'flipY'}).then(bitmap => {
        const backdrop = new T.Texture(bitmap);
        backdrop.colorSpace = T.SRGBColorSpace;
        backdrop.flipY = false;
        backdrop.needsUpdate = true;
        editor.backdrop = backdrop;
        draw();
      });
    } else delete state.background;
  }
  pictureControls();
  draw();
  const what = kind === 'overlay' ? 'Overlay' : 'Background';
  status(blob ? what + ': ' + file : what + ' cleared');
}

/** Ask for a picture file and lay it as the overlay or background. */
export function pickPicture(kind) {
  const input = Object.assign(document.createElement('input'), {type: 'file', accept: 'image/*'});
  input.onchange = () => {
    if (input.files[0]) setPicture(kind, input.files[0], input.files[0].name);
  };
  input.click();
}
