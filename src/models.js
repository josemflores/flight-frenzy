// All art is code: palette + voxel models. No image files are ever downloaded.
import { Vox } from './voxel.js';
import { GLYPHS } from './font.js';

// Palette. Indices >= 40 take the per-instance tint, >= 48 also ignore lighting.
export const PAL = new Uint8Array(64 * 4);
const P = {};
('white:f4f4ec lgrey:c2c8d4 grey:8a90a4 dgrey:50566c black:22222e red:e03c3c dred:a02840 orange:f48028 yellow:fcd040 ' +
  'cream:f4e0b4 green:58a83c lgreen:90cc4c dgreen:2c7844 pine:1c5c4c brown:80503c dbrown:54342c tan:c89864 blue:3c78dc ' +
  'navy:2c3c80 glass:78c8ec glassd:4890c4 skin:f0b088 barn:b83c34 barnd:882c30 roof:6c5c64 stone:c4b8a8 stoned:988c88 ' +
  'pink:f088a8 purple:7850a8 teal:38a8a0')
  .split(' ').forEach((e, i) => { const [n, h] = e.split(':'); def(n, i + 1, h); });
def('tint', 40, 'ffffff'); def('tintd', 41, 'c8ccec'); def('glow', 48, 'ffffff'); def('glowd', 49, 'c8b8d8');
def('lamp', 50, 'ff5048'); def('window', 51, 'ffe898'); def('fire', 52, 'ffb040'); def('fireh', 53, 'fff0b0');
function def(name, i, hex) {
  P[name] = i;
  const v = parseInt(hex, 16);
  PAL.set([v >> 16, v >> 8 & 255, v & 255, 255], i * 4);
}

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const abs = Math.abs, hyp = Math.hypot, floor = Math.floor;

// ---------------------------------------------------------------- planes (nose at high z)

/** Wing panel: chord [zBack, zFront] at the root and at the tip, optional dihedral. */
function wing(v, y, span, root, tip, col, { dih = 0, round = 2, thick = .55 } = {}) {
  for (let x = 0; x < v.w; x++) {
    const dx = abs(x - v.cx), t = dx / span;
    if (t > 1) continue;
    const cut = Math.max(0, dx - (span - round));
    const a = root[0] + (tip[0] - root[0]) * t + cut, b = root[1] + (tip[1] - root[1]) * t - cut;
    const yy = Math.round(y + dih * t * t);
    for (let z = Math.round(a); z <= Math.round(b); z++) {
      const c = col(dx, z, z >= Math.round(b), z <= Math.round(a));
      v.set(x, yy, z, c);
      if (t < thick && z > a + 1 && z < b) v.set(x, yy + 1, z, c);
    }
  }
}
function fin(v, x, y0, y1, back, front, slope, col) {
  for (let y = y0; y <= y1; y++) for (let z = back; z <= front - (y - y0) * slope; z++) v.set(x, y, z, col(y, z));
}

function trainer() {
  const v = new Vox(45, 17, 34), c = v.cx;
  v.tube([[0, 7.5, .8, 1.2], [5, 7.3, 1.1, 1.8], [13, 7, 2.6, 3], [16, 7.3, 3.1, 4], [23, 7.2, 3.1, 4], [25, 5.8, 2.8, 2.8], [31, 5.4, 2.2, 2.2], [32, 5.4, 1.4, 1.4]],
    (x, y, z) => z >= 31 ? P.dgrey : z >= 28 ? P.red : y === 6 ? P.red : y === 5 ? P.navy : y <= 4 ? P.lgrey : P.white);
  // cabin glass with door frames
  v.map((x, y, z, k) => y >= 8 && y <= 10 && z >= 12 && z <= 25 && z !== 18 && z !== 14 && k === P.white ? (y === 10 ? P.glass : P.glassd) : undefined);
  wing(v, 11, 22, [14, 21], [15, 20], (dx, z, le) => dx > 18 ? P.red : le ? P.lgrey : dx > 15 && dx < 17.5 ? P.navy : z === 14 && dx > 9 ? P.lgrey : P.white);
  v.mline(3, 4, 18, 12, 10, 18, P.lgrey);
  wing(v, 8, 8, [0, 4], [0, 3], (dx, z) => dx > 5 ? P.red : P.white, { round: 1 });
  fin(v, c, 9, 15, 0, 6, .7, (y) => y > 13 ? P.navy : y > 10 ? P.red : P.white);
  v.mline(2, 3, 17, 6, 1, 17, P.grey);
  v.mbox(6, 0, 16, 7, 1, 18, P.black);
  v.box(c, 0, 27, c, 1, 29, P.black); v.box(c, 2, 28, c, 3, 28, P.grey);
  return { v, o: [c + .5, 7, 18], s: .25, dens: 2 };
}

