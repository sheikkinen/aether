// hold_hands (B-25): one word for two hands holding. `{hold_hands: [seraph.leftHand, devil.rightHand], grip: interlaced}`
// is the hands meeting (a contact), palms turned to face each other across the line between the two figures, the grip
// on both hands, and the elbows down unless an `elbow:` word says otherwise. `grip: wrist` closes the first hand round
// the second figure's wrist instead, its palm toward it; the second hand is left as it is. Met when the hands are
// within 2 cm of touching and the palms within 20° of facing (or the gripping palm of facing the wrist).
import * as T from '../vendor/three.module.js';
import {builtOf, figurePoint, jointPoint, pointIn} from './points.js';
import {palmNormal, reachFigure} from './hands.js';
import {gripOf, HOLD_GRIPS} from '../grips.js';
import {bothHands} from './praying.js';
import {gapBetween, LIMIT, placedBody} from './body-overlap.js';

const DEG = 180 / Math.PI;
const PASSES = 5;
const TOUCH = {clasp: 0.04, interlaced: 0.035, wrist: 0.045};   // metres between the hands' middles (or hand and wrist) when they hold

const sideOf = point => /^left|L$/.test(point) ? 'L' : 'R';
const handOf = ref => ({...ref, point: sideOf(ref.point) === 'L' ? 'leftGrip' : 'rightGrip'});   // B-27: the hand bone's middle (points.js GRIP_POINTS)
const wristOf = ref => ({...ref, point: sideOf(ref.point) === 'L' ? 'leftWrist' : 'rightWrist'});

/** The line from the first figure's shoulder to the second's, laid flat: the way the first palm faces. */
function acrossOf(world, c) {
  const from = jointPoint(builtOf(world, c.a), 'shoulder' + sideOf(c.a.point)), to = jointPoint(builtOf(world, c.b), 'shoulder' + sideOf(c.b.point));
  const across = to.sub(from).setY(0);
  return across.lengthSq() > 1e-8 ? across.normalize() : new T.Vector3(1, 0, 0);
}

/** The hands a constraint grips before the solve, and the grip: a hold's (B-25), flat for a figure's own two hands
 * pressed together in a contact (B-27, praying), rest for the hands of an embrace lying on the partner (978); none for
 * anything else. */
function gripsOf(c) {
  if (c.kind === 'hold_hands') return {refs: c.grip === 'wrist' ? [c.a] : [c.a, c.b], grip: HOLD_GRIPS[c.grip]};
  if (c.kind === 'embrace') {
    const points = c.arms === 'one' ? ['rightHand'] : ['rightHand', 'leftHand'];
    return {refs: [c.a, c.b].flatMap(ref => points.map(point => ({...ref, point}))), grip: 'rest'};
  }
  return bothHands(c) ? {refs: [c.a, c.b], grip: 'flat'} : {refs: [], grip: null};
}

/** Give each holding or pressed hand its grip, unless the figure names one for that side itself; before the solve. */
export function holdGrips(state, list) {
  for (const c of list) {
    const {refs, grip} = gripsOf(c);
    for (const ref of refs) {
      const figure = state.figures[ref.index], side = sideOf(ref.point), word = side === 'L' ? 'left' : 'right';
      if (gripOf(figure.hands, side) !== 'relaxed') continue;
      const both = typeof figure.hands === 'string' ? {left: figure.hands, right: figure.hands} : {...figure.hands};
      figure.hands = {...both, [word]: grip};
    }
  }
}

/** The ways the first palm may face, the second facing back at it: across to the other figure, then forward and back
 * (two people side by side lace their hands one palm forward), then down. */
function facings(across) {
  const forward = new T.Vector3(0, 1, 0).cross(across).normalize();
  return [across, forward, forward.clone().negate(), new T.Vector3(0, -1, 0)];
}

/** Bring the hands together (or the first to the second's wrist) with the first palm facing `facing`, elbows as the
 * words say; a few passes, the middle moving toward a shorter arm's reach as its hand stops short. */
