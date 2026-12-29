// The editor's start-up: load poses and body models, fill the menus, wire every control, show the first scene.
// The editor itself is in editor/ (context, view, figures, panels, closeups, files; see editor/context.js).
import {closeupControls, saveViewAsCloseup} from './editor/closeups.js';
import {loadPoses, PRESETS} from './rig.js';
import {load} from './vendor/js-yaml.mjs';
import {CHARACTERS, characterReady, hasModel, loadModels} from './characters.js';
import {loadAnimals} from './animals.js';
import {loadSceneProps} from './scene-props.js';
import {loadMotionLibrary} from './motion-library.js';
import {newScene} from './scene.js';
import {STUDIO_RESOLUTIONS} from './resolutions.js';
import {setupDrawPanel} from './draw-panel.js';
import {$, editor, F, status} from './editor/context.js';
import {setupCards} from './editor/cards.js';
import {forgetMissingViews, rebuildFigures} from './editor/figures.js';
import {keepPicked, readLocalFirst} from './editor/local-files.js';
import {chooseSkin} from './editor/skin-menu.js';
import {cameraFromState, draw, followViewportSize, software, syncCamera, updateProjection, viewPreset} from './editor/view.js';
import {applyAll} from './editor/figures.js';
import {addToScene, fillAddMenu, inspector, jointButtons, markCustom, refresh, removeFromScene, setCharacter, setPreset} from './editor/panels.js';
import {resetAnimalJoint} from './editor/animal-joints.js';
import {setupConstraints} from './editor/constraints-panel.js';
import {setupViewpoints, solveViewpoint} from './editor/viewpoints-panel.js';
import {setupBeats} from './editor/beats-panel.js';
import {setupContactPoints} from './editor/contact-points.js';
import {setupImportFiles} from './editor/import-files.js';
import {applyYaml, downloadBlob, exportAll, exportImage, exportView, importFiles, passBlob, pickPicture, pictureControls,
  sceneText, setPicture} from './editor/files.js';
import {pageAether} from './api-page.js';

