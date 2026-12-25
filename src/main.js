// Boot, game states, camera and scene assembly.
import { Renderer } from './render.js';
import { basis } from './attitude.js';
import { M, LOGO } from './models.js';
import { makeLevel, clamp, lerp, smooth, RUNWAY_END } from './level.js';
import { Flight, medals, CHAIN_TIME } from './sim.js';
import { EasyFlight } from './easy.js';
import { PLANES } from './planes.js';
import { initInput, pollInput, endFrame, press, mouse, look, capture, release, ROLL } from './input.js';
import { ui, C, text, width, rect, panel, bar, menu, num } from './ui.js';
import { spawn, burst, stepFx, clearFx } from './fx.js';
import { save, store } from './save.js';
import * as snd from './audio.js';

const canvas = document.getElementById('c'), msg = document.getElementById('msg');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const hex = (h, k = 1) => [(h >> 16) / 255 * k, (h >> 8 & 255) / 255 * k, (h & 255) / 255 * k];

// Same countryside every level; only the hour of the day moves on.
const SKIES = [
  { top: 0x2c68d0, mid: 0x6cb8f0, hor: 0xd0ecf0, sunC: 0xfffce0, light: hex(0xfffaf0, 1.12), amb: 0x5c68a8, ground: 0xffffff, az: -.7, el: .62 },
  { top: 0x3c64b8, mid: 0xf0b070, hor: 0xfce4b0, sunC: 0xfff0a0, light: hex(0xffecc0, 1.14), amb: 0x74588c, ground: 0xfff0d8, az: .5, el: .34 },
  { top: 0x34348c, mid: 0xe86c70, hor: 0xfcb47c, sunC: 0xffe088, light: hex(0xffd0a0, 1.12), amb: 0x5c4488, ground: 0xf8d8d0, az: -.3, el: .2 },
  { top: 0x181850, mid: 0x5848a0, hor: 0xc880a8, sunC: 0xf8e8f8, light: hex(0xd8b8e0, 1.05), amb: 0x363878, ground: 0xc8b8e0, az: .8, el: .45 },
].map(k => ({
  top: hex(k.top), mid: hex(k.mid), hor: hex(k.hor), sunC: hex(k.sunC), light: k.light, amb: hex(k.amb), ground: hex(k.ground),
  sky: [Math.sin(k.az) * Math.cos(k.el), Math.sin(k.el), Math.cos(k.az) * Math.cos(k.el)],
}));
// Models are lit from over the camera's shoulder so the side we see is always the bright one.
const KEY = (l => l.map(v => v / Math.hypot(...l)))([-.45, .75, -.5]);
const SUN = [...KEY];
const RING = [[1, .8, .2], [.35, .72, 1], [1, .45, .62], [.45, 1, .55], [.78, .5, 1]];
const BALLOON = [[.95, .3, .28], [.25, .55, .95], [1, .75, .2], [.6, .35, .85], [.2, .75, .55]];
const PARK_Y = 1.75, PARK_S = 20;

/** Landscape windows put menus left and the plane right; portrait stacks them. */
const wideView = () => R.W > R.H * 1.05;
let R, L, F, env, mode = 'title', T = 0, last = 0;
let run = { n: 1, total: 0, shown: 0 }, back = 'title', shop = 0, tally = null, overAt = 0;
const cam = { x: 14, y: 6, s: 36, yaw: 3.6, pitch: -.1, roll: 0, zoom: 1.8 }, from = { ...cam }; let blend = 1;
let shake = 0, flash = [1, 1, 1, 0], head = 0, spin = 0, banner = null, toast = null, tips = 0;
const pops = [];
const B = new Float32Array(9), B2 = new Float32Array(9), YB = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// ---------------------------------------------------------------- flow
const plane = () => PLANES[save.plane];
function load(n, seed = Math.random() * 1e9 | 0) {
  L = makeLevel(n, seed, plane().spd);
  env = SKIES[Math.floor((n - 1) / 2) % SKIES.length];
  F = newFlight({ takeoff: true });
  run.n = n; head = 0;
  clearFx();
}
function go(m) { mode = m; ui.sel = 0; }
function toTitle(n = Math.min(run.n, save.max)) { release(); load(n); run.total = run.shown = 0; snap(); go('title'); snd.engine(false); }
/** Glide from wherever the camera is into the next shot. */
function snap(k = 0) { Object.assign(from, cam); blend = k; }

/** Easy and normal mode are two ways to fly the same course; everything else is shared. */
const newFlight = o => new (save.easy ? EasyFlight : Flight)(L, plane(), onFx, o);
const bestKey = () => save.easy ? 'bestEasy' : 'best';
function takeOff() {
  F = newFlight({ takeoff: true });
  run.total = run.shown = 0; tips = run.n <= 2 ? 1 : 0;
  resetEye(); snap(); go('fly'); capture(); pops.length = 0;
  banner = { a: 'LEVEL ' + run.n, b: L.name, t: 0 };
  snd.sfx('whoosh');
}
function nextLevel() {
  const hull = Math.min(plane().hull, F.hull + 2);
  load(run.n + 1);
  F = newFlight({ hull });
  blend = 1; go('fly'); capture(); pops.length = 0; flash = [1, 1, 1, 1];
  resetEye(); camFly(0);
  banner = { a: 'LEVEL ' + run.n, b: L.name, t: 0 };
}
function retry() { load(run.n, L.seed); takeOff(); }

function finish() {
  release();
  const m = medals(L), sc = F.score, k = m.filter(v => sc >= v).length, st = F.st;
  const cash = st.hit * 10 + st.perfect * 5 + st.poses * 25 + st.tricks * 4 + Math.round([0, 100, 250, 600][k] * (1 + (run.n - 1) * .15) / 10) * 10;
  run.total += sc; F.score = 0;
  save.cash += cash; save.max = Math.max(save.max, run.n + 1);
  const rec = run.total > save[bestKey()]; if (rec) save[bestKey()] = run.total;
  store();
  tally = { sc, k, m, cash, rec, t: 0 };
  snd.sfx('win'); snap(); go('clear'); toast = null; banner = null;
}
function gameOver() {
  release();
  const cash = F.st.hit * 5; run.total += F.score; F.score = 0;
  const rec = run.total > save[bestKey()] && run.total > 0; if (rec) save[bestKey()] = run.total;
  save.cash += cash; store();
  tally = { cash, rec, t: 0 };
  snd.sfx('over'); snd.engine(false); go('over');
}