function holdFacing(world, c, facing, elbow) {
  const words = {elbow, fingers: c.fingers ?? null}, refresh = ref => () => world.refresh(ref), a = handOf(c.a), b = handOf(c.b);
  for (let pass = 0; pass < PASSES; pass++) {
    if (pass && isHeld(holdMiss(world, c), c)) return;
    if (c.grip === 'wrist') {
      const wrist = figurePoint(builtOf(world, c.b), wristOf(c.b).point), from = figurePoint(builtOf(world, a), a.point);
      const toward = wrist.clone().sub(from).normalize();
      reachFigure(world, {...words, palm: {direction: toward}}, a, wrist.clone().sub(toward.multiplyScalar(TOUCH.wrist)), refresh(a));
      continue;
    }
    const pa = figurePoint(builtOf(world, a), a.point), pb = figurePoint(builtOf(world, b), b.point);
    const middle = c.at ? pointIn(world, c.at, c.offset) : pa.clone().lerp(pb, 0.5), half = pb.clone().sub(pa).normalize().multiplyScalar(TOUCH[c.grip] / 2);
    reachFigure(world, {...words, palm: {direction: facing}}, a, middle.clone().sub(half), refresh(a));
    reachFigure(world, {...words, palm: {direction: facing.clone().negate()}}, b, middle.clone().add(half), refresh(b));
  }
}

const isHeld = (found, c) => found.miss <= (c.within ?? 2) && found.palm <= 20;

/** The elbow words a hold tries: the scene's own, else down first and then the others (a mannequin's hand, whose wrist
 * turns less, often holds only with another lean). */
const elbowsOf = c => c.elbow ? [c.elbow] : ['down', 'in', 'forward', 'back', 'up', 'out'];

/** Hold the hands: each elbow word and facing tried from the same start until one is held, else the closest. */
export function holdHands(world, c) {
  const who = [c.a.index, c.b.index], saved = who.map(index => structuredClone(world.state.figures[index].joints));
  const put = joints => who.forEach((index, k) => { world.state.figures[index].joints = structuredClone(joints[k]); world.refresh({kind: 'figure', index}); });
  let best = null;
  const tries = elbowsOf(c).flatMap(elbow => (c.grip === 'wrist' ? [null] : facings(acrossOf(world, c))).map(facing => [facing, elbow]));
  for (const [facing, elbow] of tries) {
    put(saved);
    holdFacing(world, c, facing, elbow);
    const found = holdMiss(world, c), score = (isHeld(found, c) ? 0 : 1000) + found.miss + found.palm / 10;
    if (!best || score < best.score) best = {score, joints: who.map(index => structuredClone(world.state.figures[index].joints))};
    if (score < 1000) break;
  }
  put(best.joints);
}

/** How far two held hands' skins are apart, cm, read on the ball bodies (978): hands whose skins touch hold, so a
 * hand need not go into the other (a body without fingers, the mannequin's, touches with its centres farther apart).
 * Infinity for a hand of a figure without balls. */
function skinsApart(world, a, b) {
  if (a.index === b.index) return Infinity;
  const seg = ref => 'hand' + sideOf(ref.point), mine = placedBody(world, a.index), theirs = placedBody(world, b.index);
  if (!mine || !theirs) return Infinity;
  return Math.max(0, gapBetween(mine, theirs, ball => ball.segment === seg(a), ball => ball.segment === seg(b)) - LIMIT) * 100;
}

/** How far a hold is from met: cm past touching (the hands' centres as the grip sets them, or their skins touching),
 * and the palms' angle off facing (degrees). */
export function holdMiss(world, c) {
  const a = handOf(c.a), rigA = builtOf(world, a), rigB = builtOf(world, c.b), pa = figurePoint(rigA, a.point);
  const palmA = palmNormal(rigA, sideOf(a.point), a.point);
  if (c.grip === 'wrist') {
    const wrist = figurePoint(rigB, wristOf(c.b).point);
    return {miss: Math.max(0, pa.distanceTo(wrist) - TOUCH.wrist) * 100, unit: 'cm', palm: palmA.angleTo(wrist.sub(pa).normalize()) * DEG};
  }
  const b = handOf(c.b), pb = figurePoint(rigB, b.point), palmB = palmNormal(rigB, sideOf(b.point), b.point);
  const centres = Math.max(0, pa.distanceTo(pb) - TOUCH[c.grip]) * 100;
  return {miss: Math.min(centres, skinsApart(world, a, b)), unit: 'cm', palm: palmA.angleTo(palmB.negate()) * DEG};
}
