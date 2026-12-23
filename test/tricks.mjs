// Tricks must come from flying, not from buttons. Each script only presses pitch, yaw and roll;
// the game has to recognise what happened (and stay quiet when nothing did).
import assert from 'node:assert/strict';
import { makeLevel } from '../src/level.js';
import { Flight, CHAIN_TIME } from '../src/sim.js';
import { PLANES } from '../src/planes.js';
import { basis } from '../src/attitude.js';

const bank = f => Math.atan2(f.sinBank, f.cosBank), pitch = f => Math.asin(f.B[7]);
const tap = (v, k) => Math.max(-1, Math.min(1, v * k));
/** Stick input that settles wings level, nose on the horizon. */
const levelOff = f => ({ roll: tap(-bank(f) - f.P * .15, 2), pitch: tap(-pitch(f) - f.Q * .15, 3) * Math.sign(f.cosBank || 1) });

function perform(pilot, { plane = PLANES[0], secs = 9, setup = () => {}, y = 45 } = {}) {
  const L = makeLevel(1, 1); L.rings = []; L.obs = []; L.zones = []; L.hints = []; L.length = 1e9; L.riverW = () => 0;
  const names = [], log = [], f = new Flight(L, plane, (e, a) => { log.push(e); if (e === 'trick') names.push(a.name); });
  f.y = y; setup(f, L);
  const mem = {};
  for (let t = 0; t < secs; t += 1 / 120) f.step(1 / 120, { pitch: 0, yaw: 0, roll: 0, ...pilot(f, t, mem) });
  return { names, f, log };
}
/** Hold a stick position until the turn is complete, then level off. */
const until = (stick, done) => (f, t, m) => { m.a = m.a || done(f, t, m); return m.a ? levelOff(f) : stick; };
const got = n => f => f.st.tricks >= n;

for (const plane of PLANES) {
  const o = { plane }, is = (pilot, want, why, opt) => assert.deepEqual(perform(pilot, { ...o, ...opt }).names, want, `${plane.name}: ${why}`);
  is(until({ roll: 1 }, got(1)), ['AILERON ROLL'], 'holding E all the way round');
  is(until({ roll: -1 }, got(1)), ['AILERON ROLL'], 'and Q to the left');
  is(until({ roll: 1 }, got(2)), ['AILERON ROLL', 'DOUBLE ROLL'], 'two rolls without stopping', { y: 90 });
  is(until({ roll: 1, pitch: 1 }, got(1)), ['BARREL ROLL'], 'rolling while pulling flies a corkscrew');
  is(until({ pitch: 1 }, got(1)), ['LOOP'], 'pulling all the way round');
  is(until({ pitch: -1 }, got(1)), ['OUTSIDE LOOP'], 'pushing all the way round', { y: 130 });
  is((f, t, m) => { if (f.gate === 2 && f.B[4] < -.93) m.top = 1; return !m.top ? { pitch: 1 } : f.cosBank < .8 && !f.st.tricks ? { roll: 1 } : levelOff(f); }, ['IMMELMANN'], 'half loop, half roll', { secs: 6 });

  // Things that are not tricks.
  is((f, t) => (t < .1 ? { roll: 1 } : {}), [], 'a tap on roll only tips the wing');
  is((f, t) => (t < .1 || (t > .2 && t < .3) ? { roll: 1 } : {}), [], 'double-tapping Q or E does nothing special');
  is((f, t, m) => { m.d = m.d || Math.abs(bank(f)) > 2.2; return m.d ? levelOff(f) : { roll: 1 }; }, [], 'rolling most of the way and back does not count');
  is((f, t, m) => { m.d = m.d || pitch(f) > 1; return m.d ? levelOff(f) : { pitch: 1 }; }, [], 'pulling up and chickening out does not count');
  is((f, t) => ({ roll: tap(1.2 - bank(f) - f.P * .15, 3), pitch: .9 }), [], 'a hard banked turn is not a loop', { secs: 4 });
  is(() => ({ yaw: 1 }), [], 'turning on yaw alone is not a trick', { secs: 4 });
}

