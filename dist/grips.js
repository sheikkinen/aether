// Hand grips (B-25): the presets a figure's `hands:` names, as data. Each gives the curl, in degrees, of the three bones
// of every finger (root, middle, tip; toward the palm), the thumb's own three, any finger's own row (index, middle,
// ring, little), and how far the fingers fan apart (1: the relaxed fan, skinned.js's look before grips; 0: together).
// A scene names a grip, never these angles.

export const GRIPS = Object.freeze({
  relaxed: {spread: 1, fingers: [0, 0, 0], thumb: [0, 0, 0]},             // the default: today's hand, fanned a little
  open: {spread: 1.5, fingers: [-8, -4, 0], thumb: [-15, 0, 0]},          // flat and spread wide
  fist: {spread: 0, fingers: [85, 100, 70], thumb: [60, 30, 40]},
  point: {spread: 0, fingers: [85, 100, 70], index: [0, 0, 0], thumb: [60, 30, 40]},   // the index finger out
  grasp: {spread: 0.2, fingers: [45, 60, 40], thumb: [25, 30, 30]},       // closed round a bar or a wrist
  pinch: {spread: 0.4, fingers: [40, 50, 35], index: [40, 45, 25], thumb: [35, 25, 20]},
  interlaced: {spread: 1.9, fingers: [40, 30, 20], thumb: [15, 15, 10]},  // spread wide, bent, to lace with another hand
  flat: {spread: 0, fingers: [0, 0, 0], thumb: [0, 0, 0]},                // B-27: straight and together, the thumb alongside (praying)
  rest: {spread: 0.25, fingers: [18, 22, 12], thumb: [12, 8, 6]},          // 978: a hand lying on a back, fingers together and softly bent (embrace)
});
export const GRIP_WORDS = Object.freeze(Object.keys(GRIPS));
export const FINGER_NAMES = Object.freeze(['little', 'ring', 'middle', 'index']);   // fingers in their order across the hand

/** The grip a hold_hands word gives both hands (B-25): clasp, interlaced or wrist. */
export const HOLD_GRIPS = Object.freeze({clasp: 'grasp', interlaced: 'interlaced', wrist: 'grasp'});

/** A figure's `hands:` checked: one grip word for both, or {left, right} (either may be left out: relaxed). */
export function readHands(hands, who) {
  if (hands === undefined) return {};
  const word = value => typeof value === 'string' && GRIP_WORDS.includes(value);
  const ok = word(hands) || (hands && typeof hands === 'object' && !Array.isArray(hands) && Object.keys(hands).length
    && Object.entries(hands).every(([side, value]) => ['left', 'right'].includes(side) && word(value)));
  if (!ok) throw Error(`${who}: hands is a grip (${GRIP_WORDS.join(', ')}) or {left: <grip>, right: <grip>}`);
  return {hands: typeof hands === 'string' ? hands : {...hands}};
}

/** The grip a figure's hands give one side ('L' or 'R'). */
export function gripOf(hands, side) {
  if (!hands) return 'relaxed';
  if (typeof hands === 'string') return hands;
  return hands[side === 'L' ? 'left' : 'right'] ?? 'relaxed';
}

/** One `hands:` line for each figure side whose grip is not shown: a body without finger bones (the mannequin, the
 * Angel, Yasmine) takes the grip and is reported, never refused. `rigs` are the scene's built figures. */
export function gripLines(figures, rigs) {
  return figures.flatMap((figure, index) => {
    const unshown = ['L', 'R'].filter(side => gripOf(figure.hands, side) !== 'relaxed' && !rigs[index]?.fingerHands?.includes(side));
    if (!unshown.length) return [];
    const grips = [...new Set(unshown.map(side => gripOf(figure.hands, side)))].join(' and ');
    const which = unshown.length === 2 ? 'hands' : `${unshown[0] === 'L' ? 'left' : 'right'} hand`;
    return [`hands: ${figure.name}: ${grips} not shown (the ${figure.character ?? 'mannequin'} body has no finger bones in its ${which})`];
  });
}
