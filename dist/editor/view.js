// The 3D viewport: renderer, lights, floor, camera and the three passes (RGB, depth, pose).
import * as T from '../vendor/three.module.js';
import {SoftwareRenderer} from '../software.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {POSE_EDGES, posePoints} from '../rig.js';
import {sceneBounds} from '../scene.js';
import {$, editor, F, V} from './context.js';
import {rollCamera} from '../camera/roll.js';
import {lightStudio} from '../lights.js';

export let canvas = $('render');
export const poseCanvas = $('poseCanvas');
const viewport = $('viewport');
const overlayImage = $('overlay');
export let renderer;
export let software = false;   // true when WebGL is missing and the CPU renderer draws
export let camera;
export let controls;

try {
  renderer = new T.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
} catch {
  const replacement = document.createElement('canvas');
  replacement.id = 'render';
  canvas.replaceWith(replacement);
  canvas = replacement;
  renderer = new SoftwareRenderer(canvas);
  software = true;
}
renderer.setPixelRatio(1);
renderer.setClearColor(0x161e29);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

export const scene = new T.Scene();
const hemisphere = new T.HemisphereLight(0xe0ebff, 0x596473, 2.1), lamps = [];
scene.add(hemisphere);
for (const [color, power, position] of [[0xffe6be, 3.8, [2, 4, 3]], [0xb6d5ff, 2.2, [-3, 2, -3]], [0xd0e6ff, 1.3, [0, 3, -4]]]) {
  const light = new T.DirectionalLight(color, power);
  light.position.set(...position);
  scene.add(light);
  lamps.push(light);
}
const lampOf = lamp => ({intensity: lamp.intensity, color: lamp.color.clone(), position: lamp.position.clone()});
const STUDIO_LAMPS = {hemisphere: {intensity: hemisphere.intensity, color: hemisphere.color.clone()}, key: lampOf(lamps[0]), fill: lampOf(lamps[1])};

/** Light the viewport by the scene's lights (B-34): the first two lamps are key and fill, the sky lamp the ambient. */
export function applyLights(lights) {
  lightStudio({hemisphere, keyLamp: lamps[0], fillLamp: lamps[1]}, lights, STUDIO_LAMPS);
  scene.userData.lights = lights ?? null;   // the CPU renderer, when WebGL is missing
}
const floor = new T.GridHelper(12, 48, 0x546579, 0x2d3b4c);
floor.position.y = -.018;
scene.add(floor);

// Grey by distance from the camera, white nearest, between the uniforms low and high; follows skinned bodies.
const depthMaterial = new T.ShaderMaterial({
  uniforms: {low: {value: 0}, high: {value: 10}},
  vertexShader: `#include <common>
#include <skinning_pars_vertex>
varying float vD;void main(){
#include <skinbase_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vD=-mvPosition.z;}`,
  fragmentShader: `uniform float low;uniform float high;varying float vD;void main(){float g=clamp(1.0-(vD-low)/(high-low),0.,1.);gl_FragColor=vec4(vec3(g),1.);}`,
  side: T.DoubleSide,
});

// One colour per pose edge and per pose point, in the OpenPose order.
const POSE_COLOURS = ['#ff0000', '#ff5500', '#ffaa00', '#ffff00', '#aaff00', '#55ff00', '#00ff00', '#00ff55', '#00ffaa',
  '#00ffff', '#00aaff', '#0055ff', '#0000ff', '#5500ff', '#aa00ff', '#ff00ff', '#ff00aa', '#ff0055'];

/** The box around every figure, animal and prop. */
export function bounds() {
  return sceneBounds(editor.rigs, editor.animals, editor.props);
}

/** The output's width over its height. */
const aspect = () => editor.state.resolution[0] / editor.state.resolution[1];