// ---------------------------------------------------------------- simulation events -> juice
function pop(t, sub, col) { pops.unshift({ t, sub, col, a: 0 }); if (pops.length > 3) pops.pop(); }
let toldStale = 0;
const matchHint = w => {
  const i = w === 'RIGHT' ? 1 : 0;
  return (w === 'INVERT' ? (save.easy ? 'HOLD F' : 'ROLL UPSIDE DOWN')
    : save.easy ? 'HOLD ' + [['^', '_'], ['LEFT MOUSE BUTTON', 'RIGHT MOUSE BUTTON'], ['Q', 'E']][save.roll][i] : 'ROLL ' + w) + ' TO MATCH THE PLANE IN THE RING';
};
function onFx(e, a) {
  switch (e) {
    case 'ring': {
      a.g.t = .001; const x = F.rx(a.g), y = F.ry(a.g), c = RING[a.g.k].map(v => v * 255 | 0), col = c[0] << 16 | c[1] << 8 | c[2];
      for (let i = 0; i < 14; i++) { const q = i / 14 * 6.283; spawn(x + Math.cos(q) * a.g.r, y + Math.sin(q) * a.g.r, a.g.s, Math.cos(q) * 9, Math.sin(q) * 9, F.v * .7, .5, .5, i & 1 ? col : 0xffffff); }
      snd.sfx('ring', a.m);
      if (a.posed && !a.match) { snd.sfx('no'); pop('WRONG ANGLE', '+50', C.red); }
      else if (a.perfect) { snd.sfx('perfect'); if (!a.posed) pop('PERFECT!', '+200', C.gold); }
      break;
    }
    case 'trick':
      pop(a.name + (a.stale > 1 ? '' : '!'), '+' + num(a.pts), a.pose ? C.green : a.stale > 1 ? C.dim : F.zone ? C.green : C.white); snd.sfx(a.stale > 1 ? 'move' : 'trick');
      if (a.stale === 2 && !toldStale) { toldStale = 1; banner = { a: 'REPEATS PAY LESS. MATCH A RING TO REFRESH', t: 0, hint: 1 }; }
      break;
    case 'bank': if (a.p >= 500) { toast = { t: '+' + num(a.p), a: 0 }; snd.sfx('bank'); } break;
    case 'miss': snd.sfx('miss'); break;
    case 'rotate': banner = { a: `TAP ${save.flip ? 'S' : 'W'} TO LIFT OFF`, t: 0, hint: 1 }; break;
    case 'loop': snd.sfx('loop'); break;
    case 'stall': snd.sfx('no'); break;
    case 'scrape': {
      const tree = a === 'pine' || a === 'oak', c = a === 'water' ? [0x4c98dc, 0xa8e0f4, 0xffffff] : tree ? [0x2c7838, 0x58b048, 0x98d858] : a === 'ground' ? [0xd0ba80, 0x98d858, 0xffffff] : [0xfcd040, 0xf4f4ec, 0x9098a8];
      shake = Math.max(shake, .35); burst(18, F.x, F.y - 1, F.s, 11, .6, .6, c, F.v * .7); snd.sfx('scrape'); break;
    }
    case 'touch': burst(8, F.x, F.y - 1.6, F.s, 6, .5, .5, [0xd0ba80, 0xffffff], F.v * .8); snd.sfx('move'); break;
    case 'reset': flash = [1, 1, 1, 1]; resetEye(); banner = { a: 'BACK ON COURSE', t: 0, hint: 1 }; break;
    case 'zone': if (a) snd.sfx('zone'); break;
    case 'hint': banner = { match: /INVERT|LEFT|RIGHT/.test(a), a: a.replace('{STEER}', save.easy ? 'FLY THROUGH THE RINGS' : 'W / S: PITCH    A / D: TURN').replace(/{(INVERT|LEFT|RIGHT)}/, (_, w) => matchHint(w)).replace('{ROLL}', (save.easy ? ['TAP ^ OR _ ARROW: ROLL    SPACE: LOOP', 'FLICK THE MOUSE: ROLL    SPACE: LOOP', 'TAP Q OR E: ROLL    SPACE: LOOP'] : ['HOLD ^ OR _ ARROW TO ROLL', 'SWIPE THE MOUSE SIDEWAYS TO ROLL', 'HOLD Q OR E TO ROLL'])[save.roll]), t: 0, hint: 1 }; break;
    case 'crash':
      shake = 1; flash = [1, .9, .7, .5]; snd.sfx('crash');
      burst(46, F.x, F.y, F.s, 22, .9, 1.1, a.k === 'water' ? [0x4c98dc, 0xa8e0f4, 0xffffff] : [0xf48028, 0xfcd040, 0xf4f4ec, 0x50566c], F.v * .5);
      if (a.lost > 400) pop('CHAIN LOST', '-' + num(a.lost), C.red); else pop(a.k === 'water' ? 'SPLASH!' : 'CRASH!', '', C.red);
      break;
    case 'boom': shake = 1.2; snd.sfx('boom'); burst(80, F.x, 2, F.s, 26, 1.4, 1.8, [0xf48028, 0xfcd040, 0x50566c, 0x22222e], F.v * .4); break;
    case 'finish': finish(); break;
  }
}

// ---------------------------------------------------------------- cameras
/**
 * Flying camera. It trails rather than locks: heading, height and position all lag, so the plane
 * slides around the frame and the pilot does the lining up. The mouse orbits it, the wheel zooms.
 */
