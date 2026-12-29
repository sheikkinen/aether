// The scene's lights (B-34 phase 1): a key light, a fill light and an ambient level, each optional. Left out, a scene
// is lit exactly as before: the CPU renderer's two fixed directions and the studio's own lamps.
//
//   lights:
//     key: {from: right-above-front, strength: 1.2, colour: warm}
//     fill: {from: [-1, 0.3, -1], strength: 0.5, colour: '#b6d5ff'}
//     ambient: {strength: 0.8}
//
// Directions are in the world, so a light stays put when the camera moves (one lighting for every shot of a scene):
// right is +x, above is +y, front is +z (the way a figure at turn 0 faces).
import * as T from './vendor/three.module.js';

export const LIGHT_NAMES = Object.freeze(['key', 'fill', 'ambient']);
const DIRECTION_WORDS = Object.freeze({left: [-1, 0, 0], right: [1, 0, 0], above: [0, 1, 0], below: [0, -1, 0], front: [0, 0, 1], behind: [0, 0, -1]});
const COLOUR_WORDS = Object.freeze({white: '#ffffff', warm: '#ffe6be', cool: '#b6d5ff', fire: '#ff9a3c', moon: '#9fb4ff'});
const MAX_STRENGTH = 4;

// The CPU renderer's lighting before B-34: .51 ambient + .46 key + .23 fill, from these two directions.
const BASE = Object.freeze({
  key: {from: [.5, .8, .65], weight: .46},
  fill: {from: [-.6, .25, -.6], weight: .23},
  ambient: {weight: .51},
});

function demand(ok, message) { if (!ok) throw Error(message); }

/** A direction as written (words joined by '-' or spaces, or [x, y, z]) as a list of three numbers, not normalised. */
function readDirection(from, who) {
  if (Array.isArray(from)) {
    demand(from.length === 3 && from.every(Number.isFinite) && from.some(Boolean), `${who}.from: three numbers, not all 0`);
    return from.map(Number);
  }
  demand(typeof from === 'string', `${who}.from: words (${Object.keys(DIRECTION_WORDS).join(', ')}, joined by -) or [x, y, z]`);
  const sum = [0, 0, 0];
  for (const word of from.toLowerCase().split(/[\s-]+/).filter(Boolean)) {
    demand(DIRECTION_WORDS[word], `${who}.from: unknown word ${word}; the words are ${Object.keys(DIRECTION_WORDS).join(', ')}`);
    DIRECTION_WORDS[word].forEach((value, i) => { sum[i] += value; });
  }
  demand(sum.some(Boolean), `${who}.from: the words cancel out`);
  return sum;
}

/** A colour as written ('#rrggbb' or one of the colour words) as '#rrggbb'. */
function readColour(colour, who) {
  const hex = COLOUR_WORDS[String(colour).toLowerCase()] ?? colour;
  demand(typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex), `${who}.colour: '#rrggbb' or one of ${Object.keys(COLOUR_WORDS).join(', ')}`);
  return hex.toLowerCase();
}

/** One light as written, checked: {from?, strength?, colour?} (ambient has no from). */
function readLight(light, name) {
  const who = 'lights.' + name;
  demand(light && typeof light === 'object' && !Array.isArray(light), `${who}: a map of from, strength and colour`);
  const allowed = name === 'ambient' ? ['strength', 'colour'] : ['from', 'strength', 'colour'];
  for (const key of Object.keys(light)) demand(allowed.includes(key), `${who}: unknown key ${key}; it takes ${allowed.join(', ')}`);
  const read = {};
  if (light.from !== undefined) {
    readDirection(light.from, who);
    read.from = Array.isArray(light.from) ? light.from.map(Number) : light.from;
  }
  if (light.strength !== undefined) {
    demand(Number.isFinite(light.strength) && light.strength >= 0 && light.strength <= MAX_STRENGTH, `${who}.strength: 0 to ${MAX_STRENGTH}`);
    read.strength = light.strength;
  }
  if (light.colour !== undefined) {
    readColour(light.colour, who);
    read.colour = light.colour;
  }
  return read;
}

