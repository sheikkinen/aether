// Shared shaping for the characters' bodies (brief 947).

/** A torso curve's forward shift at a height: `curve` is [[height above the spine joint, forward shift], ...] in
 * rising height; between points it runs straight, beyond the ends it holds. */
export function curveAt(curve, y) {
  const after = curve.findIndex(([height]) => height >= y);
  if (after <= 0) return curve[after < 0 ? curve.length - 1 : 0][1];
  const [[y0, z0], [y1, z1]] = [curve[after - 1], curve[after]];
  return z0 + (z1 - z0) * (y - y0) / (y1 - y0);
}

/** Bend a torso shell (a lathe mesh whose z is scaled by `depth`) forward and back by height along `curve`, as drawn
 * side views show it: the belly forward, the neck's base back. */
export function bendShell(torso, curve, depth) {
  const shell = torso.geometry.attributes.position;
  for (let i = 0; i < shell.count; i++) shell.setZ(i, shell.getZ(i) + curveAt(curve, shell.getY(i)) / depth);
  torso.geometry.computeVertexNormals();
}