function biplane() {
  const v = new Vox(43, 18, 31), c = v.cx;
  v.tube([[1, 8.4, .6, 1.2], [6, 8, 1.3, 1.9], [13, 7.6, 2.4, 2.8], [21, 7.2, 2.6, 2.9], [24, 7, 3, 3], [28, 7, 2.8, 2.8]],
    (x, y, z) => z === 28 ? ((x + y) & 1 ? P.black : P.dgrey) : z >= 24 ? P.yellow : y === 7 ? P.cream : P.red);
  v.box(c - 1, 9, 11, c + 1, 12, 14, 0);
  v.ell(c, 10.5, 12.5, 1.6, 1.8, 1.6, (x, y, z) => y >= 11 ? P.dbrown : z >= 13 ? P.skin : P.brown);
  v.box(c - 1, 11, 14, c + 1, 11, 14, P.black);
  v.box(c - 2, 10, 16, c + 2, 11, 16, P.glass);
  const chk = (dx, z, le) => le ? P.cream : dx > 13 ? ((floor(dx / 3) + floor(z / 3)) & 1 ? P.red : P.cream) : dx > 4 && dx < 7 ? P.yellow : P.red;
  wing(v, 15, 21, [17, 23], [18, 22], chk, { round: 3, thick: 0 });
  wing(v, 4, 19, [15, 21], [16, 20], chk, { round: 3, thick: 0 });
  for (const z of [17, 20]) { v.mline(14, 5, z - 1, 14, 14, z + 1, P.yellow); v.mline(3, 9, z, 4, 14, z + 1, P.lgrey); }
  wing(v, 9, 8, [0, 4], [0, 3], (dx) => dx > 5 ? P.cream : P.red, { round: 2, thick: 0 });
  fin(v, c, 10, 15, 0, 5, .6, (y) => y & 1 ? P.cream : P.red);
  v.mline(2, 4, 20, 5, 2, 20, P.yellow);
  v.mbox(5, 0, 19, 6, 2, 21, P.black);
  return { v, o: [c + .5, 7.5, 17], s: .25, dens: 2 };
}

function racer() {
  const v = new Vox(41, 16, 34), c = v.cx;
  v.tube([[0, 7.2, .5, 1.4], [8, 7.1, 1.6, 2.3], [16, 7, 2.5, 2.8], [24, 6.8, 2.6, 2.7], [30, 6.6, 2, 2], [32, 6.6, 1, 1]],
    (x, y, z) => z >= 31 ? P.black : y >= 8 ? P.orange : y === 7 ? P.black : y <= 5 && z < 20 ? P.white : (z + y * 2) % 12 < 3 ? P.black : P.white);
  v.ell(c, 9.4, 15, 2, 2.6, 5.5, (x, y, z) => y >= 9 ? (y > 10 ? P.glass : P.glassd) : undefined);
  wing(v, 6, 20, [12, 21], [14, 18], (dx, z, le, te) => dx > 17 ? P.black : le ? P.white : (dx + z * .8) % 13 < 3 ? P.white : te ? P.dred : P.orange);
  wing(v, 7, 9, [0, 5], [0, 3], (dx) => dx > 6 ? P.black : P.orange, { round: 1 });
  fin(v, c, 8, 15, 0, 7, .6, (y) => y > 13 ? P.black : y > 11 ? P.white : P.orange);
  v.mline(2, 4, 21, 6, 2, 21, P.white);
  v.mbox(6, 0, 20, 7, 1, 22, P.black);
  return { v, o: [c + .5, 7, 17], s: .25, dens: 2 };
}