/** Fetch a file beside index.html as text, an ArrayBuffer or RGBA pixels (kind 'text', 'binary' or 'image'); null if missing. */
async function fetchModelFile(file, kind) {
  const answer = await readLocalFirst(file);
  if (!answer.ok) return null;
  if (kind === 'binary') return answer.arrayBuffer();
  if (kind === 'text') return answer.text();
  const bitmap = await createImageBitmap(await answer.blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

setupCards();
setupConstraints(() => { solveViewpoint(inspector); refresh(); });   // a solve moves the figures: the shot follows (B-19)
setupViewpoints(inspector);
setupBeats(inspector);   // B-23: after setupConstraints, as both follow every draw
setupContactPoints();
await loadPoses(async name => {
  const answer = await fetch('poses/' + name);
  if (!answer.ok) throw Error('Missing poses/' + name);
  return answer.text();
}, load);
await loadModels(fetchModelFile);
await loadAnimals(fetchModelFile);
await loadSceneProps(fetchModelFile);
Object.assign(editor.motions, await loadMotionLibrary(fetchModelFile));
editor.state = newScene();

$('preset').replaceChildren(...Object.entries(PRESETS).map(([key, pose]) => new Option(pose.label || pose.name, key)), new Option('Custom', 'custom'));
/** The character menu: a character whose body file is missing shows so and cannot be chosen. */
function fillCharacterMenu() {
  $('character').replaceChildren(...Object.entries(CHARACTERS).map(([id, character]) => {
    const option = new Option(character.name + (characterReady(id) ? '' : ' (model missing)'), id);
    option.disabled = !characterReady(id);
    return option;
  }));
  $('character').value = F().character;
}
fillCharacterMenu();

/** Take character files from the user's disk (a whole folder when `folder`), load what they complete, and redraw. */
function openCharacterFiles(folder) {
  const input = Object.assign(document.createElement('input'), {type: 'file', multiple: true});
  if (folder) input.webkitdirectory = true;
  input.onchange = () => takeCharacterFiles(input.files).catch(error => status('Character files: ' + error.message, true));
  input.click();
}

/** Keep the picked files, load the bodies they complete, and redraw. */
async function takeCharacterFiles(files) {
  const before = Object.keys(CHARACTERS).filter(hasModel);
  const taken = keepPicked(files);
  await loadModels(fetchModelFile);
  forgetMissingViews();
  rebuildFigures();
  fillCharacterMenu();
  refresh();
  const loaded = Object.keys(CHARACTERS).filter(id => hasModel(id) && !before.includes(id)).map(id => CHARACTERS[id].name);
  status(`Took ${taken} file${taken === 1 ? '' : 's'} from disk` + (loaded.length ? '; body loaded: ' + loaded.join(', ') : '') + '. They stay in this tab only.');
}
$('characterFiles').onclick = () => openCharacterFiles(false);
$('characterFolder').onclick = () => openCharacterFiles(true);

fillAddMenu();
setupImportFiles({changed: () => { fillCharacterMenu(); fillAddMenu(); refresh(); inspector(); }, addProp: id => { $('addWhat').value = 'prop:' + id; addToScene(); }});   // B-22

// figure and pose
$('preset').onchange = event => setPreset(event.target.value);
$('character').onchange = event => setCharacter(event.target.value);
$('look').onchange = event => {
  if (event.target.value === 'mannequin') delete F().look;
  else F().look = event.target.value;
  refresh();
  status('Look: ' + event.target.value);
};
$('skin').onchange = event => {
  chooseSkin(event.target.value);
  refresh();
  status('Skin: ' + event.target.selectedOptions[0].textContent);
};
$('sceneAdd').onclick = addToScene;
$('sceneRemove').onclick = removeFromScene;
$('resetJoint').onclick = () => {
  if (editor.picked === 'animal') return resetAnimalJoint(editor.state.animals[editor.animal]);
  F().joints[editor.selected] = [0, 0, 0];
  markCustom();
  refresh();
  inspector();
};
$('reset').onclick = () => {
  editor.state = newScene('standing', F().character);
  editor.picked = 'figure';
  applyAll();
  jointButtons();
  cameraFromState();
  viewPreset('studio');
  refresh();
  inspector();
  status('Scene reset');
};
for (const key of ['halo', 'floor', 'skeleton']) {
  $(key).onchange = event => {
    editor.state[key] = event.target.checked;
    refresh();
  };
}

// viewport and camera
$('modes').onclick = event => {
  if (!event.target.dataset.mode) return;
  editor.mode = event.target.dataset.mode;
  document.querySelectorAll('#modes button').forEach(button => button.classList.toggle('active', button.dataset.mode === editor.mode));
  draw();
};
$('view').onchange = event => {
  if (event.target.value !== 'custom') viewPreset(event.target.value);
};
$('frame').onclick = () => viewPreset($('view').value === 'custom' ? 'studio' : $('view').value);
$('resolution').replaceChildren(...STUDIO_RESOLUTIONS.map(({size, label}) => new Option(label, size.join(','))));
$('resolution').onchange = event => {
  editor.state.resolution = event.target.value.split(',').map(Number);
  updateProjection();
  solveViewpoint(inspector);   // B-19: the shot framed again for the new picture shape
  refresh();
};
$('projection').onchange = event => {
  syncCamera();
  editor.state.camera.projection = event.target.value;
  cameraFromState();
  draw();
  inspector();
};

// files
document.querySelectorAll('[data-export]').forEach(button => button.onclick = () => exportImage(button.dataset.export));
$('allExport').onclick = exportAll;
$('saveView').onclick = () => exportView(editor.mode);
$('yamlBtn').onclick = () => {
  downloadBlob(new Blob([sceneText()], {type: 'text/yaml'}), 'scene.yaml');
  status('Scene YAML exported');
};
$('importBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = async event => {
  const files = [...event.target.files];
  if (files.length) await importFiles(files);
  event.target.value = '';
};
$('editYaml').onclick = () => {
  $('yamlText').value = sceneText();
  $('yamlError').textContent = '';
  $('yamlDialog').showModal();
};
$('closeDialog').onclick = () => $('yamlDialog').close();
$('applyYaml').onclick = () => {
  try {
    applyYaml($('yamlText').value);
    $('yamlDialog').close();
  } catch (error) {
    $('yamlError').textContent = error.message;
  }
};

// pictures
$('overlayLoad').onclick = () => pickPicture('overlay');
$('overlayClear').onclick = () => setPicture('overlay', null);
$('backgroundLoad').onclick = () => pickPicture('background');
$('backgroundClear').onclick = () => setPicture('background', null);
$('closeupSave').onclick = saveViewAsCloseup;
$('overlayOpacity').oninput = event => {
  if (!editor.state.overlay) return;
  editor.state.overlay.opacity = Number(event.target.value);
  draw();
};
$('overlayShown').onchange = event => {
  if (!editor.state.overlay) return;
  editor.state.overlay.shown = event.target.checked;
  draw();
};

setupDrawPanel({state: () => editor.state, passBlob, picture: kind => editor.pictures[kind], setPicture, download: downloadBlob});
pictureControls();
closeupControls();
applyAll();
jointButtons();
cameraFromState();
viewPreset('studio');
inspector();
refresh();
followViewportSize();
if (software) status('Software renderer active · same 3D geometry');
// B-34: the handle for outside code (dist/api.js); edit() opens the handle's scene, as solved, in the studio
window.aether = Object.assign(pageAether(), {edit() { applyYaml(this.sceneText()); }});