const eye = { yaw: 0, pitch: 0, roll: 0, zoom: 1.78, dist: 25, push: 0, lx: 0, ly: 0, idle: 9, ex: 0, ey: 0, es: 0 };
const wrap = a => a - Math.round(a / 6.283185) * 6.283185;
function resetEye() { Object.assign(eye, { yaw: Math.atan2(F.B[6], F.B[8]), pitch: 0, roll: 0, zoom: 1.78, push: 0, lx: 0, ly: 0, idle: 9, ex: 0, ey: 0, es: 0 }); lock.on = 0; }
const EB = new Float64Array(9);
function camChase(dt) {
  const { B: P, d } = F, e = eye, k = r => 1 - Math.exp(-dt * r);
  // Follow the heading, except over the top of a loop, where "behind" would flip end over end.
  const turn = wrap(Math.atan2(P[6], P[8]) - e.yaw);
  if (Math.abs(P[7]) < .8 && (P[4] > .2 || Math.abs(turn) < 1.2)) e.yaw += turn * k(1.9);
  e.pitch += (Math.asin(clamp(d[1], -1, 1)) * .5 - e.pitch) * k(1.7);
  e.roll += (F.sinBank * .16 - e.roll) * k(2.5);
  e.zoom += ((F.boosting ? 1.5 : 1.78) - e.zoom) * k(2.5); e.push += ((F.boosting ? 4 : 0) - e.push) * k(2.5);
  // Position lag: whatever the plane does across the view opens a gap that closes slowly.
  const hx = Math.sin(e.yaw), hs = Math.cos(e.yaw), vx = d[0] * F.v, vs = d[2] * F.v, along = vx * hx + vs * hs, slip = along - F.v;
  const c = (v, m) => clamp(v * Math.exp(-dt * 1.9), -m, m);
  e.ex = c(e.ex - (vx - along * hx + slip * hx * .3) * dt, 13); e.es = c(e.es - (vs - along * hs + slip * hs * .3) * dt, 13);
  e.ey = c(e.ey - (d[1] * F.v + F.w) * dt, 8);
  mouseLook(dt);

  const yaw = e.yaw + e.lx, pitch = clamp(e.pitch - e.ly, -1.4, 1.2), D = e.dist + e.push, up = 4 + D * .1;
  basis(yaw, pitch, 0, EB);
  cam.x = F.x + e.ex - EB[6] * D + EB[3] * up; cam.s = F.s + e.es - EB[8] * D + EB[5] * up;
  cam.y = Math.max(F.y + e.ey - EB[7] * D + EB[4] * up, F.floor(cam.x, cam.s) + 1.6);
  cam.yaw = yaw + L.curve(F.s) / L.bend * .05 * Math.cos(yaw); cam.pitch = pitch - .1; cam.roll = e.roll; cam.zoom = e.zoom;
  // The leash: free to wander about the frame, never out of it.
  basis(cam.yaw, cam.pitch, 0, EB);
  const px = F.x - cam.x, py = F.y - cam.y, ps = F.s - cam.s, z = Math.max(1, px * EB[6] + py * EB[7] + ps * EB[8]);
  const ax = Math.atan((px * EB[0] + py * EB[1] + ps * EB[2]) / z), ay = Math.atan((px * EB[3] + py * EB[4] + ps * EB[5]) / z);
  const mx = Math.atan(R.W / R.H / e.zoom) * .6, my = Math.atan(1 / e.zoom) * .62;
  cam.yaw += ax - clamp(ax, -mx, mx); cam.pitch += ay - clamp(ay, -my * .62, my); // tighter below, where the score sits
}
/** Mouse (or arrow key) movement orbits the view; left alone it drifts back behind the plane. */
function mouseLook(dt) {
  const e = eye, k = r => 1 - Math.exp(-dt * r);
  if (blend >= 1 && (look.dx || look.dy)) { e.lx = wrap(e.lx + look.dx * .0042); e.ly = clamp(e.ly + look.dy * .0036, -1.25, 1.3); e.idle = 0; }
  else if (!look.held) e.idle += dt;
  if (press.view) e.idle = 99;
  if (e.idle > (save.free ? 90 : 2.5)) { const q = k(e.idle > 90 ? 9 : 1.6); e.lx -= e.lx * q; e.ly -= e.ly * q; if (Math.abs(e.lx) + Math.abs(e.ly) < .002) { e.lx = e.ly = 0; e.idle = 9; } }
  e.dist = clamp(e.dist + look.wheel * 2.5, 15, 55);
}
/**
 * Easy mode's camera: locked on behind the course, so the plane stays in view and rings stay ahead.
 * Looking around swings that same shot about the plane.
 */
const lock = { on: 0, x: 0, y: 7, pitch: 0, roll: 0, d: 24.5 };
function camLock(dt) {
  mouseLook(dt);
  const p = lock, e = eye, cut = !p.on, k = cut ? 1 : 1 - Math.exp(-dt * 7), slow = cut ? 1 : 1 - Math.exp(-dt * 2.5);
  const by = F.loop ? lerp(F.loop.y, F.y, .55) : F.y, turn = L.curve(F.cs) / L.bend; p.on = 1;
  p.d += ((F.loop ? 9 : F.boosting ? 3.5 : 0) + e.dist - .5 - p.d) * slow;
  p.x += (F.x * .84 - p.x) * k; p.y += (Math.max(by * .88 + 9, 7) - p.y) * (F.loop ? slow : k);
  p.pitch += (Math.atan2(F.y + 1.5 - p.y, p.d) * .55 - .02 - p.pitch) * k;
  p.roll += (clamp(F.vx / F.hnd, -1, 1) * .13 + turn * .05 - p.roll) * k;
  e.zoom += ((F.boosting ? 1.5 : 1.78) - e.zoom) * slow;
  // Offset from the plane, swung by the look angles (all zero most of the time).
  const c = Math.cos(e.lx), n = Math.sin(e.lx), v = Math.cos(e.ly), w = Math.sin(e.ly);
  let ox = p.x - F.x, oy = p.y - F.y, os = F.cs - p.d - F.s;
  [oy, os] = [oy * v - os * w, os * v + oy * w]; [ox, os] = [ox * c + os * n, os * c - ox * n];
  cam.x = F.x + ox; cam.y = Math.max(F.y + oy, F.floor(F.x + ox, F.s + os) + 1.6); cam.s = F.s + os;
  cam.yaw = (F.x - p.x) * .02 + turn * .1 + e.lx; cam.pitch = clamp(p.pitch - e.ly, -1.4, 1.2); cam.roll = p.roll; cam.zoom = e.zoom;
}
const camFly = dt => (F.easy ? camLock(dt) : camChase(dt));
/** Orbit a point; `side` slides the subject across the screen to make room for menus. */
function camOrbit(tx, ty, ts, a, dist, h, side, zoom = 1.8) {
  const c = Math.cos(a), n = Math.sin(a), x = tx + n * dist, s = ts + c * dist, y = ty + h;
  let yaw = Math.atan2(tx - x, ts - s) - side;
  while (yaw - from.yaw > Math.PI) yaw -= 6.2832; while (yaw - from.yaw < -Math.PI) yaw += 6.2832;
  Object.assign(cam, { x, y, s, yaw, pitch: -Math.atan2(h, dist) * .8, roll: 0, zoom });
}
function blendCam(dt, time) {
  if (blend >= 1) return;
  blend = Math.min(1, blend + dt / time);
  const k = smooth(0, 1, blend);
  let dy = cam.yaw - from.yaw; while (dy > Math.PI) dy -= 6.2832; while (dy < -Math.PI) dy += 6.2832;
  for (const q of ['x', 'y', 's', 'pitch', 'roll', 'zoom']) cam[q] = lerp(from[q], cam[q], k);
  cam.yaw = from.yaw + dy * k;
}

