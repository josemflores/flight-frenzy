// Headless playtest: a keyboard pilot with human-ish reactions flies many random courses to prove
// they are finishable, that rings are reachable, and that difficulty actually rises. Run: npm test
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { makeLevel, rng, tuning } from '../src/level.js';
import { Flight, medals } from '../src/sim.js';
import { PLANES } from '../src/planes.js';
import { EasyFlight } from '../src/easy.js';
import { keyboardPilot, easyPilot } from './pilot.mjs';

// `spam`: steers through the rings but ignores the silhouettes and mashes the trick keys instead.
function fly(n, seed, plane, easy, spam) {
  const L = makeLevel(n, seed, plane.spd), hits = {}, r = rng(seed), pilot = (easy ? easyPilot : keyboardPilot)({ sloppy: 3, poses: !spam, rnd: r });
  let i = 0, crashes = 0, resets = 0, scrapes = 0;
  const f = new (easy ? EasyFlight : Flight)(L, { ...plane, hull: 99 }, (e, a) => { if (e === 'crash') { crashes++; hits[a.k] = (hits[a.k] || 0) + 1; } if (e === 'reset') resets++; if (e === 'scrape') scrapes++; }, {});
  while (f.phase !== 'done' && f.t < 300) {
    let keys = pilot(f);
    if (spam) { keys = { ...keys, roll: easy ? +(i % 24 < 6) : 1, loop: spam > 1 && i % 200 === 0 }; i++; }
    f.step(1 / 100, keys);
    if (![f.x, f.y, f.s, f.v, f.w, f.score, ...f.B, ...f.d].every(Number.isFinite)) throw Error(`NaN on level ${n} seed ${seed}`);
  }
  if (f.phase !== 'done') throw Error(`level ${n} seed ${seed} never finished`);
  return { t: f.t, rings: L.rings.length, hit: f.st.hit, poses: f.st.poses / L.rings.filter(g => g.pose !== null).length, crashes, resets, scrapes, hits, score: f.score, gold: medals(L)[2], obs: L.obs.length };
}

const LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50], SEEDS = 40;
function level(n) {
  const a = { t: 0, rings: 0, hit: 0, crashes: 0, resets: 0, scrapes: 0, r: 0, obs: 0, eh: 0, ec: 0, p: 0, ep: 0, er: 0, spam: 0, espam: 0 }, hits = {}, plane = PLANES[Math.min(4, Math.floor(n / 6))];
  for (let i = 0; i < SEEDS; i++) {
    const r = fly(n, 1000 + i * 97, plane);
    for (const k in r.hits) hits[k] = (hits[k] || 0) + r.hits[k];
    a.t += r.t; a.rings += r.rings; a.hit += r.hit / r.rings; a.crashes += r.crashes; a.resets += r.resets; a.scrapes += r.scrapes; a.r += r.score / r.gold; a.obs += r.obs; a.p += r.poses;
  }
  for (let i = 0; i < SEEDS; i++) { const r = fly(n, 1000 + i * 97, plane, true); a.eh += r.hit / r.rings; a.ec += r.crashes; a.ep += r.poses; a.er += r.score / r.gold; }
  for (let i = 0; i < SEEDS; i++) { const q = 1000 + i * 97, r = fly(n, q, plane, false, 1), e = fly(n, q, plane, true, 1 + i % 2); a.spam += r.score / r.gold; a.espam += e.score / e.gold; }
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
  console.log('                                  ------------ normal ------------   -------- easy ---------   (score: 1 = gold; spam: mashing tricks)');
  console.log('lvl  speed  secs  rings  obst   hit%  match%  crashes  score  spam   hit%  match%  crashes  score  spam   hit what');
  for (const n of LEVELS) {
    const a = rows.get(n), c = (v, w, d = 0) => v.toFixed(d).padStart(w);
    console.log(c(n, 3) + c(a.speed, 7) + c(a.t, 6) + c(a.rings, 7) + c(a.obs, 6) + c(a.hit * 100, 7) + c(a.p * 100, 8) + c(a.crashes, 9, 2) + c(a.r, 7, 2) + c(a.spam, 6, 2)
      + c(a.eh * 100, 7) + c(a.ep * 100, 8) + c(a.ec, 9, 2) + c(a.er, 7, 2) + c(a.espam, 6, 2) + '   ' + Object.entries(a.hits).map(([k, v]) => k + ':' + v).join(','));
    if (a.hit < (n <= 10 ? .93 : .7)) bad('rings are not reachable enough');
    if (a.crashes > (n <= 3 ? .3 : n <= 10 ? 2 : 9)) bad('too brutal');
    if (a.eh < .9 || a.ec > (n <= 10 ? .5 : 3)) bad('easy mode is not easy');
    if (Math.min(a.r, a.er) < .9) bad('gold is out of reach');
    if (Math.max(a.spam, a.espam) > .6) bad('mashing tricks pays too well');
    if (a.p < .85 || a.ep < .8) bad('silhouettes cannot be matched in time');
  }
  if (rows.get(30).crashes < rows.get(5).crashes + 1) bad('late levels are not harder');
  const course = s => JSON.stringify(makeLevel(7, s).rings);
  if (course(42) !== course(42)) bad('same seed must give the same course');
  if (course(42) === course(43)) bad('different seeds must differ');
  console.log(fail ? `${fail} problem(s)` : 'ok');
  process.exitCode = fail ? 1 : 0;
}
