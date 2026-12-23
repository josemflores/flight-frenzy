// Headless playtest: a keyboard pilot with human-ish reactions flies many random courses to prove
// they are finishable, that rings are reachable, and that difficulty actually rises. Run: npm test
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { makeLevel, rng, tuning } from '../src/level.js';
import { Flight, medals } from '../src/sim.js';
import { PLANES } from '../src/planes.js';
import { EasyFlight } from '../src/easy.js';
import { keyboardPilot, easyPilot } from './pilot.mjs';

function fly(n, seed, plane, easy) {
  const L = makeLevel(n, seed, plane.spd), hits = {}, r = rng(seed), pilot = (easy ? easyPilot : keyboardPilot)({ sloppy: 3, rnd: r });
  let crashes = 0, resets = 0, scrapes = 0;
  const f = new (easy ? EasyFlight : Flight)(L, { ...plane, hull: 99 }, (e, a) => { if (e === 'crash') { crashes++; hits[a.k] = (hits[a.k] || 0) + 1; } if (e === 'reset') resets++; if (e === 'scrape') scrapes++; }, {});
  while (f.phase !== 'done' && f.t < 300) {
    f.step(1 / 100, pilot(f));
    if (![f.x, f.y, f.s, f.v, f.w, f.score, ...f.B, ...f.d].every(Number.isFinite)) throw Error(`NaN on level ${n} seed ${seed}`);
  }
  if (f.phase !== 'done') throw Error(`level ${n} seed ${seed} never finished`);
  return { t: f.t, rings: L.rings.length, hit: f.st.hit, crashes, resets, scrapes, hits, score: f.score, gold: medals(L)[2], obs: L.obs.length };
}

const LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50], SEEDS = 40;
function level(n) {
  const a = { t: 0, rings: 0, hit: 0, crashes: 0, resets: 0, scrapes: 0, r: 0, obs: 0, eh: 0, ec: 0 }, hits = {}, plane = PLANES[Math.min(4, Math.floor(n / 6))];
  for (let i = 0; i < SEEDS; i++) {
    const r = fly(n, 1000 + i * 97, plane);
    for (const k in r.hits) hits[k] = (hits[k] || 0) + r.hits[k];
    a.t += r.t; a.rings += r.rings; a.hit += r.hit / r.rings; a.crashes += r.crashes; a.resets += r.resets; a.scrapes += r.scrapes; a.r += r.score / r.gold; a.obs += r.obs;
  }
  for (let i = 0; i < SEEDS; i++) { const r = fly(n, 1000 + i * 97, plane, true); a.eh += r.hit / r.rings; a.ec += r.crashes; }
  for (const k in a) a[k] /= SEEDS;
  return { n, speed: tuning(n).speed * plane.spd, hits, ...a };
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
  console.log('lvl  speed  secs  rings  hit%  obst  scrapes  crashes  score/gold  easy hit%  easy crashes  hit what');
  for (const n of LEVELS) {
    const a = rows.get(n), c = (v, w, d = 0) => v.toFixed(d).padStart(w);
    console.log(`${c(n, 3)}  ${c(a.speed, 5)}  ${c(a.t, 4)}  ${c(a.rings, 5)}  ${c(a.hit * 100, 4)}  ${c(a.obs, 4)}  ${c(a.scrapes, 7, 2)}  ${c(a.crashes, 7, 2)}  ${a.r.toFixed(2).padStart(10)}  ${c(a.eh * 100, 9)}  ${c(a.ec, 12, 2)}  ${JSON.stringify(a.hits).replace(/["{}]/g, '')}`);
    if (a.hit < (n <= 10 ? .93 : .7)) bad('rings are not reachable enough');
    if (a.crashes > (n <= 3 ? .3 : n <= 10 ? 2 : 9)) bad('too brutal');
    if (a.eh < .9 || a.ec > (n <= 10 ? .5 : 3)) bad('easy mode is not easy');
    if (n === 1 && a.r < .8) bad('gold is out of reach on level 1');
  }
  if (rows.get(30).crashes < rows.get(5).crashes + 1) bad('late levels are not harder');
  const course = s => JSON.stringify(makeLevel(7, s).rings);
  if (course(42) !== course(42)) bad('same seed must give the same course');
  if (course(42) === course(43)) bad('different seeds must differ');
  console.log(fail ? `${fail} problem(s)` : 'ok');
  process.exitCode = fail ? 1 : 0;
}
