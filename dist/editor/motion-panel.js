// The figure's motion (brief 948, addenda 10 and 11): a move menu over the library and imported files, and a moment
// slider, as an animal has; moving them reads the pose again. Hand edits to the joints are kept until then.
// Below panels.js, which passes in what to redraw.
import {motionClip, motionKey, poseFigureAt, readMotion} from '../import/motion.js';
import {$, editor, F, status} from './context.js';
import {range} from './range.js';
import {moveLabel} from '../motion-library.js';

/** The selected figure's motion controls in their panel: one move menu over every open motion (the library and files
 * imported this session, grouped by file), the moment slider and Clear. `moved` redraws the figure while the moment
 * moves; `settled` redraws every panel once it rests. */
export function motionPanel({moved, settled}) {
  const panel = $('figureMotion'), figure = F(), entry = figure.motion;
  panel.replaceChildren();
  const motion = entry && editor.motions[motionKey(entry.file)], open = Object.entries(editor.motions);
  if (entry && !motion) {
    const head = note('Motion ');
    head.append(Object.assign(document.createElement('b'), {textContent: entry.file.split(/[\\/]/).pop() + ' (load it again)'}));
    panel.append(head);
  }
  if (!open.length) {
    if (!entry) panel.append(note('Import a BVH, glTF or GLB motion, or fetch the library (tools/fetch-motions.mjs), to scrub this figure through a move.'));
  } else panel.append(moveMenu(figure, open, moved, settled));
  if (!motion) return;
  const clip = motionClip(motion, entry.clip);
  range(panel, 'Moment s', 0, Math.max(0.01, clip.duration), 0.01, Math.min(entry.time, clip.duration), value => {
    entry.time = value;
    poseAndShow(figure, motion, moved);
  }, settled);
  const clear = Object.assign(document.createElement('button'), {textContent: 'Clear motion', className: 'subdued',
    title: 'Keep the pose as it is and forget the motion file'});
  clear.onclick = () => {
    delete figure.motion;
    settled();
    status('The pose stays; the motion is cleared');
  };
  panel.append(clear);
}

/** The move menu: "No move" and every move of every open motion, grouped by its file; choosing one poses the figure at
 * the start of that move. */
function moveMenu(figure, open, moved, settled) {
  const menu = document.createElement('select');
  menu.setAttribute('aria-label', 'Move');
  menu.append(new Option(figure.motion ? 'Keep this pose (no move)' : 'Choose a move…', ''));
  for (const [key, motion] of open) {
    const group = document.createElement('optgroup');
    group.label = motion.title ?? motion.name.split(/[\\/]/).pop();
    group.append(...motion.clips.map(clip => new Option(moveLabel(clip.name), key + '\n' + clip.name)));
    menu.append(group);
  }
  const current = figure.motion && editor.motions[motionKey(figure.motion.file)];
  menu.value = current ? motionKey(figure.motion.file) + '\n' + motionClip(current, figure.motion.clip).name : '';
  menu.onchange = () => {
    if (!menu.value) {
      delete figure.motion;
      settled();
      return;
    }
    const [key, clip] = menu.value.split('\n'), motion = editor.motions[key];
    figure.motion = {file: motion.name.split(/[\\/]/).pop(), clip, time: 0};
    poseAndShow(figure, motion, moved);
    settled();
    status(moveLabel(clip) + ' from ' + (motion.title ?? figure.motion.file));
  };
  const section = document.createElement('section');
  section.append(menu);
  return section;
}

/** A short line of text. */
function note(text) {
  return Object.assign(document.createElement('p'), {className: 'note', textContent: text});
}

/** Read the figure's pose at its moment and show it. */
function poseAndShow(figure, motion, moved) {
  poseFigureAt(figure, motion);
  figure.preset = 'custom';
  moved();
}

/** Give the selected figure a motion file (from Import): kept by its name, the figure posed at the start of its first
 * move. Gives the importer's result for the status line. */
export async function takeMotion(file) {
  const motion = await readMotion(file.name, new Uint8Array(await file.arrayBuffer()));
  editor.motions[motionKey(file.name)] = motion;
  const figure = F();
  figure.motion = {file: file.name, clip: motion.clips[0].name, time: 0};
  figure.name = file.name.replace(/\.[^.]+$/, '');
  figure.preset = 'custom';
  return {motion, pose: poseFigureAt(figure, motion)};
}

/** Read the motions a newly loaded scene's figures name and that are not open yet: a file chosen with the scene by its
 * name, else the studio's motions/ folder. The figures keep their saved joints. Gives the names still missing. */
export async function findSceneMotions(chosen = []) {
  const missing = new Set();
  for (const figure of editor.state.figures) {
    const key = figure.motion && motionKey(figure.motion.file);
    if (!key || editor.motions[key]) continue;
    const picked = chosen.find(file => motionKey(file.name) === key);
    let bytes = picked ? new Uint8Array(await picked.arrayBuffer()) : null;
    if (!bytes) {
      const answer = await fetch('motions/' + encodeURIComponent(figure.motion.file.split(/[\\/]/).pop())).catch(() => null);
      if (answer?.ok) bytes = new Uint8Array(await answer.arrayBuffer());
    }
    if (bytes) editor.motions[key] = await readMotion(figure.motion.file, bytes);
    else missing.add(figure.motion.file);
  }
  return [...missing];
}
