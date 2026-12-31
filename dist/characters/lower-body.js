// A human body without its legs (B-39): the mermaid's tail and the centaur's horse take their place. The legs are the
// triangles whose every corner hangs mostly from a leg bone (thigh, shin, foot, toe); the bones stay, so the rig, its
// poses and its motions are the same as the whole body's.

const LEG_BONE = /^(Thigh|Shin|Foot)\.[LR]$|^(ball|toe)_[lr]$/i;

/** Each point's heaviest bone, as an index into the model's bones. */
function heaviestBones(arrays) {
  const count = arrays.position.length / 3, heaviest = new Uint16Array(count);
  for (let v = 0; v < count; v++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (arrays.skinWeight[v * 4 + k] > arrays.skinWeight[v * 4 + best]) best = k;
    heaviest[v] = arrays.skinIndex[v * 4 + best];
  }
  return heaviest;
}

/** The model with its legs' triangles taken away (those wholly below `legsBelow`, model units, when given: the tops
 * of the thighs kept), and every triangle wholly below `below`: what a tail covers. */
export function withoutLegs(model, below = -Infinity, legsBelow = Infinity) {
  const {arrays, bones} = model, heaviest = heaviestBones(arrays);
  const legs = new Set(bones.flatMap((bone, i) => LEG_BONE.test(bone.name) ? [i] : []));
  const kept = [];
  for (let t = 0; t < arrays.index.length; t += 3) {
    const corners = [arrays.index[t], arrays.index[t + 1], arrays.index[t + 2]];
    const under = height => corners.every(v => arrays.position[v * 3 + 1] < height);
    const leg = (corners.every(v => legs.has(heaviest[v])) && under(legsBelow)) || under(below);
    if (!leg) kept.push(...corners);
  }
  return {...model, arrays: {...arrays, index: Uint32Array.from(kept)}};
}

/** A bone's rest head in model units, by name. */
export function boneHead(model, name) {
  const bone = model.bones.find(each => each.name === name);
  if (!bone) throw Error(`the body has no ${name} bone`);
  return bone.head.slice();
}

/** The body's own skin mesh on a built rig (skinned.js names it Skin). */
export function skinOf(rig) {
  let found = null;
  rig.actor.traverse(node => { if (!found && node.isSkinnedMesh && node.name === 'Skin') found = node; });
  return found;
}
