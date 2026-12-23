// A quick start for render.mjs: the PNG reader undoes every row filter (one filter per row, not chosen per byte), and a
// scene loads only the bodies and skins it names (decoding every skin took most of a render's start).
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {decodePng} from '../node/png-read.mjs';
import {namedModels, neededFiles} from '../dist/scene-files.js';
import {CHARACTERS, skinsOf} from '../dist/characters.js';

async function test(name, body) {
  await body();
  console.log(name, 'PASS');
}

/** The Paeth predictor of the PNG specification. */
function paeth(left, up, corner) {
  const guess = left + up - corner, a = Math.abs(guess - left), b = Math.abs(guess - up), c = Math.abs(guess - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** PNG bytes of an RGBA picture whose row y uses filter y % 5 (CRCs left zero: the reader does not check them). */
function filteredPng(width, height, pixels) {
  const stride = width * 4, raw = [];
  for (let y = 0; y < height; y++) {
    const kind = y % 5, at = y * stride;
    raw.push(kind);
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? pixels[at + x - 4] : 0, up = y ? pixels[at - stride + x] : 0, corner = y && x >= 4 ? pixels[at - stride + x - 4] : 0;
      raw.push((pixels[at + x] - [0, left, up, (left + up) >> 1, paeth(left, up, corner)][kind]) & 255);
    }
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))]);
}

await test('The PNG reader gives back every pixel through all five row filters', async () => {
  const width = 7, height = 10, pixels = new Uint8Array(width * height * 4);
  let seed = 12345;
  for (let i = 0; i < pixels.length; i++) pixels[i] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255;
  const picture = decodePng(filteredPng(width, height, pixels));
  assert.equal(picture.width, width);
  assert.equal(picture.height, height);
  assert.deepEqual(Array.from(picture.data), Array.from(pixels));
});

await test('A scene needs the bodies it names and the skins of its textured figures only', async () => {
  const conan = CHARACTERS.conan;
  const bare = neededFiles(namedModels({figures: [{name: 'Conan', character: 'conan'}, {name: 'Kali'}]}));
  assert.ok(bare.has(conan.model + '.json') && bare.has(conan.model + '.bin'), [...bare].join(', '));
  assert.ok(![...bare].some(file => file.endsWith('.png')), 'a bare scene decodes no skin: ' + [...bare].join(', '));
  assert.ok(![...bare].some(file => file.startsWith(CHARACTERS.human.model)), 'Nefertiti is not named');
  const textured = neededFiles(namedModels({figures: [{name: 'Conan', character: 'conan', look: 'textured'}]}));
  for (const skin of skinsOf(conan)) assert.ok(textured.has(skin.file), skin.file);
});
