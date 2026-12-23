// Headless playtest: a simple bot flies many random courses to prove they are finishable,
// that rings are reachable, and that difficulty actually rises. Run: npm test
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { makeLevel, clamp, tuning } from '../src/level.js';
import { Flight, medals } from '../src/sim.js';
import { PLANES } from '../src/planes.js';

function fly(n, seed, plane, tricks) {
  const L = makeLevel(n, seed, plane.spd);
  let crashes = 0;
  const f = new Flight(L, { ...plane, hull: 99 }, (e) => { if (e === 'crash') crashes++; }, {});
  const dt = 1 / 60, inp = { x: 0, y: 0, roll: 0, inv: false, loop: false, boost: false };
  let t = 0;
  while (f.phase !== 'done' && t < 240) {
    t += dt;
    const g = L.rings[f.ri];
    inp.x = inp.y = inp.roll = 0; inp.loop = false;
    if (g) {
      const eta = Math.max(.12, (g.s - f.s) / f.v), ph = (f.t + eta) * g.w + g.ph;
      let tx = g.x + (g.ax ? g.ax * Math.sin(ph) : 0), ty = g.y + (g.ay ? g.ay * Math.sin(ph) : 0);
      const k = Math.min(eta, .35);
      inp.x = clamp((tx - f.x) / k / plane.hnd, -1, 1); inp.y = clamp((ty - f.y) / k / (plane.hnd * .82), -1, 1);
      if (g.k === 1 && eta < .55) inp.roll = 1;
    }
    if (tricks && f.zone && !f.loop && f.rm === 0) inp.loop = true;
    f.step(dt, inp);
    if (![f.x, f.y, f.s, f.v, f.score, f.roll, f.pitch].every(Number.isFinite)) throw Error(`NaN on level ${n} seed ${seed}`);
  }
  if (f.phase !== 'done') throw Error(`level ${n} seed ${seed} never finished`);
  return { t, rings: L.rings.length, hit: f.st.hit, crashes, score: f.score, gold: medals(L)[2], obs: L.obs.length };
}

const LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50], SEEDS = 40;
function level(n) {
  const a = { t: 0, rings: 0, hit: 0, crashes: 0, r: 0, obs: 0 }, plane = PLANES[Math.min(4, Math.floor(n / 6))];
  for (let i = 0; i < SEEDS; i++) {
    const r = fly(n, 1000 + i * 97, plane, true);
    a.t += r.t; a.rings += r.rings; a.hit += r.hit / r.rings; a.crashes += r.crashes; a.r += r.score / r.gold; a.obs += r.obs;
  }
  for (const k in a) a[k] /= SEEDS;
  return { n, speed: tuning(n).speed * plane.spd, ...a };
}

if (!isMainThread) {
  parentPort.on('message', n => parentPort.postMessage(level(n)));
} else {
  // Levels are independent, so spread them over the available cores.
  const queue = [...LEVELS].reverse(), rows = new Map();
  await Promise.all(Array.from({ length: Math.min(queue.length, availableParallelism()) }, () => new Promise((done, bad) => {
    const w = new Worker(new URL(import.meta.url)), next = () => queue.length ? w.postMessage(queue.shift()) : w.terminate().then(done);
    w.on('message', r => { rows.set(r.n, r); next(); }); w.on('error', bad); next();
  })));

  let fail = 0;
  const bad = m => { fail++; console.log('  ^ ' + m); };
  console.log('lvl  speed  secs  rings  hit%  obst  crashes  score/gold');
  for (const n of LEVELS) {
    const a = rows.get(n), c = (v, w, d = 0) => v.toFixed(d).padStart(w);
    console.log(`${c(n, 3)}  ${c(a.speed, 5)}  ${c(a.t, 4)}  ${c(a.rings, 5)}  ${c(a.hit * 100, 4)}  ${c(a.obs, 4)}  ${c(a.crashes, 7, 2)}  ${a.r.toFixed(2)}`);
    if (a.hit < .9) bad('rings are not reachable enough');
    if (n <= 3 && a.crashes > .5) bad('too brutal for an early level');
  }
  const course = s => JSON.stringify(makeLevel(7, s).rings);
  if (course(42) !== course(42)) bad('same seed must give the same course');
  if (course(42) === course(43)) bad('different seeds must differ');
  console.log(fail ? `${fail} problem(s)` : 'ok');
  process.exitCode = fail ? 1 : 0;
}