// ---------------------------------------------------------------- scene
function drawPlane(p, x, y, s, B, w, thr, wheels, shadow = 1) {
  const id = M[p.m], md = R.models[id];
  R.put(id, x, y, s, B, 1, 1, 1, 1, w, shadow);
  if (p.gear && wheels) R.put(M.gear, x, y, s, B, 1, 1, 1, 1, w, 1);
  if (p.prop) {
    const oy = (p.prop[1] + .5 - md.o[1]) * md.s, oz = (p.prop[2] - md.o[2]) * md.s;
    const c = Math.cos(spin), n = Math.sin(spin); // prop spins about the plane's own nose axis
    for (let i = 0; i < 3; i++) { B2[i] = B[i] * c - B[i + 3] * n; B2[i + 3] = B[i + 3] * c + B[i] * n; B2[i + 6] = B[i + 6]; }
    R.put(M.prop, x + B[3] * oy + B[6] * oz, y + B[4] * oy + B[7] * oz, s + B[5] * oy + B[8] * oz, B2, 1, 1, 1, 1, w, 0);
  } else if (thr && Math.random() < .9) {
    const k = p.tail - .6;
    spawn(x + B[6] * k, y + B[7] * k, s + B[8] * k, 0, 0, F.v * .75, .12, 1.1, Math.random() < .5 ? 0xffb040 : 0xfff0b0);
  }
}
function yawBasis(c, n) { YB[0] = c; YB[2] = -n; YB[6] = n; YB[8] = c; return YB; }
function props(back) {
  const i0 = Math.floor((cam.s - Math.max(30, back - 20)) / L.CELL), i1 = Math.floor((cam.s + 630 - back) / L.CELL);
  for (let i = i0; i <= i1; i++) for (const o of L.cell(i)) R.put(M[o.m], o.x, o.y, o.s, yawBasis(o.c, o.n), o.k, o.t[0], o.t[1], o.t[2], o.y > 40 ? 4 : 0, o.lo);
}
function course(dt) {
  const far = cam.s + 620, near = cam.s - 620;
  R.put(M.arch, 0, 0, RUNWAY_END - 20, yawBasis(1, 0), 1.35, .3, .6, .95, .5, 1);
  R.put(M.arch, 0, 0, L.length, YB, 1.35, .95, .3, .3, .5, 1);
  for (let i = 0; i < L.rings.length; i++) {
    const g = L.rings[i];
    if (g.s < near || g.s > far) continue;
    let k = g.r, w = .6, c = RING[g.k];
    if (g.st === 1) { g.t += dt; if (g.t > .2) continue; k *= 1 + g.t * 2.2; w = 4.6; }
    else if (g.st === 2) c = [.45, .42, .55];
    else if (i === F.ri) w += Math.round(2 + 2 * Math.sin(T * 9)); // the next ring pulses
    basis(0, 0, T * (i & 1 ? .6 : -.6), B);
    R.put(M.ring, F.rx(g), F.ry(g), g.s, B, k, c[0], c[1], c[2], w, 1);
    if (g.pose !== null && g.st !== 1) { // the attitude to fly through with; green once you have it
      const ok = i === F.ri && F.matches(g.pose), t = g.st ? c : ok ? [.35, 1, .45] : [1, 1, 1];
      basis(0, 0, g.pose, B); R.put(M.pose, F.rx(g), F.ry(g), g.s, B, g.r * .8, t[0], t[1], t[2], ok ? 3.6 : .6, 0);
    }
  }
  for (const o of L.obs) {
    if (o.s < near || o.s > far) continue;
    const x = F.ox(o), y = F.oy(o), w = o.hit ? .5 + 2 : .5;
    if (o.k === 'balloon') { const t = BALLOON[o.c || 0]; basis(o.ph + T * .15, 0, 0, B); R.put(M.balloon, x, y, o.s, B, 1, t[0], t[1], t[2], w, 1); }
    else if (o.k === 'blimp') { basis(Math.PI + Math.cos(T * o.w + o.ph) * .35, 0, 0, B); R.put(M.blimp, x, y, o.s, B, 1, .95, .75, .2, w, 1); }
    else if (o.k === 'mill') { R.put(M.mill, x, 0, o.s, yawBasis(-1, 0), 1, 1, 1, 1, w, 1); basis(0, 0, -(F.t * o.w + o.ph), B); R.put(M.blades, x, 20, o.s - 5, B, 1, 1, 1, 1, w, 1); }
    else R.put(M[o.k], x, 0, o.s, yawBasis(1, 0), o.k === 'barn' ? 1.25 : 1, 1, 1, 1, w, 1);
  }
}
function logo() {
  const Q = R.cam.R, z = 15, vw = 2 / R.cam.fx * z, vh = 2 / R.cam.fy * z; // visible size at this depth
  const wide = wideView(), k = Math.min(vw * (R.W > 430 ? .058 : .075), vh * .108), left = wide ? -vw * .5 + k * .95 : -k * 3.05;
  LOGO.forEach((word, r) => [...word].forEach((ch, i) => {
    const w = Math.sin(T * 1.7 - i * .5 - r), x = left + (i + (r ? .25 : 0)) * k * .98 + k * .4, y = vh * .5 - k * (1 + r * 1.22) + w * k * .05;
    basis(cam.yaw - w * .42, cam.pitch - .12, Math.sin(T * 1.1 + i) * .05, B);
    R.put(M['L' + ch], cam.x + Q[0] * x + Q[3] * y + Q[6] * z, cam.y + Q[1] * x + Q[4] * y + Q[7] * z, cam.s + Q[2] * x + Q[5] * y + Q[8] * z, B, k, 1, 1, 1, .9, 0);
  }));
}

