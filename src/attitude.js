// Orientation as three unit vectors in one flat array: [right xyz, up xyz, forward xyz].
// Rotating the vectors directly means no gimbal lock, so any attitude is flyable.

/** Build from angles. Positive yaw = nose right, pitch = nose up, roll = right wing down. */
export function basis(yaw, pitch, roll, o) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), sr = Math.sin(roll), cr = Math.cos(roll);
  const ux = -sy * sp, uy = cp, uz = -cy * sp;
  o[0] = cy * cr - ux * sr; o[1] = -uy * sr; o[2] = -sy * cr - uz * sr;
  o[3] = ux * cr + cy * sr; o[4] = uy * cr; o[5] = uz * cr - sy * sr;
  o[6] = sy * cp; o[7] = sp; o[8] = cy * cp;
  return o;
}
// Rotate vector i towards vector j by angle a (offsets 0 right, 3 up, 6 forward).
function turn(B, i, j, a) {
  const c = Math.cos(a), n = Math.sin(a);
  for (let k = 0; k < 3; k++) { const p = B[i + k], q = B[j + k]; B[i + k] = p * c + q * n; B[j + k] = q * c - p * n; }
}
/** Rotations about the aircraft's own axes, in radians. */
export const rollBy = (B, a) => turn(B, 3, 0, a);   // right wing down
export const pitchBy = (B, a) => turn(B, 6, 3, a);  // nose towards canopy
export const yawBy = (B, a) => turn(B, 6, 0, a);    // nose towards right wing
/** Swing the whole aircraft about the vertical, as a banked turn does. */
export function headingBy(B, a) {
  const c = Math.cos(a), n = Math.sin(a);
  for (let i = 0; i < 9; i += 3) { const x = B[i], z = B[i + 2]; B[i] = x * c + z * n; B[i + 2] = z * c - x * n; }
}
/** Remove rounding drift: forward is kept, the other two are squared up to it. */
export function square(B) {
  let l = Math.hypot(B[6], B[7], B[8]) || 1; B[6] /= l; B[7] /= l; B[8] /= l;
  const d = B[3] * B[6] + B[4] * B[7] + B[5] * B[8];
  B[3] -= d * B[6]; B[4] -= d * B[7]; B[5] -= d * B[8];
  l = Math.hypot(B[3], B[4], B[5]) || 1; B[3] /= l; B[4] /= l; B[5] /= l;
  B[0] = B[4] * B[8] - B[5] * B[7]; B[1] = B[5] * B[6] - B[3] * B[8]; B[2] = B[3] * B[7] - B[4] * B[6];
}