function warbird() {
  const v = new Vox(47, 17, 38), c = v.cx;
  v.tube([[0, 8.2, .6, 1.6], [9, 7.8, 1.8, 2.5], [18, 7.4, 2.7, 3.2], [28, 7.3, 2.6, 2.9], [34, 7.2, 2, 2], [36, 7.2, 1, 1]],
    (x, y, z) => z >= 34 ? P.red : z >= 30 ? P.yellow : y >= 9 && z > 21 ? P.dgreen : z > 5 && z < 8 ? P.red : y >= 8 ? P.lgrey : P.grey);
  v.box(c - 1, 3, 11, c + 1, 4, 18, (x, y, z) => z === 18 ? P.black : P.grey);
  v.ell(c, 10, 17, 1.9, 2.6, 5, (x, y, z) => y >= 10 ? ((z % 4) ? P.glass : P.lgrey) : undefined);
  v.mbox(2, 8, 24, 2, 8, 31, (x, y, z) => z % 2 ? P.black : undefined);
  wing(v, 5, 23, [13, 24], [16, 20], (dx, z, le) => dx > 7 && dx < 13 ? (floor(dx - 7) % 4 < 2 ? P.black : P.white) : dx > 20 ? P.red : le ? P.white : P.lgrey, { dih: 2, round: 3 });
  wing(v, 9, 9, [0, 5], [0, 3], (dx) => dx > 7 ? P.red : P.lgrey, { round: 2 });
  fin(v, c, 9, 15, 0, 7, .6, (y) => y > 12 ? P.yellow : P.red);
  return { v, o: [c + .5, 7, 19], s: .25, dens: 2 };
}

function jet() {
  const v = new Vox(37, 15, 43), c = v.cx;
  v.tube([[0, 6, 2, 2], [8, 6.2, 3, 2.8], [21, 6.2, 2.8, 2.9], [32, 5.8, 1.9, 2.1], [42, 5.2, .3, .4]],
    (x, y, z) => z < 2 ? P.dgrey : z > 38 ? P.yellow : y === 6 ? P.yellow : y < 6 ? P.white : P.navy, 2.2);
  v.mbox(3, 5, 10, 5, 8, 23, (x, y, z) => z === 23 ? P.black : y === 6 ? P.yellow : y < 6 ? P.white : P.blue);
  v.ell(c, 8.4, 27, 1.8, 2.2, 5.5, (x, y) => y >= 8 ? (y > 9 ? P.glass : P.glassd) : undefined);
  wing(v, 5, 18, [4, 24], [3, 7], (dx, z, le) => dx > 15 ? P.red : le ? P.yellow : (z + dx) % 14 < 3 ? P.yellow : P.navy, { round: 0, thick: .35 });
  wing(v, 6, 9, [0, 5], [0, 2], () => P.navy, { round: 0 });
  for (const s of [-1, 1]) fin(v, c + s * 4, 8, 14, 1, 8, .8, (y) => y > 12 ? P.red : y > 10 ? P.yellow : P.navy);
  v.box(c - 1, 5, 0, c + 1, 7, 0, P.fire); v.set(c, 6, 0, P.fireh);
  return { v, o: [c + .5, 6.5, 19], s: .25, dens: 2 };
}

function gear() { // shown under planes with retractable wheels while they are on the ground
  const v = new Vox(17, 6, 24), c = v.cx;
  v.mbox(6, 2, 12, 6, 5, 12, P.lgrey); v.mbox(6, 0, 11, 7, 2, 13, P.black);
  v.box(c, 1, 2, c, 5, 2, P.lgrey); v.box(c, 0, 1, c, 1, 3, P.black);
  return { v, o: [c + .5, 7, 9], s: .25, dens: 2 };
}

function prop() {
  const v = new Vox(23, 23, 1), c = 11;
  for (let y = 0; y < 23; y++) for (let x = 0; x < 23; x++) {
    const r = hyp(x - c, y - c);
    if (r < 11.3 && (abs(y - c) < 1.2 || r < 2)) v.set(x, y, 0, r > 9 ? P.yellow : r < 2 ? P.lgrey : P.dgrey);
  }
  return { v, o: [11.5, 11.5, .5], s: .16 };
}

// ---------------------------------------------------------------- course pieces