// ---------------------------------------------------------------- HUD and screens
function hud() {
  const { W, H } = R, p = plane();
  run.shown += (run.total + F.score - run.shown) * .2;
  text(num(Math.round(run.shown)), 8, 7, C.white, 2);
  text('BEST ' + num(Math.max(save[bestKey()], run.total + F.score)), 8, 25, C.cream, 1, 0, 0);
  // progress
  const bw = Math.min(150, W * .3), bx = W / 2 - bw / 2, f = clamp((F.s - 60) / (L.length - 60), 0, 1);
  text('LEVEL ' + run.n, W / 2, 6, C.cream, 1, .5); bar(bx, 17, bw, 4, f, C.gold); rect(bx + bw * f - 1, 14, 3, 10, C.ink); rect(bx + bw * f, 15, 1, 8, C.white);
  for (let i = 0; i < p.hull; i++) text('[', W - 8 - (p.hull - i) * 11, 7, i < F.hull ? (F.inv > 0 && T * 10 & 1 ? C.white : C.red) : 0x3a3e68);
  text(F.st.hit + '/' + L.rings.length, W - 8, 19, C.gold, 1, 1); text('\\', W - 12 - width(F.st.hit + '/' + L.rings.length), 19, C.gold, 1, 1);
  text(F.st.poses + '/' + poseCount(), W - 8, 31, RINGC, 1, 1); text('MATCHED', W - 12 - width(F.st.poses + '/' + poseCount()), 31, C.cream, 1, 1, 0);
  // boost
  const by = H - 15;
  text(']', 8, by, F.boosting ? C.white : C.blue); bar(19, by + 1, 62 * Math.min(1.5, p.bst), 5, F.boost, F.boosting ? C.white : F.boost > .25 ? C.blue : C.orange, p.bst);
  text(Math.round(F.v * 2.3) + ' KTS', 8, by - 12, C.cream);
  if (F.stall && T * 8 & 1) text('STALL - NOSE DOWN', W / 2, H * .62, C.red, 1, .5);
  text(Math.max(0, Math.round((F.y - 1.75 - F.floor()) * 3.3)) + ' FT', W - 40, by - 1, C.cream, 1, 1);
  attitude(W - 21, H - 21);
  // chain: the bar only drains while nothing is happening, and turns green while a trick is under way
  if (F.base) {
    const s = F.mult >= 10 ? 3 : 2, y = H - 14 - s * 8, a = num(F.base) + ' ', b = 'X' + F.mult, w = width(a, 2) + 6 + width(b, s), x = W / 2 - w / 2;
    text(a, x, H - 30, C.white, 2); text(b, x + width(a, 2) + 6, y, F.mult >= 10 ? C.orange : C.gold, s);
    const t = clamp(F.ct / CHAIN_TIME, 0, 1); bar(W / 2 - 45, H - 9, 90, 3, t, F.busy ? (T * 8 & 1 ? C.white : C.green) : t < .35 ? C.red : C.gold);
  }
  if (F.prog) { const [t, f] = F.prog, y = H - (F.base ? 46 : 22); text(t, W / 2 - 34, y, C.white, 1, 0, 0); bar(W / 2 - 6, y + 2, 40, 3, f, C.green); }
  if (F.lost > 1.2) { text('TURN BACK TO THE COURSE', W / 2, H * .42, T * 5 & 1 ? C.red : C.white, 1, .5); text(Math.ceil(7 - F.lost), W / 2, H * .42 + 12, C.gold, 2, .5); }
  else nextRing();
  if (F.zone) text('TRICKS X2', W - 8, 32, T * 6 & 1 ? C.green : C.white, 1, 1);
}
/** Little attitude indicator: which way is up, for when the view is not telling you. */
function attitude(cx, cy) {
  const cb = F.cosBank, sb = F.sinBank, p = Math.asin(clamp(F.B[7], -1, 1)) * 5.5;
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) {
    const q = i * i + j * j;
    if (q > 58) continue;
    const h = -j * cb - i * sb + p; // height above the horizon in the pilot's frame
    rect(cx + i * 2 - 1, cy + j * 2 - 1, 2, 2, q > 45 ? C.ink : Math.abs(h) < .55 ? C.white : h > 0 ? 0x58a8f0 : 0x98683c);
  }
  const g = F.target; // where the wings have to go for the next ring
  if (g && (g.s - F.s) / F.v < 4) {
    const a = g.pose - Math.atan2(sb, cb), c = Math.cos(a), n = Math.sin(a), col = F.matches(g.pose) ? C.green : RINGC;
    for (let i = -12; i <= 12; i += 2) rect(cx + i * c - 1, cy + i * n - 1, 2, 2, col);
    for (let i = 2; i <= 6; i += 2) rect(cx + i * n - 1, cy - i * c - 1, 2, 2, col); // fin
  }
  rect(cx - 7, cy - 1, 5, 2, C.gold); rect(cx + 3, cy - 1, 5, 2, C.gold); rect(cx - 1, cy - 1, 2, 2, C.gold);
}
/** When the next ring is out of view, a small marker sits on the edge of the screen it lies beyond. */
const spot = [0, 0, 0];
function nextRing() {
  const g = L.rings[F.ri], { W, H } = R;
  if (!g) return;
  R.project(F.rx(g), F.ry(g), g.s, E, spot);
  let [x, y, z] = spot; const m = 14;
  if (z > 0 && x > m && x < W - m && y > m && y < H - m) return;
  x -= W / 2; y -= H / 2; if (z < 0) y = Math.abs(y) + H * .2;
  const k = Math.min((W / 2 - m) / Math.max(1, Math.abs(x)), (H / 2 - 34) / Math.max(1, Math.abs(y)));
  text('\\', W / 2 + x * k, H / 2 + y * k - 3, T * 4 & 1 ? C.gold : C.orange, 1, .5);
}
function popups(dt) {
  const { W, H } = R;
  let y = H * .2;
  for (let i = 0; i < pops.length; i++) {
    const p = pops[i]; p.a += dt;
    if (p.a > 1.25) { pops.splice(i--, 1); continue; }
    const s = i ? 1 : p.a < .06 ? 3 : 2, a = p.a > 1 && T * 20 & 1 ? 0 : 1;
    if (a) { const w = width(p.t, s), sw = p.sub ? width(p.sub) + 6 : 0; text(p.t, W / 2 - (w + sw) / 2, y - (s - 1) * 4, p.col, s); if (p.sub) text(p.sub, W / 2 + (w + sw) / 2, y + (s > 1 ? 3 : 0), C.gold, 1, 1); }
    y += i ? 11 : 20;
  }
  if (toast) { toast.a += dt; if (toast.a > 1.3) toast = null; else text(toast.t, 8, 38 - Math.min(1, toast.a * 6) * 2, toast.a < .1 ? C.white : C.green, 1); }
  if (banner) {
    banner.t += dt; const b = banner, life = b.match ? 3.7 : b.hint ? 2.4 : 3.2;
    if (b.t > life) banner = null;
    else {
      const k = smooth(0, .25, b.t) * (1 - smooth(life - .25, life, b.t)), y = H * (b.hint ? (tips && F.rolling ? .45 : .7) : .3), h = (b.hint ? 17 : 38) * k;
      rect(0, y - h / 2, W, h, C.panel, .72); rect(0, y - h / 2, W, 1, C.gold); rect(0, y + h / 2, W, 1, C.gold);
      if (k > .9) if (b.hint) text(b.a, W / 2, y - 3, C.white, 1, .5); else { text(b.a, W / 2, y - 15, C.gold, 2, .5); text(b.b, W / 2, y + 6, C.white, 1, .5); }
    }
  }
}
const keyRows = () => {
  const nose = `PITCH: NOSE ${save.flip ? 'DOWN / UP' : 'UP / DOWN'}`, round = 'ROLL: HOLD TO GO ALL THE WAY ROUND', cam = 'LOOK AROUND, WHEEL ZOOMS, C RESETS', m = save.roll === ROLL.MOUSE;
  const look = [m ? 'ARROWS' : 'MOUSE', cam];
  if (save.easy) return [
    [save.roll === ROLL.QE ? 'WASD / ARROWS' : 'W A S D', 'STEER. IT LEVELS OUT BY ITSELF'],
    m ? ['MOUSE', 'FLICK: ROLL  HOLD BUTTON: KNIFE EDGE'] : [save.roll === ROLL.QE ? 'Q / E' : 'ARROWS ^ _', 'TAP: BARREL ROLL  HOLD: KNIFE EDGE'],
    ['SPACE', 'LOOP (WITH NOSE DOWN: OUTSIDE LOOP)'],
    ['F', 'HOLD: FLY INVERTED'], ['SHIFT', 'BOOST'], look,
  ];
  return [
    ['W / S', nose + (m ? '' : '  (OR UP, DOWN)')],
    ['A / D', 'YAW: TURN LEFT / RIGHT' + (save.roll === ROLL.QE ? '  (OR ARROWS)' : '')],
    m ? ['MOUSE', 'ROLL: SWIPE LEFT / RIGHT'] : save.roll === ROLL.QE ? ['Q / E', round] : ['ARROWS ^ _', round],
    ['SHIFT / SPACE', 'BOOST / AIR BRAKE'],
    look,
  ];
};
function keyHelp(x, y, w) {
  const K = keyRows();
  panel(x, y, w, K.length * 11 + 9);
  K.forEach(([a, b], i) => { text(a, x + 8, y + 6 + i * 11, C.gold); text(b, x + 104, y + 7 + i * 11, C.cream, 1, 0, 0); });
}
const SOUND = ['ON', 'NO MUSIC', 'OFF'];
const soundItem = () => ({ t: 'SOUND', v: SOUND[save.sound], adj: 1, go: d => { save.sound = (save.sound + d + 3) % 3; snd.setMode(save.sound); store(); } });
const viewItem = () => ({ t: 'CAMERA', v: save.free ? 'STAYS PUT' : 'RETURNS', adj: 1, go: () => { save.free = !save.free; store(); } });
const modeItem = () => ({ t: 'MODE', v: save.easy ? 'EASY' : 'NORMAL', adj: 1, go: () => { save.easy = !save.easy; store(); load(run.n, L.seed); } });
const rollItem = () => ({ t: 'ROLL WITH', v: ['ARROWS', 'MOUSE', 'Q / E'][save.roll], adj: 1, go: d => { save.roll = (save.roll + d + 3) % 3; store(); } });
const flipItem = () => ({ t: 'W KEY', v: save.flip ? 'DIVES' : 'CLIMBS', adj: 1, go: () => { save.flip = !save.flip; store(); } });