/** A scene's lights: key as written, checked; the scene keeps what was written so it saves as written. */
export function readLights(lights) {
  demand(lights && typeof lights === 'object' && !Array.isArray(lights), `lights: a map of ${LIGHT_NAMES.join(', ')}`);
  const read = {};
  for (const [name, light] of Object.entries(lights)) {
    demand(LIGHT_NAMES.includes(name), `lights: unknown light ${name}; the lights are ${LIGHT_NAMES.join(', ')}`);
    read[name] = readLight(light, name);
  }
  return read;
}

/** A '#rrggbb' as three numbers 0–1. */
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

/** One light's weight per channel: its base weight times its strength times its colour. */
function weights(light, base) {
  const strength = light?.strength ?? 1, colour = light?.colour ? channels(readColour(light.colour, 'lights')) : [1, 1, 1];
  return colour.map(value => base.weight * strength * value);
}

/** What the CPU renderer shades with: key and fill directions (unit vectors) and per-channel weights. No lights gives
 * exactly the numbers used before B-34. */
export function shading(lights) {
  const direction = name => new T.Vector3(...(lights?.[name]?.from ? readDirection(lights[name].from, 'lights.' + name) : BASE[name].from)).normalize();
  return {
    key: direction('key'), fill: direction('fill'),
    keyWeight: weights(lights?.key, BASE.key), fillWeight: weights(lights?.fill, BASE.fill), ambient: weights(lights?.ambient, BASE.ambient),
  };
}

/** The light on a face with this normal: three numbers, one per channel. */
export function lightOn(normal, shade) {
  const key = Math.max(0, normal.dot(shade.key)), fill = Math.max(0, normal.dot(shade.fill));
  return [0, 1, 2].map(c => shade.ambient[c] + shade.keyWeight[c] * key + shade.fillWeight[c] * fill);
}

/** The report's lights: line, or none when the scene has no lights. */
export function lightsLines(lights) {
  if (!lights) return [];
  const words = LIGHT_NAMES.filter(name => lights[name]).map(name => {
    const light = lights[name], parts = [];
    if (light.from !== undefined) parts.push('from ' + (Array.isArray(light.from) ? '[' + light.from.join(', ') + ']' : light.from));
    if (light.strength !== undefined) parts.push('strength ' + light.strength);
    if (light.colour !== undefined) parts.push(light.colour);
    return name + ' ' + (parts.length ? parts.join(', ') : 'as before');
  });
  const rest = words.length && words.length < LIGHT_NAMES.length ? ' (the rest as before)' : '';
  return ['lights: ' + (words.length ? words.join('; ') : 'as before') + rest];
}

/** The studio's lamps set from the scene's lights: hemisphere is the ambient lamp, keyLamp and fillLamp the two
 * directional ones; each keeps its own value where the scene says nothing. */
export function lightStudio({hemisphere, keyLamp, fillLamp}, lights, base) {
  hemisphere.intensity = base.hemisphere.intensity * (lights?.ambient?.strength ?? 1);
  hemisphere.color.set(lights?.ambient?.colour ? readColour(lights.ambient.colour, 'lights') : base.hemisphere.color);
  for (const [lamp, name] of [[keyLamp, 'key'], [fillLamp, 'fill']]) {
    const light = lights?.[name], own = base[name];
    lamp.intensity = own.intensity * (light?.strength ?? 1);
    lamp.color.set(light?.colour ? readColour(light.colour, 'lights') : own.color);
    if (light?.from) lamp.position.copy(new T.Vector3(...readDirection(light.from, 'lights.' + name)).normalize().multiplyScalar(own.position.length()));
    else lamp.position.copy(own.position);
  }
}
