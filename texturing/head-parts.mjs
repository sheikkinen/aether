// The head cut into parts like a butcher's chart (brief 947, the next skin by body regions): scalp under a hairline set
// on the mesh, face, the two sides of the face, ears and neck. Each part is painted by its own drawing only, so
// drawings never meet over a feature; neighbouring parts blend only in a narrow band along their border.

/** Hairline: metres below the top of the head, by degrees around the head from the front (0) to the back (180): an angle,
 * not a depth, because the forehead slopes back as it rises and a depth-set line climbs with it. */
export const HAIRLINE = [[0, 0.06], [30, 0.062], [55, 0.08], [75, 0.1], [105, 0.105], [140, 0.19], [180, 0.19]];
export const FACE_DEPTH = 0.095;  // the face part: closer than this behind the nose tip (brows and eye corners whole); the sides behind it
export const BORDER = 0.015;      // the blend band each side of a border (metres)
export const MATCH_REACH = 0.025;   // how far each side of the face-to-side border the skin colours are compared
export const HAIR_EDGE = 0.002;   // the hairline is a crisp edge: its own narrow band
export const HAIR_BAND = 0.015;   // just under the hairline the skin parts take no hair pixels: a drawing's hair stops at the mesh's line
export const NECK_BELOW = 0.2;    // the neck part: lower than this below the top of the head
export const EAR = {side: 0.072, below: [0.09, 0.175], behind: [0.1, 0.15]};   // the ear shells' box (cookbook)
export const PART_COLOURS = {scalp: [20, 20, 20], face: [235, 190, 150], left: [90, 160, 230], right: [230, 110, 90], ear: [120, 210, 120], neck: [200, 200, 90], body: [128, 128, 128]};

/** The head's measures from the posed points and the head flags: top, nose-tip depth and the middle. */
export function headMeasures(points, head) {
  let top = -Infinity, front = -Infinity, back = Infinity, low = Infinity, high = -Infinity;
  for (let i = 0; i < head.length; i++) if (head[i]) {
    top = Math.max(top, points[i * 3 + 1]); front = Math.max(front, points[i * 3 + 2]); back = Math.min(back, points[i * 3 + 2]);
    low = Math.min(low, points[i * 3]); high = Math.max(high, points[i * 3]);
  }
  return {top, front, middle: (low + high) / 2, centre: (front + back) / 2};
}

/** The hairline's depth below the top at `angle` degrees around the head from the front. */
export function hairlineAt(angle) {
  for (let k = 1; k < HAIRLINE.length; k++) {
    const [b0, d0] = HAIRLINE[k - 1], [b1, d1] = HAIRLINE[k];
    if (angle <= b1) return d0 + (d1 - d0) * Math.max(0, (angle - b0) / (b1 - b0));
  }
  return HAIRLINE.at(-1)[1];
}

/** How far from 0 to 1 a value lies across a border at `at`: 0 well before, 1 well after, smooth in the band. */
function across(value, at, band = BORDER) {
  const k = Math.min(1, Math.max(0, (value - at + band) / (2 * band)));
  return k * k * (3 - 2 * k);
}

/** A head point's parts with their shares (summing to 1), e.g. {face: 0.7, left: 0.3}. */
export function headParts(point, m) {
  const below = m.top - point.y, behind = m.front - point.z, side = point.x - m.middle;
  if (Math.abs(side) > EAR.side && below > EAR.below[0] && below < EAR.below[1] && behind > EAR.behind[0] && behind < EAR.behind[1]) return {ear: 1};
  if (below > NECK_BELOW && behind > FACE_DEPTH) return {neck: 1};
  const angle = Math.atan2(Math.abs(side), point.z - m.centre) * 180 / Math.PI, hairline = hairlineAt(angle);
  const hair = 1 - across(below, hairline, HAIR_EDGE), cheek = across(behind, FACE_DEPTH), skin = 1 - hair;
  const parts = {scalp: hair, face: skin * (1 - cheek)};
  parts.nearHair = below - hairline < HAIR_BAND;
  parts[side > 0 ? 'left' : 'right'] = skin * cheek;
  return parts;
}

const OWNERS = {face: ['face'], left: ['headLeft', 'headRight'], right: ['headLeft', 'headRight'], ear: ['headLeft', 'headRight'],
  scalp: ['face', 'headLeft', 'headRight', 'headBack']};   // the sides and ears: whichever side close-up sees them

const INKLESS = ['left', 'right', 'neck'];   // parts that take no dark (ink) pixels: their outlines rarely sit on the mesh

/** How much of a point a view may paint: the shares of the parts it owns (the scalp only where its pixel is hair);
 * a part with no owners listed (the neck) takes any view. */
export function ownedShare(viewName, parts, dark) {
  let owned = 0;
  for (const [part, share] of Object.entries(parts)) {
    if (part === 'nearHair' || dark && parts.nearHair && part !== 'scalp') continue;
    if (dark && INKLESS.includes(part)) continue;   // a drawing's jaw outline or chin shadow is not the skin there
    const owners = OWNERS[part];
    if (!owners || owners.includes(viewName) && (part !== 'scalp' || dark)) owned += share;
  }
  return owned;
}

/** Gains per side drawing that bring its skin to the face drawing's along their border: `colourOf(view, i)` gives a
 * view's [r, g, b] at point i or null; only skin points within MATCH_REACH of the border are compared. */
export function sideGains(views, points, normals, head, m, colourOf, dark) {
  const face = views.find(view => view.name === 'face'), gains = new Map();
  for (const view of views.filter(one => one.name === 'headLeft' || one.name === 'headRight')) {
    const sums = [[0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < head.length; i++) {
      if (!head[i] || Math.abs(m.front - points[i * 3 + 2] - FACE_DEPTH) > MATCH_REACH) continue;
      const at = {x: points[i * 3], y: points[i * 3 + 1], z: points[i * 3 + 2]}, parts = headParts(at, m);
      if (mainPart(parts) === 'scalp' || parts.ear) continue;
      const a = face && colourOf(face, i), b = colourOf(view, i);
      if (!a || !b || Math.max(...a) < dark || Math.max(...b) < dark) continue;
      for (let d = 0; d < 3; d++) { sums[0][d] += a[d]; sums[1][d] += b[d]; }
    }
    gains.set(view.name, sums[1][0] ? sums[0].map((sum, d) => sum / sums[1][d]) : [1, 1, 1]);
  }
  return gains;
}

/** The part with the largest share. */
export function mainPart(parts) {
  return Object.entries(parts).filter(([part]) => part !== 'nearHair').sort((a, b) => b[1] - a[1])[0][0];
}
