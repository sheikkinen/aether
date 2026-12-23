// The Contact points list of a prop (B-20): its named points with a kind (pin, rest or grip) and a facing, the model's
// and the scene's own. Add point waits for one click on the prop: the point is where the click meets its surface and
// the facing is the surface's normal there, both in the prop's own frame. A model's point edited here is copied into
// the scene's `points:` (the model's list is never changed); a scene point can be removed.
import * as T from '../vendor/three.module.js';
import {CONTACT_KINDS, contactPoint, propPoints, SCENE_PROPS} from '../scene-props.js';
import {editor, status} from './context.js';
import {camera, canvas, draw} from './view.js';

let adding = null;   // while waiting for a click: the prop's index in the scene list
const round = n => Math.round(n * 1000) / 1000;

/** The point where a click meets a prop's surface and the normal there, in the prop's frame; null on a miss. */
export function surfacePick(prop, ray) {
  const hit = ray.intersectObject(prop.actor, true)[0];
  if (!hit?.face) return null;
  prop.actor.updateMatrixWorld(true);
  const toProp = prop.actor.matrixWorld.clone().invert(), at = prop.actor.worldToLocal(hit.point.clone());
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(toProp).normalize();
  return {at: at.toArray().map(round), facing: normal.toArray().map(round)};
}

/** A name not yet used on the prop: point1, point2, ... */
function freeName(entry) {
  const taken = new Set(Object.keys(propPoints(entry)));
  let n = 1;
  while (taken.has('point' + n)) n++;
  return 'point' + n;
}

/** Write one point into the scene's own list (copying a model point the first time it is changed). */
function setPoint(entry, name, point) {
  entry.points = {...(entry.points ?? {}), [name]: point};
  draw();
}

/** One row: name, kind menu, facing, and remove for a scene point. */
function pointRow(entry, name, refresh) {
  const point = contactPoint(propPoints(entry)[name]), row = document.createElement('div'), label = document.createElement('span');
  row.className = 'constraint met';
  label.textContent = `${name} [${point.at.map(n => n.toFixed(2)).join(', ')}]` + (point.facing ? ` facing [${point.facing.map(n => n.toFixed(2)).join(', ')}]` : '');
  const kind = document.createElement('select');
  kind.setAttribute('aria-label', `Kind of ${name}`);
  kind.style.width = 'auto';
  kind.replaceChildren(...['plain', ...CONTACT_KINDS].map(value => Object.assign(document.createElement('option'), {value, textContent: value})));
  kind.value = point.kind ?? 'plain';
  kind.onchange = () => {
    setPoint(entry, name, kind.value === 'plain' ? point.at : {at: point.at, kind: kind.value, facing: point.facing ?? [0, 0, 1]});
    refresh();
  };
  row.append(label, kind);
  if (entry.points?.[name] !== undefined) {
    const remove = Object.assign(document.createElement('button'), {textContent: '×', title: `Remove ${name} from this scene`, className: 'subdued'});
    remove.onclick = () => {
      const {[name]: gone, ...rest} = entry.points;
      if (Object.keys(rest).length) entry.points = rest; else delete entry.points;
      draw();
      refresh();
    };
    row.append(remove);
  }
  return row;
}

/** The Contact points block of a prop's panel, put into `box`. */
export function contactPointControls(box, entry, index) {
  const refresh = () => contactPointControls(box, entry, index), heading = document.createElement('label');
  heading.textContent = 'Contact points';
  const list = document.createElement('div');
  list.replaceChildren(...Object.keys(propPoints(entry)).map(name => pointRow(entry, name, refresh)));
  const add = Object.assign(document.createElement('button'), {textContent: 'Add point', title: 'Click on the prop to place a contact point'});
  add.onclick = () => {
    adding = {index, entry, refresh};
    status(`Click on the ${SCENE_PROPS[entry.model].name} where the point goes (Esc stops)`);
  };
  box.replaceChildren(heading, list, add);
}

/** Take the click that places a new point, when one is awaited; returns whether it was taken. */
function takeClick(event) {
  if (!adding) return false;
  const rect = canvas.getBoundingClientRect(), ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
  const picked = surfacePick(editor.props[adding.index], ray);
  if (!picked) { status('That click missed the prop; click on it, or Esc', true); return true; }
  const name = freeName(adding.entry), {entry, refresh} = adding;
  adding = null;
  setPoint(entry, name, {at: picked.at, kind: 'pin', facing: picked.facing});
  status(`Added ${name}: a pin facing [${picked.facing.join(', ')}]; change its kind in the list`);
  refresh();
  return true;
}

/** Listen for the Add point click and Esc. */
export function setupContactPoints() {
  let down = null;
  canvas.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
  canvas.addEventListener('pointerup', event => {
    if (adding && down && Math.hypot(event.clientX - down[0], event.clientY - down[1]) < 4) takeClick(event);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && adding) { adding = null; status('Adding a point stopped'); } });
}