/** Build the camera and its orbit controls from the scene's camera. */
export function cameraFromState() {
  if (controls) controls.dispose();
  const c = editor.state.camera, a = aspect();
  camera = c.projection === 'orthographic'
    ? new T.OrthographicCamera(-c.orthoScale * a / 2, c.orthoScale * a / 2, c.orthoScale / 2, -c.orthoScale / 2, .01, 100)
    : new T.PerspectiveCamera(c.fov, a, .01, 100);
  camera.position.copy(V(c.position));
  camera.lookAt(V(c.target));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  controls = new OrbitControls(camera, canvas);
  controls.target.copy(V(c.target));
  controls.enableDamping = false;
  controls.minDistance = .3;
  controls.maxDistance = 30;
  controls.update();
  aimCamera();
  controls.addEventListener('change', () => {
    if (editor.applying || editor.exportBusy) return;
    aimCamera();
    syncCamera();
    delete editor.state.camera.shot;   // moved by hand: the scene file says what is on screen (B-19)
    $('view').value = 'custom';
    draw();
  });
}

/** Aim the camera at the orbit target and roll it by the scene's roll (B-19); the orbit controls aim it unrolled. */
export function aimCamera() {
  camera.lookAt(controls.target);
  rollCamera(camera, editor.state.camera.roll);
}

/** Write the camera as the user has moved it back into the scene. */
export function syncCamera() {
  const c = editor.state.camera;
  c.position = camera.position.toArray();
  c.target = controls.target.toArray();
  if (camera.isOrthographicCamera) c.orthoScale = (camera.top - camera.bottom) / camera.zoom;
}

/** Set the camera's shape from the scene's resolution, field of view and orthographic size. */
export function updateProjection() {
  const a = aspect();
  if (camera.isPerspectiveCamera) {
    camera.aspect = a;
    camera.fov = editor.state.camera.fov;
  } else {
    const size = editor.state.camera.orthoScale;
    camera.zoom = 1;
    camera.left = -size * a / 2;
    camera.right = size * a / 2;
    camera.top = size / 2;
    camera.bottom = -size / 2;
  }
  camera.updateProjectionMatrix();
}

/** The nearest and farthest distance of the figures' box from the camera, with a margin, for the depth pass. */
function depthRange() {
  const b = bounds();
  camera.updateMatrixWorld(true);
  let low = Infinity, high = -Infinity;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const distance = -new T.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
    low = Math.min(low, distance);
    high = Math.max(high, distance);
  }
  return [Math.max(.01, low - .05), Math.max(low + .1, high + .1)];
}

/** The largest preview of the output's shape that fits the viewport. */
function viewportSize() {
  const a = aspect();
  let w = Math.max(1, viewport.clientWidth), h = Math.max(1, viewport.clientHeight);
  if (w / h > a) w = h * a;
  else h = w / a;
  return [Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))];
}

/** Draw every figure's OpenPose skeleton on a black picture. */
function drawPose(target, w, h) {
  target.width = w;
  target.height = h;
  const c = target.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  camera.updateMatrixWorld(true);
  c.lineCap = 'round';
  c.lineWidth = Math.max(3, Math.min(w, h) * .009);
  for (const rig of editor.rigs) {
    const points = posePoints(rig).map(point => {
      const q = point.clone().project(camera);
      return {x: (q.x + 1) * w / 2, y: (1 - q.y) * h / 2, visible: q.z >= -1 && q.z <= 1};
    });
    POSE_EDGES.forEach(([a, b], i) => {
      if (!points[a].visible || !points[b].visible) return;
      c.strokeStyle = POSE_COLOURS[i];
      c.beginPath();
      c.moveTo(points[a].x, points[a].y);
      c.lineTo(points[b].x, points[b].y);
      c.stroke();
    });
    points.forEach((point, i) => {
      if (!point.visible) return;
      c.fillStyle = POSE_COLOURS[i];
      c.beginPath();
      c.arc(point.x, point.y, Math.max(2, Math.min(w, h) * .006), 0, Math.PI * 2);
      c.fill();
    });
  }
}

/** Render one pass at w x h; an export (forExport) leaves out the floor, the joint markers and, unless withBackdrop
 * (Save view), the background. */
