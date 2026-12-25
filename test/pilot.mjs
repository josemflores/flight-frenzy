// A keyboard pilot for tests. It only presses the keys a player has, decides about 14 times a
// second, reacts late, and feathers the keys (short taps for small corrections) like a person.
import { clamp } from '../src/level.js';

const LEAD = .24; // people anticipate their own reaction time

export function keyboardPilot({ delay = .13, rate = .07, sloppy = 0, poses = true, rnd = Math.random } = {}) {
  let next = 0, held = { pitch: 0, yaw: 0, roll: 0 }, aim = null, wob = [0, 0];
  const queue = [], acc = { pitch: 0, yaw: 0, roll: 0 };
  return f => {
    if (f.t >= next) {
      next = f.t + rate;
      if (aim !== f.ri) { aim = f.ri; wob = [(rnd() - .5) * sloppy, (rnd() - .5) * sloppy]; } // misjudges each ring a bit
      const want = decide(f, wob, poses), keys = {};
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

/** The same person in easy mode: steers at the ring, holds roll for a narrow gate. */
export function easyPilot({ sloppy = 0, poses = true, rnd = Math.random } = {}) {
  let aim = null, wob = [0, 0], next = 0, held = {}; const queue = [];
  return f => {
    if (f.t >= next) {
      next = f.t + .07; const g = f.L.rings[f.ri], w = { pitch: 0, yaw: 0, roll: 0 };
      if (aim !== f.ri) { aim = f.ri; wob = [(rnd() - .5) * sloppy, (rnd() - .5) * sloppy]; }
      if (g) {
        const eta = Math.max(.12, (g.s - f.s) / f.v), ph = (f.t + eta) * g.w + g.ph, lead = .13 + 1 / f.agi, key = (d, v) => (Math.abs(d - v * lead) < 1.2 ? 0 : Math.sign(d - v * lead));
        w.yaw = key(g.x + (g.ax || 0) * Math.sin(ph) + wob[0] - f.x, f.vx); w.pitch = key(g.y + (g.ay || 0) * Math.sin(ph) + wob[1] - f.y, f.vy);
        if (poses && g.pose !== null && eta < .8) { if (g.pose === Math.PI) w.inv = true; else w.roll = Math.sign(g.pose); }
      }
      queue.push([f.t + .13, w]);
    }
    while (queue.length && queue[0][0] <= f.t) held = queue.shift()[1];
    return held;
  };
}

function decide(f, wob, poses) {
  const { B, L, p } = f, R = L.rings;
  if (f.grounded) return { pitch: 1, yaw: 0, roll: 0 };
  let g = R[f.ri];
  if (g && (g.s - f.s) / f.v < .3) g = R[f.ri + 1] || g; // eyes already on the next one
  let tx = 0, ty = 18, ts = f.s + 120;
  if (g && g.s > f.s) {
    const eta = (g.s - f.s) / f.v, ph = (f.t + eta) * g.w + g.ph;
    tx = g.x + (g.ax || 0) * Math.sin(ph) + wob[0]; ty = g.y + (g.ay || 0) * Math.sin(ph) + wob[1]; ts = g.s;
  }
  // Where the nose will be shortly, against where it should point.
  const q = f.Q * LEAD, w = f.Y * LEAD, n = [0, 1, 2].map(i => B[6 + i] + B[3 + i] * q + B[i] * w);
  let e = [tx - f.x - f.d[0] * f.v * LEAD, ty - f.y - f.d[1] * f.v * LEAD, Math.max(25, ts - f.s - f.v * LEAD)];
  const l = Math.hypot(...e); e = e.map((v, i) => v / l - n[i]);
  const dot = i => e[0] * B[i] + e[1] * B[i + 1] + e[2] * B[i + 2];
  // Pitch and yaw point the nose, roll keeps the wings level, or on edge for a narrow gate.
  let bank = -Math.atan2(f.sinBank, f.cosBank);
  const t = poses && f.target; // roll to the attitude shown in the ring, in good time
  if (t && (t.s - f.s) / f.v < (t.pose === Math.PI ? 1.8 : 1.2)) { bank += t.pose; if (t.pose < Math.PI && Math.abs(bank) > Math.PI) bank -= Math.sign(bank) * 2 * Math.PI; }
  return { pitch: dot(3) * 2.4 / p.pr, yaw: dot(0) * 2.4 / p.yr, roll: (bank - f.P * LEAD) * 3 / p.rr };
}
