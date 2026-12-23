// A keyboard pilot for tests. It only presses the keys a player has, decides about 14 times a
// second, reacts late, and feathers the keys (short taps for small corrections) like a person.
import { clamp } from '../src/level.js';

const LEAD = .24; // people anticipate their own reaction time

export function keyboardPilot({ delay = .13, rate = .07, sloppy = 0, rnd = Math.random } = {}) {
  let next = 0, held = { x: 0, y: 0, yaw: 0 }, aim = null, wob = [0, 0];
  const queue = [], acc = { x: 0, y: 0, yaw: 0 };
  return f => {
    if (f.t >= next) {
      next = f.t + rate;
      if (aim !== f.ri) { aim = f.ri; wob = [(rnd() - .5) * sloppy, (rnd() - .5) * sloppy]; } // misjudges each ring a bit
      const want = decide(f, wob), keys = {};
      for (const q in want) { // turn "how much" into taps
        acc[q] = clamp(acc[q] + clamp(want[q], -1, 1), -1.2, 1.2);
        keys[q] = acc[q] > .5 ? 1 : acc[q] < -.5 ? -1 : 0; acc[q] -= keys[q];
      }
      queue.push([f.t + delay, keys]);
    }
    while (queue.length && queue[0][0] <= f.t) held = queue.shift()[1];
    return held;
  };
}

function decide(f, wob) {
  const { B, L, p } = f, R = L.rings;
  if (f.grounded) return { x: 0, y: 1, yaw: 0 };
  let g = R[f.ri];
  if (g && (g.s - f.s) / f.v < .3) g = R[f.ri + 1] || g; // eyes already on the next one
  let tx = 0, ty = 18, ts = f.s + 120;
  if (g && g.s > f.s) {
    const eta = (g.s - f.s) / f.v, ph = (f.t + eta) * g.w + g.ph;
    tx = g.x + (g.ax || 0) * Math.sin(ph) + wob[0]; ty = g.y + (g.ay || 0) * Math.sin(ph) + wob[1]; ts = g.s;
  }
  // Where the nose will be shortly, against where it should point.
  const q = f.Q * LEAD, n = [B[6] + B[3] * q, B[7] + B[4] * q, B[8] + B[5] * q];
  let e = [tx - f.x - f.d[0] * f.v * LEAD, ty - f.y - f.d[1] * f.v * LEAD, Math.max(25, ts - f.s - f.v * LEAD)];
  const l = Math.hypot(...e); e = e.map((v, i) => v / l - n[i]);
  const dot = i => e[0] * B[i] + e[1] * B[i + 1] + e[2] * B[i + 2], K = 6;
  // Bank so the lift points at the target, blended with "keep the wings level".
  let bank = Math.atan2(K * dot(0) + B[1], Math.max(K * dot(3) + B[4], .2));
  if (g && g.k === 1 && (g.s - f.s) / f.v < .8) bank = Math.atan2(Math.abs(f.cosBank) * (f.sinBank < 0 ? -1 : 1), Math.abs(f.sinBank)); // knife edge
  return { x: (bank - f.P * LEAD) * 3 / p.rr, y: dot(3) * 2.4 / p.pr, yaw: dot(0) * 1.5 };
}
