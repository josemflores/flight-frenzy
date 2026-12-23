// Particle pool in flat typed arrays: no allocation while flying.
const N = 700, F = 12;
const d = new Float32Array(N * F); // x y s vx vy vs life max size r g b
let head = 0;
export function spawn(x, y, s, vx, vy, vs, life, size, col, br = 1) {
  const o = head * F; head = (head + 1) % N;
  d[o] = x; d[o + 1] = y; d[o + 2] = s; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vs; d[o + 6] = life; d[o + 7] = life; d[o + 8] = size;
  d[o + 9] = (col >> 16) / 255 * br; d[o + 10] = (col >> 8 & 255) / 255 * br; d[o + 11] = (col & 255) / 255 * br;
}
export function burst(n, x, y, s, sp, life, size, cols, vs = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, b = Math.random() * 2 - 1, c = Math.sqrt(1 - b * b), v = sp * (.4 + Math.random() * .6);
    spawn(x, y, s, Math.cos(a) * c * v, Math.sin(a) * c * v, b * v + vs, life * (.5 + Math.random() * .5), size * (.6 + Math.random() * .8), cols[Math.random() * cols.length | 0]);
  }
}
export function clearFx() { d.fill(0); }
/** Integrate and write live particles into the renderer's buffer. */
export function stepFx(dt, out, cam) {
  let n = 0;
  for (let i = 0; i < N; i++) {
    const o = i * F;
    if (d[o + 6] <= 0) continue;
    d[o + 6] -= dt; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
    const k = d[o + 6] / d[o + 7], q = n * 8;
    if (k <= 0 || d[o + 2] < cam.s - 60) continue;
    out[q] = d[o] - cam.x; out[q + 1] = d[o + 1] - cam.y; out[q + 2] = d[o + 2] - cam.s; out[q + 3] = d[o + 8] * (1.5 - k * .5);
    out[q + 4] = d[o + 9]; out[q + 5] = d[o + 10]; out[q + 6] = d[o + 11]; out[q + 7] = Math.min(1, k * 1.6);
    n++;
  }
  return n;
}