function ring() {
  const v = new Vox(35, 35, 4), c = 17;
  for (let y = 0; y < 35; y++) for (let x = 0; x < 35; x++) {
    const r = hyp(x - c, y - c), a = Math.atan2(y - c, x - c) / Math.PI * 12;
    for (let z = 0; z < 4; z++) {
      const in2 = z === 1 || z === 2;
      if (r < 17.4 && r > (in2 ? 13.6 : 14.6) && r < (in2 ? 17.4 : 16.4)) v.set(x, y, z, (floor(a + 24) & 1) ? P.glow : P.glowd);
    }
  }
  return { v, o: [17.5, 17.5, 2], s: 1 / 14 }; // inner radius = 1 unit, scaled per ring
}
function pylon() {
  const v = new Vox(9, 40, 9);
  for (let y = 0; y < 40; y++) {
    const r = y < 2 ? 4.2 : 3.4 - y * .055;
    for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++) if (hyp(x - 4, z - 4) <= r) v.set(x, y, z, y < 2 ? P.dgrey : floor(y / 6) & 1 ? P.white : P.red);
  }
  return { v, o: [4.5, 0, 4.5], s: .66 };
}
function balloon() {
  const v = new Vox(25, 36, 25);
  for (let y = 9; y < 36; y++) {
    const t = (y - 23) / 12.5, r = y >= 23 ? 12.3 * Math.sqrt(Math.max(0, 1 - t * t)) : 12.3 - ((23 - y) / 14) ** 1.7 * 8.6;
    for (let z = 0; z < 25; z++) for (let x = 0; x < 25; x++) {
      const d = hyp(x - 12, z - 12), a = floor((Math.atan2(z - 12, x - 12) / Math.PI + 1) * 6);
      if (d <= r) v.set(x, y, z, y > 21 && y < 25 ? P.cream : a & 1 ? P.tint : P.white);
    }
  }
  for (const x of [10, 14]) for (const z of [10, 14]) v.line(x, 3, z, x + (x - 12) * .6, 9, z + (z - 12) * .6, P.dbrown);
  v.box(10, 0, 10, 14, 3, 14, (x, y, z) => y === 3 ? P.brown : (x + y) & 1 ? P.tan : P.brown);
  v.box(11, 4, 11, 13, 5, 12, P.navy); v.set(11, 6, 11, P.skin); v.set(13, 6, 12, P.skin);
  v.box(12, 8, 12, 12, 9, 12, P.fire);
  return { v, o: [12.5, 22, 12.5], s: .66 };
}
function barn() { // open at both ends: fly through it
  const v = new Vox(40, 27, 30), hw = 12, hh = 17;
  for (let x = 0; x < 40; x++) {
    const dx = abs(x - 19.5), top = Math.round(dx > 12 ? 26 - 5 - (dx - 12) * .9 : 26 - dx * .42);
    for (let y = 0; y <= top; y++) for (let z = 0; z < 30; z++) {
      if (dx < hw && y < hh) continue;
      const end = z === 0 || z === 29, trim = (dx < hw + 1.2 && y < hh + 1) || dx > 18.6;
      v.set(x, y, z, y >= top - 1 ? ((z >> 1) & 1 ? P.roof : P.dgrey) : trim ? P.white : end && y > 19 && dx < 3 && y < 23 ? P.window : (x & 1) ? P.barn : P.barnd);
    }
  }
  return { v, o: [20, 0, 15], s: .72 };
}
function mill() {
  const v = new Vox(15, 34, 15);
  for (let y = 0; y < 34; y++) {
    const r = y < 27 ? 6.6 - y * .12 : 4.6 - ((y - 27) / 7) ** 2 * 4.2;
    for (let z = 0; z < 15; z++) for (let x = 0; x < 15; x++) if (hyp(x - 7, z - 7) <= r)
      v.set(x, y, z, y >= 27 ? P.barnd : y === 26 ? P.white : (y === 8 || y === 9 || y === 18 || y === 19) && x > 5 && x < 9 ? P.window : (x * 3 + y * 5 + z * 7) % 11 ? P.cream : P.stone);
  }
  v.box(6, 0, 0, 8, 5, 2, P.brown);
  v.box(7, 29, 0, 7, 29, 4, P.dgrey);
  return { v, o: [7.5, 0, 7.5], s: .68 };
}
function blades() {
  const v = new Vox(41, 41, 2), c = 20;
  for (let r = 1; r <= 20; r++) for (let k = 0; k < 4; k++) {
    const dx = [1, 0, -1, 0][k], dy = [0, 1, 0, -1][k];
    v.box(c + dx * r, c + dy * r, 0, c + dx * r, c + dy * r, 1, P.dbrown);
    if (r > 4) for (let w = 1; w <= 5; w++) v.set(c + dx * r - dy * w, c + dy * r + dx * w, 0, r % 5 === 0 || w === 5 ? P.brown : P.white);
  }
  v.box(19, 19, 0, 21, 21, 1, P.red);
  return { v, o: [20.5, 20.5, 1], s: .56 };
}
function mast() {
  const v = new Vox(7, 56, 7);
  for (let y = 0; y < 54; y++) {
    const r = y < 30 ? 3 - floor(y / 15) : 1, c = floor(y / 7) & 1 ? P.white : P.red;
    for (const x of [3 - r, 3 + r]) for (const z of [3 - r, 3 + r]) v.set(x, y, z, c);
    if (y % 4 === 0) v.box(3 - r, y, 3 - r, 3 + r, y, 3 + r, c);
    else { const d = (y % 4) / 2 * r - r; v.set(3 + d, y, 3 - r, c); v.set(3 - d, y, 3 + r, c); }
  }
  v.box(3, 54, 3, 3, 55, 3, P.lamp); v.box(1, 30, 1, 5, 30, 5, P.lamp);
  return { v, o: [3.5, 0, 3.5], s: .72 };
}
function blimp() {
  const v = new Vox(19, 21, 46), c = 9;
  v.tube([[1, 12, 1, 1], [5, 12, 4, 4], [13, 12, 7.4, 7.4], [28, 12, 8, 8], [38, 12, 6, 6], [43, 12, 3, 3], [45, 12, 1, 1]],
    (x, y, z) => z > 40 ? P.red : abs(y - 12) < 2 ? (z > 14 && z < 34 && (z >> 1) % 3 ? P.tint : P.navy) : (z >> 3) & 1 ? P.lgrey : P.white, 2);
  v.box(c - 1, 2, 20, c + 1, 4, 30, (x, y, z) => y === 3 && z & 1 ? P.window : P.dgrey);
  for (let i = 0; i < 6; i++) { v.box(c, 12 + i, 0, c, 14 + i, 6 - i, P.red); v.box(c - 3 - i, 12, 0, c + 3 + i, 12, 6 - i, P.red); }
  return { v, o: [9.5, 11, 23], s: .8 };
}
function arch() {
  const v = new Vox(63, 28, 4);
  for (let x = 0; x < 63; x++) for (let y = 0; y < 28; y++) {
    const dx = abs(x - 31);
    if (!(dx > 27 || y > 21)) continue;
    if (dx > 27 && y > 25 && dx > 29) continue;
    for (let z = 0; z < 4; z++) v.set(x, y, z, y > 21 ? ((x >> 1) + (y >> 1)) & 1 ? P.black : P.white : (y >> 2) & 1 ? P.tint : P.white);
  }
  return { v, o: [31.5, 0, 2], s: .95 };
}