{ // The chain clock: frozen during a loop, however long it takes, and it runs out only without tricks.
  const start = f => { f.add('ring', '', 100); f.ct = .4; };
  const a = perform(until({ pitch: 1 }, got(1)), { setup: start, secs: 4 });
  assert(a.f.t > 1 && a.log.filter(e => e === 'bank').length === 0 && a.f.mult === 2, 'a loop started with .4 s left keeps the chain and adds to it');
  const L = f => { start(f); f.L.rings.push({ s: 95, x: 60, y: 45, r: 5, k: 0, st: 0 }); };
  const b = perform(until({ pitch: 1 }, got(1)), { setup: L, secs: 6 });
  assert(b.log.includes('miss') && !b.log.includes('bank'), 'missing a ring does not end the chain');
  const c = perform(() => ({}), { setup: start, secs: 1 });
  assert(c.log.includes('bank') && c.f.score === 100, 'no trick: the chain banks when time runs out');
  const d = perform(until({ roll: 1 }, got(1)), { secs: 2.2 + CHAIN_TIME + 1 });
  assert(d.f.score > 0 && d.f.base === 0, 'and again after a trick, CHAIN_TIME later');
}
{ // One pair of keys per axis: holding it turns the plane about that axis and no other.
  for (const plane of PLANES) {
    const held = (k, t) => { const f = perform(() => ({ [k]: 1 }), { plane, secs: t }).f, B = f.B; return { f, turn: Math.atan2(B[6], B[8]), up: Math.asin(B[7]), bank: bank(f) }; };
    const small = (v, why) => assert(Math.abs(v) < .06, `${plane.name}: ${why} (${v.toFixed(2)})`);
    const w = held('pitch', .6); assert(w.up > .4, 'pitch lifts the nose'); small(w.turn, 'pitch must not turn'); small(w.bank, 'pitch must not roll');
    const d = held('yaw', .8); assert(d.turn > .4 && d.f.x > 3, 'yaw turns the plane right'); small(d.up, 'yaw must not lift the nose'); small(d.bank, 'yaw must not roll');
    const e = held('roll', .5); assert(e.bank > .5, 'roll drops the right wing'); small(e.up, 'roll must not drop the nose'); small(e.turn, 'roll must not turn');
    const far = perform((f, t, m) => { m.e = m.e || bank(f) > 1.4; return m.e ? {} : { roll: 1 }; }, { plane, secs: 3 }).f;
    assert(bank(far) > 1.2 && pitch(far) > -.2, `${plane.name}: let go on edge and it stays on edge, without falling out of the sky`);
  }
}
{ // Friction at the end of a full roll: let go a bit early or late and the wings still end up level.
  for (const plane of PLANES) for (const deg of [300, 345, 375, 400, 420]) for (const roll of [1, -1]) {
    const r = perform((f, t, m) => { m.a = (m.a || 0) + Math.abs(f.P) / 120; m.off = m.off || m.a * 57.3 > deg; return m.off ? {} : { roll }; }, { plane, y: 80, secs: deg / 57.3 / plane.rr + 2 });
    assert(Math.abs(bank(r.f)) < .06 && Math.abs(pitch(r.f)) < .08 && Math.abs(r.f.d[0]) < .05, `${plane.name}: let go after ${deg} degrees and it flies on straight and level`);
    assert(r.names[0] === 'AILERON ROLL', 'and it still counts');
  }
}
{ // Crashing takes a real mistake.
  const hull = PLANES[0].hull;
  const gate = (f, L) => { for (const q of [-5.6, 5.6]) L.obs.push({ k: 'pylon', s: 190, x: q, y: 0, near: 99, hit: 0, gate: 1 }); f.y = 18; f.add('ring', '', 100); };
  const a = perform(levelOff, { setup: gate, secs: 3.5 });
  assert(a.f.hull === hull && a.log.includes('scrape') && a.f.mult === 1 && !a.names.length, 'level wings clip a narrow gate: speed lost, nothing else');
  const b = perform((f, t) => (t < 1.7 ? levelOff(f) : { roll: tap(1.57 - bank(f) - f.P * .15, 3), yaw: tap(pitch(f), 4) }), { setup: gate, secs: 3.2 });
  assert(b.f.hull === hull && !b.log.includes('scrape') && b.names.includes('THREADED IT'), 'knife edge fits through cleanly');
  const c = perform(levelOff, { setup: (f, L) => { L.obs.push({ k: 'pylon', s: 190, x: 0, y: 0, near: 99, hit: 0 }); f.y = 18; f.add('ring', '', 100); }, secs: 3.5 }).f;
  assert(c.hull === hull - 1 && c.score === 0 && c.base === 0, 'flying straight into a pylon costs a heart and the chain');
  for (const turn of [0, 1.2, 3.1]) {
    const s = perform((f, t) => (t < .9 ? { pitch: tap((Math.abs(turn) > 2 ? .4 : -.4) - pitch(f) * Math.sign(turn > 2 ? -1 : 1), 3) } : {}), { y: 9, secs: 5, setup: f => { basis(0, -.35, turn, f.B); f.d = [0, -.34, .94]; } });
    assert(s.f.hull === hull && s.log.some(e => e === 'scrape' || e === 'touch') && s.f.y > 1, `a shallow dive into the grass bounces (rolled ${turn})`);
  }
  assert.equal(perform((f, t) => (pitch(f) > -1.2 && !f.st.x ? { pitch: -1 } : {}), { secs: 2.2 }).f.hull, hull - 1, 'a steep dive into the ground does cost a heart');
}
{ // Ground: you have to fly it off the runway, and landings count.
  const parked = f => { f.grounded = true; f.rolling = true; f.y = 1.75; f.s = 20; f.v = 0; };
  assert(perform(() => ({}), { setup: parked, secs: 5 }).f.y < 2, 'it stays on the ground until you pull');
  assert(perform((f, t) => (t < 4 || pitch(f) > .3 ? {} : { pitch: .8 }), { setup: parked, secs: 6 }).f.y > 8, 'pulling at speed takes off');
  const tg = perform((f, t, m) => { if (f.grounded) m.g = 1; return m.g ? { pitch: pitch(f) > .2 ? 0 : 1 } : { pitch: tap(-.1 - pitch(f) - f.Q * .15, 3) }; }, { y: 8, secs: 4 });
  assert(tg.names.includes('TOUCH AND GO'), 'a gentle landing and take-off is a trick');
}
{ // Turning back gets you returned to the course instead of lost.
  const r = perform((f, t) => (t < 3 ? { yaw: 1 } : levelOff(f)), { secs: 14 });
  assert(r.log.includes('reset') && r.f.d[2] > .9, 'wrong way for too long resets to the course');
}
console.log('tricks ok');
