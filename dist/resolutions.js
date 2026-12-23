// The output sizes the studio's "Image dimensions" menu offers (B-18 follow-up): one list for the menu, the studio's
// scene loader and render.mjs, so a scene written for the command line also opens in the studio.

/** Studio output sizes in menu order: [width, height] and the menu label. */
export const STUDIO_RESOLUTIONS = [
  {size: [1280, 720], label: '1280 × 720 · 16:9'},
  {size: [1024, 1024], label: '1024 × 1024 · 1:1'},
  {size: [1536, 1024], label: '1536 × 1024 · 3:2'},
  {size: [1024, 1536], label: '1024 × 1536 · 2:3'},
  {size: [1920, 1080], label: '1920 × 1080 · 16:9'},
];

/** True when [w, h] is one of the studio's sizes, so the studio can open a scene with it. */
export function studioSize(size) {
  return STUDIO_RESOLUTIONS.some(({size: [w, h]}) => size[0] === w && size[1] === h);
}

/** True when [w, h] is a size the command-line renderer can draw (whole pixels, 64 to 4096). */
export function renderSize(size) {
  return size.every(n => Number.isInteger(n) && n >= 64 && n <= 4096);
}

/** The studio sizes as text for a message, such as "1280x720, 1024x1024, ...". */
export function studioSizesText() {
  return STUDIO_RESOLUTIONS.map(({size: [w, h]}) => `${w}x${h}`).join(', ');
}