const poseCount = () => L.rings.filter(g => g.pose !== null).length, RINGC = 0xc890ff;
const screens = {
  title() {
    const { W, H } = R, wide = wideView(), w = 158, x = wide ? 14 : W / 2 - w / 2, y = Math.round(Math.min(H * .41, H - 158));
    panel(x, y, w, 7 * 16 + 7);
    menu([
      { t: 'FLY', go: takeOff }, modeItem(),
      { t: 'LEVEL', v: String(run.n), adj: 1, go: d => load((run.n - 1 + d + save.max) % save.max + 1) },
      { t: 'HANGAR', v: '$' + num(save.cash), go: () => { back = 'title'; shop = save.plane; snap(); go('hangar'); } },
      rollItem(), flipItem(), soundItem(),
    ], x, y + 4, w);
    const by = y + 7 * 16 + 14;
    text('BEST ' + num(save[bestKey()]), x + 4, by, C.gold);
    text('ARROWS + ENTER, OR MOUSE', x + 4, by + 12, C.cream, 1, 0, 0);
    if (W > 560) text(plane().name, W - 12, H - 16, C.cream, 1, 1);
  },
  hangar() {
    const { W, H } = R, p = PLANES[shop], own = save.own.includes(shop), wide = wideView(), w = 176, x = wide ? 14 : W / 2 - w / 2;
    if (press.left || press.right) { shop = (shop + (press.right ? 1 : -1) + PLANES.length) % PLANES.length; snd.sfx('move'); snap(.55); }
    text('HANGAR', 14, 12, C.gold, 2); text('$' + num(save.cash), W - 12, 12, C.green, 2, 1);
    const y = Math.max(32, H - 217);
    panel(x, y, w, 112);
    text(p.name, x + 9, y + 9, C.white); text((shop + 1) + '/' + PLANES.length, x + w - 9, y + 9, C.dim, 1, 1);
    let l = '', ly = y + 21; // wrap the blurb
    for (const t of p.d.split(' ')) { if (width(l + ' ' + t, 1, 0) > w - 18) { text(l, x + 9, ly, C.cream, 1, 0, 0); ly += 9; l = t; } else l = l ? l + ' ' + t : t; }
    text(l, x + 9, ly, C.cream, 1, 0, 0);
    [['SPEED', (p.spd - .8) / .56], ['PITCH', (p.pr - 1.1) / 1.6], ['YAW', (p.yr - .7) / 1], ['ROLL', (p.rr - 1.4) / 5.2], ['BOOST', p.bst / 2]].forEach(([t, v], i) => { text(t, x + 9, y + 43 + i * 11, C.cream); bar(x + 76, y + 44 + i * 11, w - 86, 4, v, C.orange); });
    text('HULL', x + 9, y + 98, C.cream); for (let i = 0; i < p.hull; i++) text('[', x + 76 + i * 11, y + 98, C.red);
    const can = own || save.cash >= p.$;
    panel(x, y + 116, w, 3 * 16 + 7);
    menu([
      own ? { t: save.plane === shop ? 'FLYING THIS ONE' : 'SELECT', go: () => { save.plane = shop; store(); leaveShop(); } }
        : { t: can ? 'BUY' : 'NEED CASH', v: '$' + num(p.$), go: () => { if (!can) return snd.sfx('no'); save.cash -= p.$; save.own.push(shop); save.plane = shop; store(); snd.sfx('buy'); flash = [1, 1, 1, .8]; } },
      { t: 'NEXT PLANE', v: '^ _', go: () => { shop = (shop + 1) % PLANES.length; snap(.55); } },
      { t: 'BACK', go: leaveShop },
    ], x, y + 120, w);
    if (press.back) leaveShop();
  },
  fly(dt) {
    hud(); popups(dt);
    if (tips && F.rolling) { const w = Math.min(312, R.W - 16); keyHelp(R.W / 2 - w / 2, R.H - (save.easy ? 85 : 74), w); }
    if (press.pause || press.unlock) { go('pause'); release(); snd.engine(false); }
  },
  pause() {
    const { W, H } = R, w = 170, x = W / 2 - w / 2, y = Math.round(H / 2 - 88);
    hud(); rect(0, 0, W, H, C.ink, .45);
    text('PAUSED', W / 2, y - 20, C.gold, 2, .5);
    panel(x, y, w, 7 * 16 + 7);
    menu([{ t: 'RESUME', go: resume }, { t: 'RESTART LEVEL', go: retry }, rollItem(), flipItem(), viewItem(), soundItem(), { t: 'QUIT TO MENU', go: () => toTitle() }], x, y + 4, w);
    const k = Math.min(312, W - 16); keyHelp(W / 2 - k / 2, y + 126, k);
    if (press.pause) resume();
  },
  clear(dt) {
    const { W, H } = R, a = tally, w = 214, x = wideView() ? 14 : W / 2 - w / 2, y = Math.max(8, H / 2 - 112), st = F.st; a.t += dt;
    panel(x, y, w, 158);
    text('LEVEL ' + run.n + ' CLEAR!', x + w / 2, y + 9, C.gold, 2, .5);
    const row = (i, t, v, c = C.white) => { if (a.t > i * .14) { text(t, x + 12, y + 32 + i * 12, C.cream); text(v, x + w - 12, y + 32 + i * 12, c, 1, 1); } };
    row(0, 'RINGS', st.hit + '/' + L.rings.length); row(1, 'MATCHED', st.poses + '/' + poseCount(), RINGC); row(2, 'TRICKS', st.tricks);
    row(3, 'BEST CHAIN', num(st.best)); row(4, 'LEVEL SCORE', num(a.sc * smooth(.5, 1.3, a.t)), C.gold); row(5, 'PRIZE MONEY', '$' + num(a.cash), C.green);
    if (a.t > 1.2) {
      const nm = ['NO MEDAL', 'BRONZE', 'SILVER', 'GOLD'][a.k], c = [C.dim, C.bronze, C.silver, C.gold][a.k];
      for (let i = 0; i < 3; i++) text('`', x + 12 + i * 18, y + 111, i < a.k ? c : 0x505890, 2);
      text(nm, x + 72, y + 109, c); text(a.k < 3 ? 'NEXT MEDAL AT ' + num(a.m[a.k]) : 'TOP MARKS', x + 72, y + 120, C.cream, 1, 0, 0);
    }
    text('RUN TOTAL', x + 12, y + 140, C.white); text(num(run.total), x + w - 12, y + 140, C.white, 1, 1);
    if (a.rec && T * 4 & 1) text('NEW BEST!', x + w / 2 + 8, y + 140, C.orange, 1, .5);
    panel(x, y + 162, w, 3 * 16 + 7);
    menu([{ t: 'NEXT LEVEL', go: nextLevel }, { t: 'HANGAR', v: '$' + num(save.cash), go: () => { back = 'clear'; shop = save.plane; go('hangar'); blend = 1; } }, { t: 'QUIT TO MENU', go: () => toTitle(run.n + 1) }], x, y + 166, w);
  },
  over(dt) {
    const { W, H } = R, a = tally, w = 200, x = W / 2 - w / 2, y = H / 2 - 82; a.t += dt;
    panel(x, y, w, 84);
    text('GROUNDED!', W / 2, y + 10, C.red, 2, .5);
    text('LEVEL REACHED', x + 12, y + 34, C.cream); text(run.n, x + w - 12, y + 34, C.white, 1, 1);
    text('RUN TOTAL', x + 12, y + 46, C.cream); text(num(run.total * smooth(0, .8, a.t)), x + w - 12, y + 46, C.gold, 1, 1);
    text('CASH', x + 12, y + 58, C.cream); text('$' + num(a.cash), x + w - 12, y + 58, C.green, 1, 1);
    text(a.rec ? 'NEW BEST RUN!' : 'BEST ' + num(save[bestKey()]), W / 2, y + 71, a.rec && T * 4 & 1 ? C.white : C.orange, 1, .5);
    panel(x, y + 89, w, 3 * 16 + 7);
    menu([{ t: 'TRY AGAIN', go: retry }, { t: 'HANGAR', v: '$' + num(save.cash), go: () => { back = 'title'; shop = save.plane; load(run.n); snap(); go('hangar'); } }, { t: 'QUIT TO MENU', go: () => toTitle() }], x, y + 93, w);
  },
};
function resume() { go('fly'); capture(); }
function leaveShop() {
  if (back === 'clear') { go('clear'); blend = 1; return; }
  load(run.n); snap(); go('title');
}

