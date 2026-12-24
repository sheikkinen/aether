// How the genital prop meets the body (B-29): for each figure wearing it in a scene, the prop's points that lie inside
// the body (behind its surface along the nearest body point's normal) and how far its seam (the points on its fixed
// base bone) stands off the body. Usage: node tools/genital-fit.mjs <scene.yaml> [...]; exits 1 when one is not clear.
import * as T from '../dist/vendor/three.module.js';
import {load} from '../dist/vendor/js-yaml.mjs';
import {readScene} from '../dist/scene.js';
import {renderSize} from '../dist/resolutions.js';
import {buildScene} from '../dist/build-scene.js';
import {loadPosesFromDisk} from '../node/poses.mjs';
import {loadModelsForScene} from '../node/models-node.mjs';
import {readFile} from 'node:fs/promises';

export const INSIDE = 0.006, GAP = 0.01, NEAR = 0.3;   // metres: deeper than INSIDE is inside, a seam over GAP is a gap

/** A skinned mesh's points in the world as posed, and (for the body) their normals from the posed triangles. */
function posedPoints(mesh, withNormals) {
  const count = mesh.geometry.attributes.position.count, out = new Float32Array(count * 3), p = new T.Vector3();
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < count; i++) mesh.localToWorld(mesh.getVertexPosition(i, p)).toArray(out, i * 3);
  if (!withNormals) return {position: out};
  const shape = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(out, 3)).setIndex(mesh.geometry.index);
  shape.computeVertexNormals();
  return {position: out, normal: shape.attributes.normal.array};
}

/** The fit of one figure's prop: {inside: points deeper than INSIDE, deepest (m), seam: the seam's widest gap (m)}. */
export function genitalFit(rig) {
  const prop = rig.actor.getObjectByName('Genital prop'), body = rig.actor.getObjectByName('Skin');
  if (!prop || !body) return null;
  const hidden = new Set(body.userData.genitalPoints ?? []), base = prop.skeleton.bones[0].getWorldPosition(new T.Vector3());
  const posed = posedPoints(body, true), near = [];
  for (let i = 0; i < posed.position.length / 3; i++) {
    if (hidden.has(i)) continue;
    const q = new T.Vector3().fromArray(posed.position, i * 3);
    if (q.distanceTo(base) < NEAR) near.push({q, n: new T.Vector3().fromArray(posed.normal, i * 3)});
  }
  const own = posedPoints(prop, false).position, {skinIndex, skinWeight} = prop.geometry.attributes;
  let inside = 0, deepest = 0, seam = 0;
  for (let i = 0; i < own.length / 3; i++) {
    const p = new T.Vector3().fromArray(own, i * 3);
    let best = null, distance = Infinity;
    for (const point of near) { const d = point.q.distanceToSquared(p); if (d < distance) { distance = d; best = point; } }
    if (!best) continue;
    const depth = -p.clone().sub(best.q).dot(best.n), onBase = skinIndex.getX(i) === 0 && skinWeight.getX(i) > 0.99;
    if (onBase) seam = Math.max(seam, Math.sqrt(distance));
    else if (depth > INSIDE && Math.sqrt(distance) < 0.05) { inside++; deepest = Math.max(deepest, depth); if (process.env.FIT_DEBUG) console.log('inside', skinIndex.getX(i), skinWeight.getX(i).toFixed(2), (depth * 100).toFixed(1), p.toArray().map(v => v.toFixed(3)).join(' ')); }
  }
  return {inside, deepest, seam};
}

/** Check each scene file: one line per figure wearing the prop. */
async function main(files) {
  await loadPosesFromDisk();
  let bad = 0;
  for (const file of files) {
    const raw = load(await readFile(file, 'utf8'));
    await loadModelsForScene(raw);
    const {rigs} = await buildScene(readScene(raw, renderSize));
    for (const [k, rig] of rigs.entries()) {
      const fit = genitalFit(rig);
      if (!fit) continue;
      const clear = fit.inside === 0 && fit.seam <= GAP;
      if (!clear) bad++;
      console.log(`${file} figure ${k + 1}: ${clear ? 'clear' : 'NOT CLEAR'}: ${fit.inside} points inside (deepest ${(fit.deepest * 100).toFixed(1)} cm), seam ${(fit.seam * 100).toFixed(1)} cm off`);
    }
  }
  process.exitCode = bad ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^([A-Z]):/, '/$1:')}`) await main(process.argv.slice(2));
