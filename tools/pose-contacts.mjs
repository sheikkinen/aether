// Measure where a pose meets the floor: the lowest point of each body part, for every character.
//   node tools/pose-contacts.mjs <pose in dist/poses/> [character ...]
// A part is the meshes hung on one joint (feet on the ankles, shins on the knees, hands on the wrists, the trunk on the
// spine and root). Heights are in metres above the floor (y = 0); a negative height sinks into it.
import * as T from '../dist/vendor/three.module.js';
import {PRESETS} from '../dist/rig.js';
import {CHARACTERS, createCharacterRig} from '../dist/characters.js';
import {newScene, placeFigure} from '../dist/scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';

// A limb's length along its joint's -y; the part's points nearer the joint than half of it are '<joint>:near', the rest
// '<joint>:far', so a shin lying flat shows both its knee end and its ankle end on the floor; a foot (along the
// ankle's +z) splits into '<ankle>:heel' and '<ankle>:toes'.
const LENGTHS = {shoulder: 0.285, elbow: 0.25, hip: 0.41, knee: 0.41};

/** The lowest world height of the visible meshes owned by each joint (its nearest joint ancestor), split near/far. */
export function partLows(rig) {
  rig.actor.updateMatrixWorld(true);
  const owners = new Map(Object.entries(rig.joints).map(([id, group]) => [group, id]));
  const lows = {};
  const point = new T.Vector3();
  const local = new T.Vector3();
  const lower = (id, y) => { lows[id] = Math.min(lows[id] ?? Infinity, y); };
  rig.actor.traverseVisible(node => {
    if (!node.isMesh) return;
    let owner = node.parent;
    while (owner && !owners.has(owner)) owner = owner.parent;
    const worn = [node.material].flat().some(material => material.userData?.clothing);
    const id = worn ? 'clothing' : owner ? owners.get(owner) : 'body';
    const length = LENGTHS[id.replace(/[LR]$/, '')];
    const positions = node.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
      lower(id, point.y);
      if (length) lower(id + (owner.worldToLocal(local.copy(point)).y > -length / 2 ? ':near' : ':far'), point.y);
      if (id.startsWith('ankle')) lower(id + (owner.worldToLocal(local.copy(point)).z > 0.1 ? ':toes' : ':heel'), point.y);
    }
  });
  return lows;
}

/** Pose one character in a pose of dist/poses/ and give its part heights. */
export function poseContacts(poseKey, character) {
  const scene = newScene(poseKey, character);
  const figure = scene.figures[0];
  const rig = createCharacterRig(figure.character);
  placeFigure(rig, figure, false);
  return partLows(rig);
}

const PARTS = {heels: ['ankleL:heel', 'ankleR:heel'], toes: ['ankleL:toes', 'ankleR:toes'], knees: ['kneeL:near', 'kneeR:near'], 'shin ends': ['kneeL:far', 'kneeR:far'],
  thighs: ['hipL', 'hipR'], hands: ['wristL', 'wristR'], elbows: ['elbowL:near', 'elbowR:near'], chest: ['spine'],
  pelvis: ['root'], head: ['head'], body: ['body'], clothing: ['clothing']};

/** The lowest body height (clothing aside) and one line of part heights. */
export function contactLine(lows) {
  const lowest = Math.min(...Object.entries(lows).filter(([id]) => id !== 'clothing' && !id.includes(':')).map(([, low]) => low));
  const parts = Object.entries(PARTS).map(([name, ids]) => {
    const heights = ids.filter(id => id in lows).map(id => lows[id].toFixed(3));
    return heights.length ? `${name} ${heights.join('/')}` : null;
  }).filter(Boolean);
  return {lowest, line: `lowest body ${lowest.toFixed(3)} | ${parts.join(' | ')}`};
}

const isMain = import.meta.url === new URL(process.argv[1], 'file:').href || process.argv[1]?.endsWith('pose-contacts.mjs');
if (isMain) {
  await loadPosesFromDisk();
  const [poseKey, ...asked] = process.argv.slice(2);
  if (!Object.hasOwn(PRESETS, poseKey ?? '')) {
    console.log('Usage: node tools/pose-contacts.mjs <pose> [character ...]; poses: ' + Object.keys(PRESETS).join(', '));
    process.exit(poseKey ? 1 : 0);
  }
  for (const character of asked.length ? asked : Object.keys(CHARACTERS)) {
    console.log(`${character.padEnd(8)} ${contactLine(poseContacts(poseKey, character)).line}`);
  }
}