// ---------------------------------------------------------------- frame
const E = { t: 0, bx: 0, by: 0, back: 0, flash, sun: SUN };
function smoke(dt) {
  if (F.grounded) return;
  const p = F.p, B = F.B, col = F.boosting ? 0xffc060 : F.hull <= 1 ? 0x50566c : F.zone ? 0x9cf0a0 : 0xf4f4f8;
  const life = F.busy || mode === 'clear' ? 2.4 : .6; // tricks leave their shape hanging in the air
  smoke.c = (smoke.c || 0) + dt * 110;
  while (smoke.c > 1) {
    smoke.c--; const j = Math.random() * F.v * dt, k = p.tail - j;
    spawn(F.x + B[6] * k, F.y + B[7] * k, F.s + B[8] * k, (Math.random() - .5) * 1.4, (Math.random() - .5) * 1.4, 0, life, .5, col, .92 + Math.random() * .08);
  }
  if (Math.abs(F.P) > 2 || Math.abs(F.pull || 0) > 1.3) for (const q of [-5, 5]) spawn(F.x + B[0] * q, F.y + B[1] * q, F.s + B[2] * q, 0, 0, 0, .35, .3, 0xffffff);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; T += dt;
  fit();
  if (press.mute) { save.sound = save.sound ? 0 : 2; snd.setMode(save.sound); store(); }
  const inp = pollInput({ flip: save.flip, roll: save.roll, flying: mode === 'fly', easy: save.easy, rate: plane().rr, dt });

  const flying = mode === 'fly' || mode === 'clear' || mode === 'over';
  if (flying) {
    const n = Math.ceil(dt / .009); // substeps keep fast planes from skipping thin obstacles
    for (let i = 0; i < n; i++) { F.step(dt / n, inp); inp.loop = false; }
    head += L.curve(F.s) * F.d[2] * F.v * dt * 2;
    spin += dt * (14 + F.v * .25);
    if (mode === 'fly') {
      snd.engine(F.phase !== 'dead', F.v * (1 + F.B[7] * .15) * (F.braking ? .7 : 1), F.boosting, !F.p.prop);
      if (F.phase === 'dead') { overAt += dt; if (overAt > 2.3) { overAt = 0; gameOver(); } } else overAt = 0;
    } else snd.engine(mode === 'clear', 30, false, !F.p.prop);
  } else if (mode === 'title' || mode === 'hangar') spin += dt * 9;

  // camera
  const near = R.W > 430 ? 0 : 4;
  if (mode === 'title') { const wide = wideView(); camOrbit(0, PARK_Y + (wide ? .4 : -1.2), PARK_S, 2.45 + Math.sin(T * .16) * .45, (wide ? 16 : 19) + near, 5.2, wide ? .3 : 0); }
  else if (mode === 'hangar') { const wide = wideView(); camOrbit(0, PARK_Y + (wide ? .2 : -3), PARK_S, T * .45, (wide ? 14 : 17) + near, 6, wide ? .3 : 0); }
  else if (mode === 'clear') camOrbit(F.x, F.y, F.s, 2.6 + tally.t * .25, 17 + near * 2, 3.4, wideView() ? near ? .38 : .32 : 0);
  else if (mode !== 'pause') camFly(dt);
  if (mode !== 'pause') blendCam(dt, mode === 'fly' ? 1.7 : 1);
  shake = Math.max(0, shake - dt * 1.8);
  const q = calm.matches ? 0 : shake * shake * 1.3;
  R.camera(cam.x + (Math.random() - .5) * q, Math.max(1.2, cam.y + (Math.random() - .5) * q), cam.s, cam.yaw, cam.pitch, cam.roll, cam.zoom);

  // world
  const orbit = mode === 'title' || mode === 'hangar' || mode === 'clear' || blend < 1;
  const facing = Math.cos(cam.yaw), rear = orbit ? 288 : facing > .55 ? 0 : facing > -.35 ? 330 : 650; // how much world to keep behind the camera
  props(rear);
  if (mode === 'title' || mode === 'hangar') {
    basis(0, 0, 0, B); drawPlane(mode === 'title' ? plane() : PLANES[shop], 0, PARK_Y, PARK_S, B, .95, 0, 1);
    R.put(M.arch, 0, 0, RUNWAY_END - 20, yawBasis(1, 0), 1.35, .3, .6, .95, .5, 1);
    if (mode === 'title') logo();
  } else {
    course(mode === 'pause' ? 0 : dt);
    if (!(F.inv > 0 && F.phase === 'fly' && T * 16 & 1)) {
      const g = F.floor(); R.shadowY = g;
      drawPlane(F.p, F.x, F.y, F.s, F.B, .95, mode !== 'pause', F.y - g < 14);
      R.shadowY = 0;
    }
    if (mode !== 'pause' && F.phase !== 'dead') smoke(dt);
    if (F.phase === 'dead' && F.y > 2) spawn(F.x, F.y, F.s, 0, 4, 0, 1.2, 1.6, Math.random() < .4 ? 0xf48028 : 0x3c3c4c);
  }
  Object.assign(E, env); E.t = T;
  const kc = Math.cos(cam.yaw), kn = Math.sin(cam.yaw); SUN[0] = KEY[0] * kc + KEY[2] * kn; SUN[2] = KEY[2] * kc - KEY[0] * kn; E.back = rear; E.head = head;
  const bk = orbit ? 0 : 1, ease = E.ease = clamp((E.ease || 0) + (bk ? dt : -9), 0, 1);
  E.bx = orbit ? 0 : L.curve(cam.s + 40) * ease; E.by = orbit ? 0 : L.hill(cam.s) * ease;
  flash[3] = Math.max(0, flash[3] - dt * 3.2); E.flash = calm.matches ? [0, 0, 0, 0] : flash;
  R.scene(E, L, stepFx(mode === 'pause' ? 0 : dt, R.pd, cam));

  canvas.style.cursor = mode === 'fly' ? 'none' : '';
  screens[mode](dt);
  R.flushUI();
  snd.tick();
  endFrame();
}

