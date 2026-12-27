// A figure's mouth shape (`mouth: D`): the mouth-shape letters lip sync uses (Rhubarb's A-H and X), shown on a skinned
// body whose model has a mouth file beside it (<model>.mouth.json: {shapes: {B: {points, moves}}}, made from the body's
// own face keys, so no seam), with the mouth's inside, teeth and tongue when the file has them. A body without one takes
// the word and is reported, never refused.

/** The mouth shapes a scene may name, with the sounds they say. A and X are the closed mouth. */
export const MOUTH_SHAPES = Object.freeze({
  A: 'closed: M, B, P', B: 'teeth nearly together: K, S, T, EE', C: 'open: EH, AE', D: 'wide open: AA', E: 'rounded: AO, ER',
  F: 'puckered: OO, W', G: 'lower lip under the teeth: F, V', H: 'tongue up: L', X: 'at rest',
});
const WORDS = Object.keys(MOUTH_SHAPES);

/** A figure's `mouth:` checked: one shape letter. */
export function readMouth(mouth, who) {
  if (mouth === undefined) return {};
  if (typeof mouth !== 'string' || !WORDS.includes(mouth)) throw Error(`${who}: mouth is one of ${WORDS.join(', ')} (${WORDS.map(w => `${w} ${MOUTH_SHAPES[w]}`).join('; ')})`);
  return {mouth};
}

/** Give a skinned body its mouth: the mouth file's shapes as morph targets on the skin (`mesh` and the meshes sharing
 * its points, `shared`), over `count` points; its lining triangles drawn in their own colour; its parts (teeth, tongue)
 * as meshes held by the bone `head`. Returns the function that shows one shape (a letter, or null: closed). */
export function addMouth(T, {mesh, shared = [], head}, mouth, count) {
  const letters = Object.keys(mouth.shapes), targets = letters.map(letter => {
    const {points, moves} = mouth.shapes[letter], dense = new Float32Array(count * 3);
    points.forEach((p, i) => { for (let k = 0; k < 3; k++) dense[p * 3 + k] += moves[i * 3 + k]; });
    return new T.BufferAttribute(dense, 3);
  });
  const morphed = [mesh, ...shared].map(part => shapeOn(part, targets));
  if (mouth.lining) morphed.push(liningOf(T, mesh, mouth.lining, targets));
  for (const part of mouth.parts ? Object.entries(mouth.parts) : []) morphed.push(partMesh(T, mesh, head, part, letters));
  return function showMouth(shape) {
    for (const part of morphed) letters.forEach((letter, i) => { part.morphTargetInfluences[i] = letter === shape ? 1 : 0; });
  };
}

/** A mesh made ready for the shapes' morph targets. */
function shapeOn(part, targets) {
  part.geometry.morphAttributes.position = targets;
  part.geometry.morphTargetsRelative = true;
  part.updateMorphTargets();
  return part;
}

/** A plain colour that stays, seen, under every look of the figure (texture.js). */
const ownColour = (T, [r, g, b]) => Object.assign(new T.MeshStandardMaterial({color: new T.Color().setRGB(r, g, b, T.SRGBColorSpace), roughness: 0.6}),
  {userData: {ownColour: true}});

/** The lining: the skin's own points, its lining triangles taken out of the skin and drawn in the lining's colour. */
function liningOf(T, mesh, {colour, triangles}, targets) {
  const index = mesh.geometry.index.array, inside = new Set(triangles), kept = [], lined = [];
  for (let t = 0; t < index.length / 3; t++) (inside.has(t) ? lined : kept).push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  mesh.geometry.setIndex(new T.BufferAttribute(Uint32Array.from(kept), 1));
  const geometry = new T.BufferGeometry();
  for (const name of Object.keys(mesh.geometry.attributes)) if (name !== 'uv') geometry.setAttribute(name, mesh.geometry.attributes[name]);   // no UVs: the skin picture is not painted on it
  geometry.setIndex(new T.BufferAttribute(Uint32Array.from(lined), 1));
  const lining = new T.SkinnedMesh(geometry, ownColour(T, colour));
  lining.name = 'Mouth lining'; lining.frustumCulled = false;
  mesh.parent.add(lining);
  lining.bind(mesh.skeleton, mesh.bindMatrix);
  return shapeOn(lining, targets);
}

/** A part of the mouth (teeth, tongue): its own points held wholly by the head bone, with its own moves per shape. */
function partMesh(T, mesh, head, [name, {colour, points, triangles, shapes}], letters) {
  const n = points.length / 3, geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(Float32Array.from(points), 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(n * 4).map((_, i) => i % 4 ? 0 : head), 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(new Float32Array(n * 4).map((_, i) => i % 4 ? 0 : 1), 4));
  geometry.setIndex(new T.BufferAttribute(Uint32Array.from(triangles), 1));
  geometry.computeVertexNormals();
  const part = new T.SkinnedMesh(geometry, ownColour(T, colour));
  part.name = `Mouth ${name}`; part.frustumCulled = false;
  mesh.parent.add(part);
  part.bind(mesh.skeleton, mesh.bindMatrix);
  return shapeOn(part, letters.map(letter => new T.BufferAttribute(Float32Array.from(shapes[letter] ?? new Array(points.length).fill(0)), 3)));
}

/** One `mouth:` line for each figure that names a shape its body cannot show (no mouth file). `rigs` are the scene's
 * built figures. */
export function mouthLines(figures, rigs) {
  return figures.flatMap((figure, i) => figure.mouth && !rigs[i]?.mouthShown
    ? [`mouth: ${figure.name ?? `Figure ${i + 1}`} has no mouth shapes, so mouth ${figure.mouth} is not shown`] : []);
}