// ---------------------------------------------------------------- scenery

function pineTree() {
  const v = new Vox(13, 23, 13);
  v.box(5, 0, 5, 7, 4, 7, P.dbrown);
  for (let y = 3; y < 23; y++) {
    const r = (1 - ((y - 3) % 7) / 9) * (6.2 - floor((y - 3) / 7) * 1.7) - (y > 20 ? .8 : 0);
    for (let z = 0; z < 13; z++) for (let x = 0; x < 13; x++) if (hyp(x - 6, z - 6) <= r) v.set(x, y, z, (y - 3) % 7 === 0 || rnd() < .25 ? P.pine : P.dgreen);
  }
  return { v, o: [6.5, 0, 6.5], s: .5 };
}
function oakTree() {
  const v = new Vox(15, 17, 15);
  v.box(6, 0, 6, 8, 7, 8, P.brown);
  const leaf = (x, y) => rnd() < .22 ? P.lgreen : y < 8 || rnd() < .15 ? P.dgreen : P.green;
  v.ell(7, 10, 7, 6.4, 5.4, 6.4, leaf); v.ell(4, 8, 9, 4, 3.4, 4, leaf); v.ell(10, 12, 5, 4, 4, 4, leaf);
  return { v, o: [7.5, 0, 7.5], s: .55 };
}
function bush() {
  const v = new Vox(9, 6, 9);
  v.ell(4, 1.5, 4, 4.3, 4, 4.3, () => rnd() < .2 ? P.pink : rnd() < .4 ? P.lgreen : P.green);
  return { v, o: [4.5, 0, 4.5], s: .35 };
}
function house() {
  const v = new Vox(15, 14, 13);
  v.box(1, 0, 1, 13, 7, 11, (x, y, z) => y > 2 && y < 6 && ((x % 4 > 1 && (z === 1 || z === 11)) || (z % 4 > 1 && (x === 1 || x === 13))) ? P.glassd : P.cream);
  v.box(6, 0, 1, 8, 4, 1, P.brown);
  for (let i = 0; i < 7; i++) v.box(0, 7 + i, i, 14, 7 + i, 12 - i, P.tint);
  v.box(11, 9, 7, 12, 13, 8, P.barnd);
  return { v, o: [7.5, 0, 6.5], s: .72 };
}
function silo() {
  const v = new Vox(9, 22, 9);
  for (let y = 0; y < 22; y++) for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++)
    if (hyp(x - 4, z - 4) <= (y > 17 ? 4.3 - ((y - 17) / 4.6) ** 2 * 4 : 4.3)) v.set(x, y, z, y > 17 ? P.barn : y % 4 === 0 ? P.grey : P.lgrey);
  return { v, o: [4.5, 0, 4.5], s: .7 };
}
function cloud(n) {
  const v = new Vox(30, 11, 18);
  for (let i = 0; i < n; i++) v.ell(5 + rnd() * 20, 3 + rnd() * 2, 5 + rnd() * 8, 4 + rnd() * 3, 3 + rnd() * 3, 4 + rnd() * 3, (x, y) => y < 2 ? P.tintd : P.tint);
  return { v, o: [15, 5, 9], s: 1.5 };
}
function cow() {
  const v = new Vox(4, 6, 9), c = (x, y, z) => (x * 5 + y * 3 + z * 7) % 9 < 3 ? P.black : P.white;
  v.box(0, 2, 1, 3, 4, 6, c); v.box(1, 3, 7, 2, 5, 8, (x, y, z) => z === 8 && y < 5 ? P.pink : P.white);
  for (const x of [0, 3]) for (const z of [1, 6]) v.box(x, 0, z, x, 1, z, P.white);
  return { v, o: [2, 0, 4], s: .36 };
}
function bale() {
  const v = new Vox(5, 5, 5);
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) for (let z = 0; z < 5; z++) if (hyp(y - 2, z - 2) < 2.6) v.set(x, y, z, x % 2 ? P.tan : P.yellow);
  return { v, o: [2.5, 0, 2.5], s: .42 };
}
function ctower() {
  const v = new Vox(13, 30, 13);
  v.box(3, 0, 3, 9, 20, 9, (x, y) => y % 6 === 3 && x % 3 ? P.glassd : P.white);
  v.box(1, 20, 1, 11, 21, 11, P.red); v.box(1, 22, 1, 11, 25, 11, (x, y) => (x === 1 || x === 11) && y === 22 ? P.lgrey : P.glass);
  v.box(0, 26, 0, 12, 26, 12, P.white); v.box(6, 27, 6, 6, 29, 6, P.lamp);
  return { v, o: [6.5, 0, 6.5], s: .75 };
}
function shed() { // aircraft hangar with a round roof, door facing +z
  const v = new Vox(34, 16, 24);
  for (let x = 0; x < 34; x++) for (let y = 0; y < 16; y++) {
    const e = ((x - 16.5) / 17) ** 2 + (y / 15.6) ** 2;
    if (e > 1) continue;
    for (let z = 0; z < 24; z++) {
      if (z > 1 && e < .8 && abs(x - 16.5) < 13 && y < 11) continue;
      v.set(x, y, z, e > .86 ? (z % 6 < 1 ? P.grey : P.lgrey) : z > 21 && y > 11 && y < 14 && abs(x - 16.5) < 8 ? P.tint : P.stoned);
    }
  }
  return { v, o: [17, 0, 12], s: .8 };
}
function stand() { // grandstand full of people
  const v = new Vox(12, 12, 34), shirt = [P.red, P.yellow, P.blue, P.white, P.teal, P.pink, P.orange, P.purple];
  for (let i = 0; i < 5; i++) {
    v.box(i * 2, 0, 0, i * 2 + 1, i + 1, 33, P.lgrey);
    for (let z = 1; z < 33; z += 2) if (rnd() < .85) { v.box(i * 2, i + 2, z, i * 2, i + 3, z, shirt[floor(rnd() * 8)]); v.set(i * 2, i + 4, z, rnd() < .5 ? P.skin : P.brown); }
  }
  v.box(10, 0, 0, 11, 11, 33, (x, y, z) => z % 11 === 0 || y > 9 ? P.navy : undefined);
  v.box(2, 11, 0, 11, 11, 33, (x, y, z) => (z >> 2) & 1 ? P.white : P.red);
  return { v, o: [6, 0, 17], s: .6 };
}
function sock() {
  const v = new Vox(12, 14, 3);
  v.box(0, 0, 1, 0, 13, 1, P.lgrey);
  for (let x = 1; x < 11; x++) v.box(x, 11 - (x >> 2), x < 7 ? 0 : 1, x, 13 - (x >> 2) - (x > 6 ? 1 : 0), x < 7 ? 2 : 1, (x >> 1) & 1 ? P.white : P.orange);
  return { v, o: [.5, 0, 1.5], s: .55 };
}