/** Whole-number pixel scale: about 270 lines tall, never narrower than 360. */
let px = 0, py = 0, pr = 0;
function fit() {
  const w = innerWidth, h = innerHeight, r = devicePixelRatio || 1;
  if (w !== px || h !== py || r !== pr) {
    px = w; py = h; pr = r;
    const k = Math.max(1, Math.min(Math.round(h * r / 270), Math.floor(w * r / 360)) || 1);
    const W = Math.ceil(w * r / k), H = Math.ceil(h * r / k);
    R.resize(W, H); canvas.style.width = W * k / r + 'px'; canvas.style.height = H * k / r + 'px'; fit.k = k / r;
  }
  mouse.x = mouse.cx / fit.k; mouse.y = mouse.cy / fit.k;
}

try {
  R = new Renderer(canvas); ui.bind(R);
  snd.setMode(save.sound);
  initInput(canvas, () => { snd.unlock(); snd.setMusic(true); }, () => mode === 'fly');
  document.addEventListener('visibilitychange', () => { snd.suspend(document.hidden); if (document.hidden && mode === 'fly') go('pause'); });
  addEventListener('blur', () => { if (mode === 'fly') { go('pause'); snd.engine(false); } });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); msg.hidden = false; msg.textContent = 'The graphics driver reset. Reload to keep flying.'; });
  fit(); load(save.max);
  msg.remove(); canvas.focus();
  if (location.hash === '#dev') window.dev = { get F() { return F; }, get L() { return L; }, R, save, load, go, takeOff, get mode() { return mode; }, eye, set shop(v) { shop = v; } };
  requestAnimationFrame(frame);
} catch (e) {
  console.error(e);
  msg.textContent = /webgl2/.test(e.message) ? 'Flight Frenzy needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.' : 'Something went wrong while starting the game. Try reloading.';
}
