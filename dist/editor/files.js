// Files in and out: scene YAML, pose files from other tools, the exported passes, and the overlay and background
// pictures.
import * as T from '../vendor/three.module.js';
import {load, dump} from '../vendor/js-yaml.mjs';
import {isSkeletonFile} from '../import/skeleton-file.js';
import {findSceneMotions, takeMotion} from './motion-panel.js';
import {readScene} from '../scene.js';
import {sceneForFile} from '../scene-defaults.js';
import {studioSize} from '../resolutions.js';
import {checkAnimal} from '../animals.js';
import {checkSceneProp} from '../scene-props.js';
import {zipStore} from '../zip.js';
import {$, editor, F, keepSelectionOnFigure, status} from './context.js';
import {viewpointAfterLoad} from './viewpoints-panel.js';
import {canvas, cameraFromState, draw, poseCanvas, renderPass, syncCamera} from './view.js';
import {applyAll} from './figures.js';
import {closeupControls} from './closeups.js';
import {inspector, jointButtons, markCustom, refresh} from './panels.js';
import {PICTURE_KINDS, picturesForScene} from './scene-pictures.js';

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

/** The pass on screen at [w, h] as it shows: the background behind an RGB view, and the overlay at its fade when shown. */
async function viewBlob(pass, w, h) {
  renderPass(pass, w, h, true, true);
  const overlay = editor.state.overlay;
  const source = pass === 'pose' ? poseCanvas : canvas;
  if (!(editor.pictures.overlay && overlay?.shown)) return toBlob(source);
  const picture = Object.assign(document.createElement('canvas'), {width: w, height: h}), context = picture.getContext('2d');
  context.drawImage(source, 0, 0, w, h);
  context.globalAlpha = overlay.opacity;
  context.drawImage(await createImageBitmap(editor.pictures.overlay), 0, 0, w, h);
  return toBlob(picture);
}

/** Save view: download the pass on screen at output size, with the background and overlay if they are on. */
export function exportView(pass) {
  return exporting(async (w, h) => {
    downloadBlob(await viewBlob(pass, w, h), 'aether-view-' + pass + '.png');
    const extras = [editor.backdrop && pass === 'rgb' && 'background', editor.pictures.overlay && editor.state.overlay?.shown && 'overlay'].filter(Boolean);
    return 'View saved · ' + w + ' × ' + h + (extras.length ? ' · with ' + extras.join(' and ') : '');
  });
}

/** Download the three passes and the scene YAML in one ZIP. */
export function exportAll() {
  return exporting(async (w, h) => {
    const files = [];
    for (const pass of ['rgb', 'depth', 'pose']) {
      files.push({name: 'aether-' + pass + '.png', bytes: new Uint8Array(await (await renderedBlob(pass, w, h)).arrayBuffer())});
    }
    files.push({name: 'scene.yaml', bytes: new TextEncoder().encode(dump(sceneForFile(editor.state)))});
    downloadBlob(zipStore(files), 'aether-passes.zip');
    return 'RGB, depth, pose and YAML exported';
  });
}

/** The scene as YAML text, with the camera as the user left it. */
export function sceneText() {
  syncCamera();
  return dump(sceneForFile(editor.state));
}

/** Replace the scene with one read from YAML text (only resolutions the menu offers); a scene whose animal is missing
 * or lacks its move, or whose prop is missing, is refused. Its overlay and background are the open pictures when it names the same files, else
 * pictures chosen with it (`chosen`), else the studio's pictures/ folder; any still missing is named "(load it again)". */
export function applyYaml(text, chosen = []) {
  const previous = editor.state, open = {...editor.pictures};
  const next = readScene(load(text), studioSize);
  (next.animals || []).forEach(checkAnimal);
  (next.props || []).forEach(checkSceneProp);
  editor.state = next;
  editor.animal = 0;
  editor.prop = 0;
  editor.picked = 'figure';
  const found = picturesForScene(editor.state, previous, open, chosen);
  for (const kind of PICTURE_KINDS) {
    if (found[kind]) setPicture(kind, found[kind], editor.state[kind].file, true);
    else dropPicture(kind);
  }
  fetchScenePictures();
  pictureControls();
  closeupControls();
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
  viewpointAfterLoad(inspector);   // B-19: a named shot is framed on the figures as loaded
  const state = editor.state;
  findSceneMotions(chosen).then(missing => {
    if (editor.state !== state) return;
    inspector();
    if (missing.length) status('Imported scene YAML; load its motion again: ' + missing.join(', '), true);
  }, error => status(error.message, true));
}

/** A BVH, glTF or GLB file becomes the selected figure's motion (brief 948, addendum 10): posed at the start of its
 * first move, its bones mapped onto Aether's joints, wings and second arms kept; the moment can then be moved. */
async function importPoseFile(file) {
  const {motion, pose} = await takeMotion(file);
  markCustom();
  applyAll();
  refresh();
  inspector();
  status('Imported ' + file.name + ' (' + pose.profile + ' skeleton, ' + motion.clips.length + (motion.clips.length === 1 ? ' move)' : ' moves)'));
}

/** Open files from the Import button: a pose file poses the selected figure, a scene is read with any pictures chosen
 * beside it as its overlay and background (matched by file name). */
export async function importFiles(files) {
  const others = files.filter(file => !file.type.startsWith('image/'));
  const file = others.find(each => !isSkeletonFile(each.name)) ?? others[0];
  try {
    if (!file) throw Error('Choose a scene or pose file (pictures and motion files can come with a scene)');
    if (isSkeletonFile(file.name)) await importPoseFile(file);
    else {
      applyYaml(await file.text(), files.filter(each => each !== file));
    }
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

/** Forget a loaded picture without changing the scene, which still names its file. */
function dropPicture(kind) {
  editor.pictures[kind] = null;
  if (kind === 'overlay') {
    if (overlayImage.src) URL.revokeObjectURL(overlayImage.src);
    overlayImage.src = '';
  } else {
    if (editor.backdrop) editor.backdrop.dispose();
    editor.backdrop = null;
  }
}

/** Fetch each picture the scene names but none is loaded for from the studio's pictures/ folder (dist/pictures/, kept
 * out of git); a missing file stays "(load it again)". */
async function fetchScenePictures() {
  const state = editor.state;
  for (const kind of PICTURE_KINDS) {
    if (!state[kind] || editor.pictures[kind]) continue;
    const file = state[kind].file, answer = await fetch('pictures/' + encodeURIComponent(file.split(/[\\/]/).pop())).catch(() => null);
    if (answer?.ok && editor.state === state) setPicture(kind, await answer.blob(), file, true);
  }
}

/** Lay a picture over the viewport ('overlay') or behind the mannequin ('background'); null clears it. From a scene
 * (`fromScene`), the overlay keeps the scene's fade and switch. */
export function setPicture(kind, blob, file, fromScene = false) {
  const state = editor.state;
  editor.pictures[kind] = blob;
  if (kind === 'overlay') {
    if (overlayImage.src) URL.revokeObjectURL(overlayImage.src);
    overlayImage.src = blob ? URL.createObjectURL(blob) : '';
    if (blob) state.overlay = fromScene && state.overlay ? {...state.overlay, file} : {file, opacity: state.overlay?.opacity ?? 0.5, shown: true};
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