/** One extruded letter for the title logo. */
function letter(ch) {
  const g = GLYPHS[ch.charCodeAt(0) - 32], v = new Vox(12, 16, 5);
  const on = (x, y) => { x >>= 1; y = 6 - (y >> 1); return x >= 0 && x < 5 && y >= 0 && y < 7 && g[x] >> y & 1; };
  for (let y = 0; y < 14; y++) for (let x = 0; x < 11; x++) if (on(x, y) || on(x - 1, y))
    for (let z = 0; z < 5; z++) v.set(x, y + 1, z, z > 1 ? P.dred : y > 10 ? P.white : y > 7 ? P.yellow : y > 3 ? P.orange : P.red);
  return { v, o: [5.5, 8, 2], s: 1 / 14, dens: 2 };
}

/** Flat plane outline for the middle of a ring. Fin up, wheels down, so every attitude reads at a glance. */
function pose() {
  const v = new Vox(31, 17, 2), c = v.cx, p = P.glow;
  v.mbox(0, 7, 0, 15, 8, 1, p); v.mbox(0, 9, 0, 9, 9, 1, p);        // wing
  v.ell(c, 7, .5, 3.2, 3.6, 2, p);                                  // body
  v.box(c - 1, 9, 0, c + 1, 16, 1, p); v.mbox(0, 13, 0, 5, 14, 1, p); // fin and tailplane
  for (const q of [-4, 4]) { v.line(c + q * .5, 4, 0, c + q, 1, 0, p); v.line(c + q * .5, 4, 1, c + q, 1, 1, p); v.box(c + q - 1, 0, 0, c + q + 1, 2, 1, p); }
  return { v, o: [c + .5, 8, 1], s: 1 / 15.5 };                     // half span = 1 unit, scaled per ring
}

export const LOGO = ['FLIGHT', 'FRENZY'];
const list = {
  trainer, biplane, racer, warbird, jet, gear, prop, ring, pose, pylon, balloon, barn, mill, blades, mast, blimp, arch,
  pine: pineTree, oak: oakTree, bush, house, silo, cloudA: () => cloud(5), cloudB: () => cloud(8), cow, bale, ctower, shed, stand, sock,
};
for (const ch of new Set(LOGO.join(''))) list['L' + ch] = () => letter(ch);

/** Model name -> numeric id used by the renderer. */
export const M = {};
Object.keys(list).forEach((k, i) => { M[k] = i; });
export const buildModels = () => Object.values(list).map(f => f());
