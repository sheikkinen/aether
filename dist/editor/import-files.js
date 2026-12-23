// Prop file…, New character… and Find file… (B-22): props and characters from the user's disk, named `local:<file
// name>` in the scene. A scene naming such a file opens without it; Find file… shows while any is missing and takes
// it again. The files stay in this tab; nothing is uploaded. Before it asks, the studio's own served models/props/ and
// models/ are tried once per file (B-23).
import {$, editor, status} from './context.js';
import {addPropFile, missingProps} from '../local-props.js';
import {addCharacterFile, missingCharacters} from '../local-characters.js';
import {disposeSceneProp} from '../scene-props.js';
import {CHARACTERS} from '../characters.js';
import {localFile, localName} from '../import/local-names.js';
import {rebuildFigures} from './figures.js';
import {fetchLocalFiles} from '../local-fetch.js';

let menusChanged = () => {};
const tried = new Set();   // local: ids already looked for among the served files

/** Open the scene's missing files that the studio serves itself, each looked for once; redraws when one opens. */
async function openServedFiles() {
  const wanted = [...missingCharacters(editor.state), ...missingProps(editor.state)].filter(id => !tried.has(id));
  if (!wanted.length) return;
  const skip = new Set(tried);
  wanted.forEach(id => tried.add(id));
  const opened = await fetchLocalFiles(editor.state, fetch, skip);
  if (!opened.length) return;
  rebuildFigures();
  rebuildProps();
  menusChanged();
  status('Opened from the studio\'s models: ' + opened.join(', '));
}

/** Wire a button to its hidden file input of the page (so a file can also be given to the input itself): the input's
 * files go to `take`, and the same file may be picked again. */
function picker(buttonId, inputId, take) {
  const input = $(inputId);
  input.onchange = () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) take(files).catch(error => status(error.message, true));
  };
  $(buttonId).onclick = () => input.click();
}

/** Throw every built prop away, so the next draw builds each again (a file arrived for one). */
function rebuildProps() {
  for (const prop of editor.props.splice(0)) disposeSceneProp(prop);
}

/** Open each file as the kind of thing the scene expects by its name (a character or a prop). */
async function findFiles(files) {
  const wanted = new Set([...missingCharacters(editor.state), ...missingProps(editor.state)]);
  const found = [];
  for (const file of files) {
    const id = localName(file.name), bytes = await file.arrayBuffer();
    if (!wanted.has(id)) continue;
    if (CHARACTERS[id]?.missing) await addCharacterFile(file.name, bytes); else await addPropFile(file.name, bytes);
    found.push(file.name);
  }
  rebuildFigures();
  rebuildProps();
  menusChanged();
  const still = [...missingCharacters(editor.state), ...missingProps(editor.state)].map(localFile);
  status((found.length ? 'Found ' + found.join(', ') : 'None of those files is missing') + (still.length ? '; still missing: ' + still.join(', ') : '') + '. They stay in this tab only.', !found.length);
}

/** Show Find file… while the scene names files not open yet, with their names. */
export function showMissingFiles() {
  const menu = $('character');   // a scene's character still missing shows in the menu, not choosable
  for (const id of missingCharacters(editor.state)) {
    if (![...menu.options].some(option => option.value === id)) menu.append(Object.assign(new Option(CHARACTERS[id].name, id), {disabled: true}));
  }
  const still = [...missingCharacters(editor.state), ...missingProps(editor.state)].map(localFile), button = $('findFiles');
  button.hidden = !still.length;
  button.title = still.length ? 'Find on your disk: ' + still.join(', ') : '';
  button.textContent = still.length ? `Find file… (${still.length})` : 'Find file…';
  if (still.length) openServedFiles().catch(error => status(error.message, true));
}

/** Wire the three buttons; `changed` refills the character and add menus and redraws, `addProp(id)` adds a prop. */
export function setupImportFiles({changed, addProp}) {
  menusChanged = changed;
  picker('propFile', 'propFileInput', async ([file]) => {
    const id = await addPropFile(file.name, await file.arrayBuffer());
    changed();
    addProp(id);
    status(`Prop ${file.name} added as ${id}: Add point under Move gives it points. It stays in this tab only.`);
  });
  picker('newCharacter', 'newCharacterInput', async ([file]) => {
    const id = await addCharacterFile(file.name, await file.arrayBuffer());
    rebuildFigures();
    changed();
    status(`${CHARACTERS[id].name} (${CHARACTERS[id].description}) is in the Character and Add menus as ${id}. It stays in this tab only.`);
  });
  picker('findFiles', 'findFilesInput', findFiles);
}
