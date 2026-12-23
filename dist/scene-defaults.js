// The scene's defaults (B-23): every key a hand-written scene may leave out, filled in before the scene is checked,
// and left out again when a scene is written. The smallest scene is figures with a character and a name, a few
// constraints and `camera: {shot: ...}`. A file that writes every key reads exactly as before.

export const DEFAULT_RESOLUTION = Object.freeze([1536, 1024]);
const STANDING_ROOT = 0.99;    // the root's height with every joint at rest: the feet on the floor
const SPACING = 1.2;           // metres between figures placed by default, side by side along x
const CAMERA = Object.freeze({projection: 'perspective', orthoScale: 3.6, fov: 42});
const FLAGS = Object.freeze({halo: true, floor: true, skeleton: false});

/** Where figure `index` of `count` stands when its file gives no position: side by side, centred, feet on the floor. */
export function defaultPosition(index, count) {
  return [Math.round((index - (count - 1) / 2) * SPACING * 1000) / 1000, STANDING_ROOT, 0];
}

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

/** A figure with its position and joints filled in when absent (other values are checked later as written). */
function figureWithDefaults(figure, index, count) {
  if (!isObject(figure)) return figure;
  return {...figure, position: figure.position ?? defaultPosition(index, count), joints: figure.joints ?? {}};
}

/** A camera with its projection, size and lens filled in; no camera at all frames the whole scene. */
function cameraWithDefaults(camera) {
  if (camera === undefined) return {shot: 'extreme-wide'};
  if (!isObject(camera)) return camera;
  return camera.shot === undefined ? {...CAMERA, ...camera} : {projection: CAMERA.projection, orthoScale: CAMERA.orthoScale, ...camera};
}

/** A parsed scene with every left-out key filled in; anything that is not a scene comes back unchanged. */
export function withDefaults(raw) {
  if (!isObject(raw)) return raw;
  const version = raw.version ?? (raw.figures ? 2 : undefined), filled = {...FLAGS, resolution: DEFAULT_RESOLUTION.slice(), ...raw, version};
  filled.camera = cameraWithDefaults(raw.camera);
  if (version === 2 && Array.isArray(raw.figures)) {
    filled.active = raw.active ?? 0;
    filled.figures = raw.figures.map((figure, i) => figureWithDefaults(figure, i, raw.figures.length));
  }
  return filled;
}

const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((value, i) => value === b[i]);

/** A figure as written: its joints only where turned, and no preset when it is custom. */
function figureForFile(figure) {
  const {preset, joints, ...rest} = figure, turned = Object.entries(joints ?? {}).filter(([, angles]) => angles.some(Boolean));
  return {...rest, ...(preset && preset !== 'custom' ? {preset} : {}), ...(turned.length ? {joints: Object.fromEntries(turned)} : {})};
}

/** A camera as written: no projection or size when they are the defaults. */
function cameraForFile(camera) {
  const written = {...camera};
  if (written.projection === CAMERA.projection) delete written.projection;
  if (written.orthoScale === CAMERA.orthoScale) delete written.orthoScale;
  return written;
}

/** A checked scene as it is saved: every key that holds its default left out, so the file reads as written. */
export function sceneForFile(scene) {
  const {version, active, figures, resolution, camera, ...rest} = scene, written = {};
  for (const [key, value] of Object.entries(FLAGS)) if (rest[key] === value) delete rest[key];
  if (!sameList(resolution, DEFAULT_RESOLUTION)) written.resolution = resolution;
  if (active) written.active = active;
  return {figures: figures.map(figureForFile), ...written, ...rest, ...(camera ? {camera: cameraForFile(camera)} : {})};
}
