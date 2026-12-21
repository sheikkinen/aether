// Inked outlines from the depth pass (2026-12-21): a line wherever depth jumps between neighbouring pixels, so a
// figure's silhouette and every part in front of another (fingers before a chin, an arm across the chest) get an edge,
// the way an inker draws them. Drawing models read these edges where flat skin against skin gives them nothing.

/** Lines (1 = ink) of a depth picture ({width, height, data}, RGBA, near = bright, nothing = 0): a pixel whose depth
 * differs from a neighbour's by `step` or more, or that borders empty space, then thickened to `width` pixels. */
export function depthOutline(depth, {step = 3, width = 2} = {}) {
  const {width: w, height: h, data} = depth, at = (x, y) => data[(y * w + x) * 4];
  const edge = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const here = at(x, y);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      if (x + dx >= w || y + dy >= h) continue;
      const there = at(x + dx, y + dy);
      if ((here || there) && Math.abs(here - there) >= step) edge[y * w + x] = 1;   // the nearer side takes the line
    }
  }
  return thicken(edge, w, h, width);
}

/** The edge pixels grown into a round pen of `width` pixels. */
function thicken(edge, w, h, width) {
  const r = Math.max(0, (width - 1) / 2), out = new Uint8Array(w * h), reach = Math.ceil(r);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!edge[y * w + x]) continue;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const xx = x + i, yy = y + j;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && i * i + j * j <= r * r + 0.5) out[yy * w + xx] = 1;
    }
  }
  return out;
}

/** A copy of an RGBA picture with the lines drawn in ink (near-black). */
export function inkOver(rgba, lines) {
  const out = rgba.slice();
  lines.forEach((on, i) => { if (on) out.set([20, 16, 14, 255], i * 4); });
  return out;
}
