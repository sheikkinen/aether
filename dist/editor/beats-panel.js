// The Beats card (B-23), under Viewpoints and folded at start: the scene's shot list. Each beat shows its name and shot,
// View frames the camera on its shot, and Remove takes it out. Add this beat keeps the camera's shot (set in Viewpoints)
// under a name, with or without narration. A beat's own constraints and animals are written in the scene file and
// solved by `node render.mjs scene.yaml out/ --beats`; View says when a beat has them.
import {MAX_BEATS} from '../beats.js';
import {readShot} from '../camera/shots.js';
import {$, editor, status} from './context.js';
import {shotWords, solveViewpoint} from './viewpoints-panel.js';

/** A beat's shot as one line, whether it was written as words or as a shot object. */
const shotLine = shot => typeof shot === 'string' ? shot : shotWords(shot);

/** Frame the camera on a beat's shot; a beat with its own constraints or animals says that render --beats solves them. */
function viewBeat(beat, after) {
  try {
    editor.state.camera.shot = readShot(beat.shot, editor.state);
    solveViewpoint(after);
    const own = (beat.constraints?.length ?? 0) + (beat.animals?.length ?? 0);
    status(`Beat ${beat.name}: ${shotLine(beat.shot)}` + (own ? ` · its ${own} own constraint(s) and animal(s) are solved by render.mjs --beats` : ''));
  } catch (error) {
    status(error.message, true);
  }
}

/** Take a beat out of the scene. */
function removeBeat(index) {
  const [gone] = editor.state.beats.splice(index, 1);
  if (!editor.state.beats.length) delete editor.state.beats;
  status(`Beat ${gone.name} removed`);
  beatControls();
}

/** Keep the camera's shot as a new beat under the typed name. */
function addBeat() {
  const name = $('beatName').value.trim(), beats = editor.state.beats ?? [], shot = editor.state.camera.shot;
  if (!shot) return status('Choose a shot in Viewpoints first: a beat keeps the camera\'s shot', true);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(name)) return status('A beat\'s name is 1-40 letters, digits, - or _ (it names its output folder)', true);
  if (beats.some(beat => beat.name === name)) return status(`Another beat is already called ${name}`, true);
  if (beats.length >= MAX_BEATS) return status(`A scene holds at most ${MAX_BEATS} beats`, true);
  editor.state.beats = [...beats, {name, shot: shotWords(shot), ...($('beatNarration').checked ? {narration: true} : {})}];
  $('beatName').value = '';
  $('beatNarration').checked = false;
  status(`Beat ${name} added: ${shotWords(shot)}`);
  beatControls();
}

/** Show the scene's beats, each with View and Remove. */
export function beatControls() {
  const beats = editor.state?.beats ?? [];
  $('beatList').replaceChildren(...beats.map((beat, index) => {
    const row = document.createElement('div'), text = document.createElement('span'), view = document.createElement('button'), remove = document.createElement('button');
    row.className = 'constraint met';
    text.textContent = `${index + 1}. ${beat.name}: ${shotLine(beat.shot)}${beat.narration ? ' · narration' : ''}`;
    Object.assign(view, {textContent: 'View', title: 'Frame the camera on this beat\'s shot', className: 'subdued', onclick: () => viewBeat(beat, beatControls.after)});
    Object.assign(remove, {textContent: '×', title: 'Remove this beat', className: 'subdued', onclick: () => removeBeat(index)});
    row.append(text, view, remove);
    return row;
  }));
  $('beatNote').textContent = beats.length ? `${beats.length} of ${MAX_BEATS} beats: node render.mjs scene.yaml out/ --beats renders each into its own folder`
    : 'None yet: set a shot in Viewpoints, name it and Add this beat, or write beats: in the scene YAML.';
}

/** Wire the card; `after` refreshes the side panels once a beat's shot is framed. The list follows every draw. */
export function setupBeats(after) {
  beatControls.after = after;
  $('beatAdd').onclick = addBeat;
  const before = editor.onDraw;
  editor.onDraw = () => { before?.(); beatControls(); };
}
