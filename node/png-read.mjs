// Read an 8-bit, non-interlaced PNG (grey, RGB or RGBA) into {width, height, data} with RGBA rows from the top.
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';

const CHANNELS = {0: 1, 2: 3, 4: 2, 6: 4};

function paeth(left, up, corner) {
  const guess = left + up - corner, a = Math.abs(guess - left), b = Math.abs(guess - up), c = Math.abs(guess - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** Undo the per-row filters of decompressed PNG data. */
function unfilter(raw, width, height, channels) {
  const stride = width * channels, out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const kind = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), at = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[at + x - channels] : 0, up = y ? out[at - stride + x] : 0, corner = y && x >= channels ? out[at - stride + x - channels] : 0;
      const add = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][kind];
      if (add === undefined) throw Error('Unknown PNG filter ' + kind);
      out[at + x] = (row[x] + add) & 255;
    }
  }
  return out;
}

/** The picture in a PNG file. */
export async function readPng(file) {
  return decodePng(await readFile(file), file);
}

/** The picture in PNG bytes (a Buffer or Uint8Array); `file` names it in an error. */
export function decodePng(given, file = 'PNG') {
  const bytes = Buffer.from(given.buffer, given.byteOffset, given.byteLength);
  let at = 8, width, height, depth, kind, interlace;
  const parts = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; kind = body[9]; interlace = body[12]; }
    if (type === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  const channels = CHANNELS[kind];
  if (depth !== 8 || !channels || interlace) throw Error(`${file}: only 8-bit, non-interlaced grey, RGB or RGBA PNG`);
  const plain = unfilter(inflateSync(Buffer.concat(parts)), width, height, channels), data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * channels;
    if (channels <= 2) { data.fill(plain[p], i * 4, i * 4 + 3); data[i * 4 + 3] = channels === 2 ? plain[p + 1] : 255; }
    else { data[i * 4] = plain[p]; data[i * 4 + 1] = plain[p + 1]; data[i * 4 + 2] = plain[p + 2]; data[i * 4 + 3] = channels === 4 ? plain[p + 3] : 255; }
  }
  return {width, height, data};
}
