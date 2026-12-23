// The camera's roll (B-19): degrees about the view axis, positive turning the picture counter-clockwise (the horizon
// falls to the left), as a Dutch angle does. Every camera that draws a scene (studio, render.mjs passes, close-ups) is
// rolled here after it is aimed, so the colour, depth and pose pictures and the projected joints all turn together.

/** Roll an aimed camera by `degrees` (none or 0 leaves it) and refresh its matrices; returns the camera. */
export function rollCamera(camera, degrees = 0) {
  if (degrees) camera.rotateZ(-degrees * Math.PI / 180);   // the camera turns clockwise, so the picture turns counter-clockwise
  camera.updateMatrixWorld(true);
  return camera;
}