export function renderPass(pass, w, h, forExport = false, withBackdrop = false) {
  renderer.setSize(w, h, false);
  camera.updateMatrixWorld(true);
  const floorShown = floor.visible;
  floor.visible = pass === 'rgb' && !forExport && editor.state.floor;
  editor.rigs.forEach((rig, i) => {
    rig.markers.visible = i === editor.state.active && pass === 'rgb' && !forExport && editor.state.skeleton;
  });
  if (editor.guides) editor.guides.visible = pass === 'rgb' && !forExport;   // missed constraints' red lines (B-18)
  if (pass === 'depth') {
    const [low, high] = depthRange();
    depthMaterial.uniforms.low.value = low;
    depthMaterial.uniforms.high.value = high;
    scene.overrideMaterial = depthMaterial;
    renderer.setClearColor(0x000000);
  } else {
    scene.overrideMaterial = null;
    renderer.setClearColor(pass === 'pose' ? 0x000000 : 0x161e29);
  }
  if (pass === 'rgb' && (!forExport || withBackdrop) && editor.backdrop) scene.background = editor.backdrop;
  if (pass !== 'pose') renderer.render(scene, camera);
  scene.overrideMaterial = null;
  scene.background = null;
  floor.visible = floorShown;
  for (const rig of editor.rigs) rig.markers.visible = false;
  if (pass === 'pose') drawPose(poseCanvas, w, h);
}

/** Lay the overlay picture exactly over the rendered preview. */
function placeOverlay(w, h) {
  const overlay = editor.state.overlay;
  overlayImage.hidden = !(editor.pictures.overlay && overlay && overlay.shown);
  Object.assign(overlayImage.style, {width: w + 'px', height: h + 'px', left: canvas.offsetLeft + 'px', top: canvas.offsetTop + 'px',
    opacity: overlay ? overlay.opacity : 1});
}

/** Render the viewport's pass at preview size. */
export function draw() {
  if (!camera || editor.exportBusy) return;
  editor.onDraw?.();   // the Constraints card measures again (B-18)
  let [w, h] = viewportSize();
  if (software && w > 800) {
    h = Math.round(h * 800 / w);
    w = 800;
  }
  const {mode} = editor;
  renderPass(mode, w, h);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  canvas.style.opacity = mode === 'pose' ? '0' : '1';
  poseCanvas.style.width = w + 'px';
  poseCanvas.style.height = h + 'px';
  poseCanvas.style.display = mode === 'pose' ? 'block' : 'none';
  placeOverlay(w, h);
  $('renderSize').textContent = w + ' × ' + h + ' preview';
  $('modeLabel').textContent = editor.state.camera.projection.toUpperCase() + ' / ' + mode.toUpperCase() + (software ? ' / CPU' : '');
}

/** Where each named view puts the camera, at distance d from the figures' centre. */
const VIEW_PLACES = {front: d => [0, 0, d], side: d => [d, 0, 0], back: d => [0, 0, -d], top: d => [0, d, .001],
  head: d => [0, Math.max(.43, d * .14), -d * .84]};

/** Frame the figures from a named view (front, side, back, top, head, or studio for any other name). */
export function viewPreset(view) {
  const state = editor.state, b = bounds(), center = b.getCenter(new T.Vector3()), size = b.getSize(new T.Vector3());
  const d = Math.max(size.x / aspect(), size.y, size.z) * 1.45;
  const place = VIEW_PLACES[view]?.(d) ?? [d * .72, d * .42, d * .82];
  state.camera.position = center.clone().add(V(place)).toArray();
  state.camera.target = center.toArray();
  // a lone figure lying on its back is seen from beyond its head, low
  if (view === 'head' && state.figures.length === 1 && Math.abs(F().joints.root[0] + 90) < 20) {
    state.camera.position = [0, 1.05, b.min.z - 2.0];
    state.camera.target = [0, .48, center.z];
  }
  state.camera.orthoScale = Math.max(size.y, size.x / aspect(), size.z) * 1.20;
  delete state.camera.shot;   // a named view is upright and no longer the shot (B-19)
  delete state.camera.roll;
  editor.applying = true;
  cameraFromState();
  editor.applying = false;
  $('view').value = view;
  draw();
}

/** Redraw whenever the viewport changes size. */
export function followViewportSize() {
  new ResizeObserver(draw).observe(viewport);
}
