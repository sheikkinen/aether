// Bone names of the common skeletons, mapped to the points Aether's joints are aimed at (brief 948).
// Each point lists candidate names; the first one the file has is used. `{side}` stands for left/right, `{s}` for l/r.
// Names are compared after boneKey(): lower case, without a namespace ("mixamorig:"), Rigify's DEF-/ORG- or spaces.

const SIDED = ['hip', 'knee', 'ankle', 'toe', 'shoulder', 'elbow', 'wrist', 'handEnd', 'eye'];

/** The skeletons the importer knows, point by point. */
export const BONE_MAPS = {
  'mixamo-cmu': {
    pelvis: ['hips'], spine: ['spine', 'lowerback'], chest: ['spine2', 'spine1', 'spine'], neck: ['neck'], head: ['head'],
    headEnd: ['headtop_end', 'head_end'], hip: ['{side}upleg'], knee: ['{side}leg'], ankle: ['{side}foot'],
    toe: ['{side}toebase', '{side}toe_end'], shoulder: ['{side}arm'], elbow: ['{side}forearm'], wrist: ['{side}hand'],
    handEnd: ['{side}handmiddle1', '{side}handindex1', '{side}fingerbase', '{side}hand_end'], eye: ['{side}eye'],
  },
  // Daz Genesis 3, 8 and 9, and the older Poser / Genesis 1 names (hip, abdomen, chest, lShldr) of many BVH files
  'daz-genesis': {
    pelvis: ['hip'], spine: ['abdomenlower', 'spine1', 'abdomen'], chest: ['chestupper', 'chestlower', 'spine4', 'spine3', 'chest'],
    neck: ['necklower', 'neck1', 'neck'], head: ['head'], headEnd: ['head_end'], hip: ['{s}thighbend', '{s}_thigh', '{s}thigh'],
    knee: ['{s}shin', '{s}_shin'], ankle: ['{s}foot', '{s}_foot'], toe: ['{s}toe', '{s}_toes'],
    shoulder: ['{s}shldrbend', '{s}_upperarm', '{s}shldr'], elbow: ['{s}forearmbend', '{s}_forearm', '{s}forearm'],
    wrist: ['{s}hand', '{s}_hand'], handEnd: ['{s}mid1', '{s}_mid1', '{s}mid'], eye: ['{s}eye', '{s}_eye', '{side}eye'],
  },
  smpl: {
    pelvis: ['pelvis'], spine: ['spine1'], chest: ['spine3'], neck: ['neck'], head: ['head'], headEnd: ['head_end'],
    hip: ['{side}_hip', '{s}_hip'], knee: ['{side}_knee', '{s}_knee'], ankle: ['{side}_ankle', '{s}_ankle'],
    toe: ['{side}_foot', '{s}_foot'], shoulder: ['{side}_shoulder', '{s}_shoulder'], elbow: ['{side}_elbow', '{s}_elbow'],
    wrist: ['{side}_wrist', '{s}_wrist'], handEnd: ['{side}_hand', '{s}_hand'], eye: ['{side}_eye'],
  },
  unreal: {
    pelvis: ['pelvis'], spine: ['spine_01'], chest: ['spine_05', 'spine_03'], neck: ['neck_01'], head: ['head'],
    headEnd: ['head_end'], hip: ['thigh_{s}'], knee: ['calf_{s}'], ankle: ['foot_{s}'], toe: ['ball_{s}'],
    shoulder: ['upperarm_{s}'], elbow: ['lowerarm_{s}'], wrist: ['hand_{s}'], handEnd: ['middle_01_{s}'], eye: ['eye_{s}'],
  },
  // MakeHuman's MPFB 2 "game_engine" rig (B-22; tools/aether/make_body.py in game-engine): Unreal-like names with three
  // spine bones, a Root under the pelvis's parent and no eye or head-end bones
  'mpfb-game-engine': {
    pelvis: ['pelvis'], spine: ['spine_01'], chest: ['spine_03'], neck: ['neck_01'], head: ['head'], hip: ['thigh_{s}'],
    knee: ['calf_{s}'], ankle: ['foot_{s}'], toe: ['ball_{s}'], shoulder: ['upperarm_{s}'], elbow: ['lowerarm_{s}'],
    wrist: ['hand_{s}'], handEnd: ['middle_01_{s}'],
  },
  rigify: {
    // full Rigify names first, then the lighter rig of Quaternius's Universal Animation Library (hips, neck, head)
    pelvis: ['spine', 'hips'], spine: ['spine.001'], chest: ['spine.003'], neck: ['spine.004', 'neck'], head: ['spine.006', 'head'],
    headEnd: ['spine.006_end', 'head_end'], hip: ['thigh.{s}'], knee: ['shin.{s}'], ankle: ['foot.{s}'], toe: ['toe.{s}'],
    shoulder: ['upper_arm.{s}'], elbow: ['forearm.{s}'], wrist: ['hand.{s}'], handEnd: ['f_middle.01.{s}'], eye: ['eye.{s}'],
  },
};

/** A bone name as the maps spell it. */
export function boneKey(name) {
  return String(name).replace(/^.*[:|]/, '').replace(/^mixamorig_?/i, '').replace(/^(def|org)-/i, '')
    .replace(/\s+/g, '').toLowerCase();
}

/** Point names (pelvis, hipL, shoulderR, ...) with their candidate bone names, for one map. */
export function expandMap(map) {
  const points = {};
  for (const [point, names] of Object.entries(map)) {
    if (!SIDED.includes(point)) { points[point] = names; continue; }
    for (const [suffix, side, s] of [['L', 'left', 'l'], ['R', 'right', 'r']])
      points[point + suffix] = names.map(n => n.replaceAll('{side}', side).replaceAll('{s}', s));
  }
  return points;
}

/** Choose the map that names the most of the file's bones (or use the given one) and resolve each point to a bone;
 * candidates lists every bone the file has for a point, for when the first sits on its neighbour. */
export function resolvePoints(boneNames, chosen = null) {
  const byKey = new Map(boneNames.map(name => [boneKey(name), name]));
  // every bone the file has for each point, in the map's order; points holds the first
  const candidatesWith = map => Object.fromEntries(Object.entries(expandMap(map))
    .map(([point, names]) => [point, [...new Set(names.map(n => byKey.get(boneKey(n))).filter(Boolean))]]).filter(([, bones]) => bones.length));
  const resolveWith = map => {
    const candidates = candidatesWith(map);
    return {candidates, points: Object.fromEntries(Object.entries(candidates).map(([point, bones]) => [point, bones[0]]))};
  };
  if (chosen && typeof chosen === 'object') return {profile: 'custom', ...resolveWith(chosen)};
  // the map naming the most points wins; between equals, the one whose first choices the file has most often, then
  // the earlier map (an Unreal file stays Unreal, an MPFB file, whose chest is Unreal's second choice, is MPFB's)
  const score = ({points}, map) => [Object.keys(points).length,
    Object.entries(points).filter(([point, bone]) => boneKey(expandMap(map)[point][0]) === boneKey(bone)).length];
  const better = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  let best = null, bestScore = null;
  for (const [profile, map] of Object.entries(BONE_MAPS)) {
    if (chosen && chosen !== profile) continue;
    const resolved = resolveWith(map), own = score(resolved, map);
    if (!best || better(own, bestScore)) { best = {profile, ...resolved}; bestScore = own; }
  }
  if (!best) throw Error(`Unknown skeleton map ${chosen}; known: ${Object.keys(BONE_MAPS).join(', ')}`);
  return best;
}
