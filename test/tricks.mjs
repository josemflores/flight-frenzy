// Tricks must come from flying, not from buttons. Each script only moves stick and rudder;
// the game has to recognise what happened (and stay quiet when nothing did).
import assert from 'node:assert/strict';
import { makeLevel } from '../src/level.js';
import { Flight, CHAIN_TIME } from '../src/sim.js';
import { PLANES } from '../src/planes.js';

const bank = f => Math.atan2(f.sinBank, f.cosBank), pitch = f => Math.asin(f.B[7]);
const tap = (v, k) => Math.max(-1, Math.min(1, v * k));
/** Stick input that settles wings level, nose on the horizon. */
const levelOff = f => ({ x: tap(-bank(f) - f.P * .15, 2), y: tap(-pitch(f) - f.Q * .15, 3) * Math.sign(f.cosBank || 1) });

function perform(pilot, { plane = PLANES[0], secs = 9, setup = () => {}, y = 45 } = {}) {
  const L = makeLevel(1, 1); L.rings = []; L.obs = []; L.zones = []; L.hints = []; L.length = 1e9; L.riverW = () => 0;
  const names = [], log = [], f = new Flight(L, plane, (e, a) => { log.push(e); if (e === 'trick') names.push(a.name); });
  f.y = y; setup(f, L);
  const mem = {};
  for (let t = 0; t < secs; t += 1 / 120) f.step(1 / 120, { x: 0, y: 0, yaw: 0, ...pilot(f, t, mem) });
  return { names, f, log };
}
/** Hold a stick position until the turn is complete, then level off. */
const until = (stick, done) => (f, t, m) => { m.a = m.a || done(f, t, m); return m.a ? levelOff(f) : stick; };
const got = n => f => f.st.tricks >= n;

for (const plane of PLANES) {
  const o = { plane }, is = (pilot, want, why, opt) => assert.deepEqual(perform(pilot, { ...o, ...opt }).names, want, `${plane.name}: ${why}`);
  is(until({ x: 1 }, got(1)), ['AILERON ROLL'], 'holding aileron all the way round');
  is(until({ x: -1 }, got(1)), ['AILERON ROLL'], 'and to the left');
  is(until({ x: 1 }, got(2)), ['AILERON ROLL', 'DOUBLE ROLL'], 'two rolls without stopping', { y: 90 });
  is(until({ x: 1, y: 1 }, got(1)), ['BARREL ROLL'], 'rolling while pulling flies a corkscrew');
  is(until({ y: 1 }, got(1)), ['LOOP'], 'pulling all the way round');
  is(until({ y: -1 }, got(1)), ['OUTSIDE LOOP'], 'pushing all the way round', { y: 130 });
  is((f, t, m) => { if (f.gate === 2 && f.B[4] < -.93) m.top = 1; return !m.top ? { y: 1 } : f.cosBank < .8 && !f.st.tricks ? { x: 1 } : levelOff(f); }, ['IMMELMANN'], 'half loop, half roll', { secs: 6 });

  // Things that are not tricks.
  is((f, t) => (t < .1 ? { x: 1 } : {}), [], 'a tap on roll only tips the wing');
  is((f, t) => (t < .1 || (t > .2 && t < .3) ? { yaw: 1 } : {}), [], 'double-tapping Q or E does nothing special');
  is((f, t, m) => { m.d = m.d || Math.abs(bank(f)) > 2.2; return m.d ? levelOff(f) : { x: 1 }; }, [], 'rolling most of the way and back does not count');
  is((f, t, m) => { m.d = m.d || pitch(f) > 1; return m.d ? levelOff(f) : { y: 1 }; }, [], 'pulling up and chickening out does not count');
  is((f, t) => ({ x: tap(1.2 - bank(f) - f.P * .15, 3), y: .9 }), [], 'a hard level turn is not a loop', { secs: 4 });
}

{ // The chain clock: frozen during a loop, however long it takes, and it runs out only without tricks.
  const start = f => { f.add('ring', '', 100); f.ct = .4; };
  const a = perform(until({ y: 1 }, got(1)), { setup: start, secs: 4 });
  assert(a.f.t > 1 && a.log.filter(e => e === 'bank').length === 0 && a.f.mult === 2, 'a loop started with .4 s left keeps the chain and adds to it');
  const L = f => { start(f); f.L.rings.push({ s: 95, x: 60, y: 45, r: 5, k: 0, st: 0 }); };
  const b = perform(until({ y: 1 }, got(1)), { setup: L, secs: 5 });
  assert(b.log.includes('miss') && !b.log.includes('bank'), 'missing a ring does not end the chain');
  const c = perform(() => ({}), { setup: start, secs: 1 });
  assert(c.log.includes('bank') && c.f.score === 100, 'no trick: the chain banks when time runs out');
  const d = perform(until({ x: 1 }, got(1)), { secs: 2.2 + CHAIN_TIME + 1 });
  assert(d.f.score > 0 && d.f.base === 0, 'and again after a trick, CHAIN_TIME later');
}
{ // Gates: wings level hits, on its side fits. A crash burns the chain.
  const gate = (f, L) => { for (const q of [-5.6, 5.6]) L.obs.push({ k: 'pylon', s: 190, x: q, y: 0, near: 99, hit: 0, gate: 1 }); f.y = 18; f.add('ring', '', 100); };
  const a = perform(levelOff, { setup: gate, secs: 3.5 }).f;
  assert(a.hull === PLANES[0].hull - 1 && a.score === 0 && a.base === 0, 'level wings clip a narrow gate and lose the chain');
  const b = perform((f, t) => (t < 1.7 ? levelOff(f) : { x: tap(1.57 - bank(f) - f.P * .15, 3), yaw: tap(pitch(f), 4) }), { setup: gate, secs: 3.2 }).f;
  assert.equal(b.hull, PLANES[0].hull, 'knife edge fits through');
}
{ // Ground: you have to fly it off the runway, and a dive into the grass hurts.
  const parked = f => { f.grounded = true; f.rolling = true; f.y = 1.75; f.s = 20; f.v = 0; };
  assert(perform(() => ({}), { setup: parked, secs: 5 }).f.y < 2, 'it stays on the ground until you pull');
  assert(perform((f, t) => (t < 4 || pitch(f) > .3 ? {} : { y: .8 }), { setup: parked, secs: 6 }).f.y > 8, 'pulling at speed takes off');
  assert.equal(perform((f, t) => (t < 1.2 ? { y: -1 } : {}), { secs: 3 }).f.hull, PLANES[0].hull - 1, 'diving into the ground costs hull');
  const tg = perform((f, t, m) => { if (f.grounded) m.g = 1; return m.g ? { y: pitch(f) > .2 ? 0 : 1 } : { y: tap(-.1 - pitch(f) - f.Q * .15, 3) }; }, { y: 8, secs: 4 });
  assert(tg.names.includes('TOUCH AND GO'), 'a gentle landing and take-off is a trick');
}
{ // Turning back gets you returned to the course instead of lost.
  const r = perform((f, t) => (t < 2.1 ? { x: tap(1.3 - bank(f) - f.P * .15, 3), y: 1 } : levelOff(f)), { secs: 14 });
  assert(r.log.includes('reset') && r.f.d[2] > .9, 'wrong way for too long resets to the course');
}
console.log('tricks ok');
