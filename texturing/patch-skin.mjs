// Write a repainted view back into a skin (2026-12-21): render.mjs with AETHER_FLAT=1 gives a view's unlit render
// (aether-flat.png) and the skin coordinate under each pixel (aether-uv.bin). A repaint of that render, inside a mask,
// goes straight back into the skin at those coordinates: no projection, so the repaint lands exactly where it was drawn.
// Usage: node texturing/patch-skin.mjs <skin.png> <out.png> <view folder> <repainted.png> <mask.png> [<view folder> ...]
// The mask is white where the repaint is taken (grey blends); the repaint and the mask may be any size of the render's shape.
import {readFile, writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import path from 'node:path';
import {readPng} from '../node/png-read.mjs';

const SHARPNESS = 40;   // how strongly the most squarely seeing view wins where views overlap
const SPLAT = 2;   // texels on each side of a pixel's texel that it paints (a render pixel covers about two skin texels)

/** Picture `picture` sampled at render pixel (x, y) of a w x h render, as [r, g, b, a]. */
function sampleAt(picture, x, y, w, h) {
  const px = Math.min(picture.width - 1, Math.floor((x + 0.5) * picture.width / w)), py = Math.min(picture.height - 1, Math.floor((y + 0.5) * picture.height / h));
  return picture.data.subarray((py * picture.width + px) * 4, (py * picture.width + px) * 4 + 4);
}

/** The skin with the repaints laid in. Each view is {uv, flat, repaint, mask}; each masked pixel's colour is splatted
 * onto its texel, weighted by its mask to the power SHARPNESS, so where views overlap the one that sees the skin most
 * squarely (the highest mask) gives the colour; a texel takes the repaint by the highest mask that reached it. */
export function patchSkin(skin, views) {
  const size = skin.width, colourSum = new Float32Array(size * size * 3), weightSum = new Float32Array(size * size), taken = new Float32Array(size * size);
  for (const {uv, flat, repaint, mask} of views) {
    const w = flat.width, h = flat.height;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, u = uv[i * 2], v = uv[i * 2 + 1], m = sampleAt(mask, x, y, w, h)[0] / 255;
      if (u < 0 || m <= 0) continue;
      const colour = sampleAt(repaint, x, y, w, h), tx = Math.floor(u * size), ty = Math.floor((1 - v) * size), strong = m ** SHARPNESS;
      for (let dy = -SPLAT; dy <= SPLAT; dy++) for (let dx = -SPLAT; dx <= SPLAT; dx++) {
        const sx = tx + dx, sy = ty + dy;
        if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue;
        const k = sy * size + sx, weight = strong / (1 + dx * dx + dy * dy);
        for (let c = 0; c < 3; c++) colourSum[k * 3 + c] += colour[c] * weight;
        weightSum[k] += weight; taken[k] = Math.max(taken[k], m);
      }
    }
  }
  const out = Uint8ClampedArray.from(skin.data);
  for (let k = 0; k < size * size; k++) {
    if (!weightSum[k]) continue;
    for (let c = 0; c < 3; c++) out[k * 4 + c] = (1 - taken[k]) * skin.data[k * 4 + c] + taken[k] * colourSum[k * 3 + c] / weightSum[k];
  }
  return {width: size, height: size, data: out};
}

/** A PNG file of RGBA pixels. */
function png({width: w, height: h, data}) {
  const crc = buf => { let c = 0xffffffff; for (const byte of buf) { c ^= byte; for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, body) => { const head = Buffer.alloc(8), tail = Buffer.alloc(4); head.writeUInt32BE(body.length); head.write(type, 4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), body]))); return Buffer.concat([head, body, tail]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(w); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

if (import.meta.url.endsWith(path.basename(process.argv[1] || ''))) {
  const [skinFile, out, ...triples] = process.argv.slice(2);
  if (!out || !triples.length || triples.length % 3) { console.log('Usage: node texturing/patch-skin.mjs <skin.png> <out.png> <view folder> <repainted.png> <mask.png> [...]'); process.exit(2); }
  const views = [];
  for (let k = 0; k < triples.length; k += 3) {
    const [view, repaintFile, maskFile] = triples.slice(k, k + 3);
    const [flat, repaint, mask, raw] = await Promise.all([readPng(path.join(view, 'aether-flat.png')), readPng(repaintFile), readPng(maskFile), readFile(path.join(view, 'aether-uv.bin'))]);
    views.push({uv: new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), flat, repaint, mask});
  }
  await writeFile(out, png(patchSkin(await readPng(skinFile), views)));
  console.log('patched', out, 'from', views.length, 'views');
}
