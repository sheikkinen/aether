// The fingers of a skinned body (B-25): found by their shape, never their names (Conan's are index_01_l.., the women's
// finger1-1.L.. behind metacarpals), and turned to a grip (grips.js). A finger is a chain of three bones under a hand;
// the one whose root is nearest the wrist is the thumb; the others run across the hand from the little finger (root
// farthest from the thumb's) to the index; the palm is the side the thumb's tip lies on. Only the three chain bones turn: a metacarpal keeps its turn.
import {FINGER_NAMES, GRIPS, gripOf} from './grips.js';

const FINGER_SPREAD = 15, THUMB_SPREAD = 22;   // degrees each finger turns per finger away from the middle one; the thumb's

/** The hands of a model's bones (`bones`: name, parent index, head; `roots`: [{bone, side: 'L'|'R'}], the bones the
 * caller knows as hands: a body's wrist bones, or a hand prop's root, B-26). Names are never read. For each root whose
 * bones below hold exactly five chains of three: {hand, side, thumb, fingers (little first), chains (bone indices, root
 * first), palm (its normal toward the palm), normal (the same line unsigned, which the fan turns about), across}. */
export function fingerChains(T, bones, roots) {
  const at = i => new T.Vector3(...bones[i].head);
  const kids = bones.map((_, i) => bones.flatMap((b, j) => b.parent === i ? [j] : []));
  const chainEnd = i => kids[i].length === 1 && kids[kids[i][0]].length === 1 && !kids[kids[kids[i][0]][0]].length;
  const chainOf = i => [i, kids[i][0], kids[kids[i][0]][0]];
  return roots.flatMap(({bone: h, side}) => {
    const roots = [], walk = i => kids[i].forEach(k => chainEnd(k) ? roots.push(k) : walk(k));
    walk(h);
    if (roots.length !== 5) return [];
    const wrist = at(h), tip = i => at(chainOf(i)[2]);
    roots.sort((a, b) => at(a).distanceTo(wrist) - at(b).distanceTo(wrist));
    const [thumb, ...fingers] = roots, forward = new T.Vector3();
    fingers.forEach(i => forward.add(tip(i).sub(at(i))));
    const fromThumb = i => at(i).distanceTo(at(thumb));
    fingers.sort((a, b) => fromThumb(b) - fromThumb(a));   // little finger first, index (the root beside the thumb's) last
    const across = at(fingers[3]).sub(at(fingers[0])), normal = across.clone().cross(forward).normalize();
    const middle = fingers.reduce((sum, i) => sum.add(at(i)), new T.Vector3()).divideScalar(4);
    const palm = normal.clone().multiplyScalar(Math.sign(tip(thumb).sub(middle).dot(normal)) || 1);
    return [{hand: h, side, thumb, fingers, chains: Object.fromEntries([[thumb, chainOf(thumb)], ...fingers.map(i => [i, chainOf(i)])]), palm, normal, across}];
  });
}

/** The curl of each bone of a finger under a grip: its own row, else the fingers' (or the thumb's). */
function curlsOf(grip, finger) {
  return grip[finger] ?? (finger === 'thumb' ? grip.thumb : grip.fingers);
}

/** Each bone's turn in the model's rest frame for a figure's hands (a grip word or {left, right}): a finger root fans
 * about the palm's normal, and every chain bone curls toward the palm about the line across its finger. Bones outside
 * a finger chain have none. `thumbShare` ({L, R}) takes each thumb's curl down to that share of its grip's (978-R5-05:
 * a thumb closed into its own index finger rests on it instead; skinned.js restingThumbs). */
export function fingerTurns(T, bones, hands, chains, thumbShare = {}) {
  const at = i => new T.Vector3(...bones[i].head), turns = bones.map(() => new T.Quaternion());
  for (const {side, thumb, fingers, chains: bonesOf, palm, normal} of chains) {
    const grip = GRIPS[gripOf(hands, side)], tipOf = i => at(bonesOf[i][2]), mid = fingers[2];
    const away = (i, degrees) => {   // the turn about the palm's normal that takes finger i away from the middle finger
      const q = new T.Quaternion().setFromAxisAngle(normal, degrees * Math.PI / 180), dir = tipOf(i).sub(at(i)), toMid = tipOf(mid).sub(at(mid));
      return dir.clone().applyQuaternion(q).angleTo(toMid) > dir.angleTo(toMid) ? q : q.invert();
    };
    const named = [[thumb, 'thumb', THUMB_SPREAD], ...fingers.map((i, n) => [i, FINGER_NAMES[n], FINGER_SPREAD * Math.abs(n - 2)])];
    for (const [root, name, fan] of named) {
      const flex = tipOf(root).sub(at(root)).cross(palm).normalize();   // d x palm: a finger's tip goes toward the palm
      const curls = curlsOf(grip, name).map(curl => (root === thumb ? curl * (thumbShare[side] ?? 1) : curl)), axis = root === thumb ? flex.negate() : flex;   // the thumb's lies the other way round
      if (root !== mid && fan) turns[root] = away(root, fan * grip.spread);
      bonesOf[root].forEach((bone, k) => {
        const bend = new T.Quaternion().setFromAxisAngle(axis, (root === thumb && k === 0 ? curls[0] / 3 : curls[k]) * Math.PI / 180);
        const fold = root === thumb && k === 0 ? new T.Quaternion().setFromAxisAngle(palm.clone().multiplyScalar(side === 'L' ? -1 : 1), curls[0] * Math.PI / 180).multiply(bend) : bend;
        turns[bone] = turns[bone].clone().multiply(fold);   // the thumb's root also swings across the palm (mirrored by side)
      });
    }
  }
  return turns;
}
