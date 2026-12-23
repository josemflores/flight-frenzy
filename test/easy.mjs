// Easy mode: one button per trick, always back to level, no way to hit the ground.
import assert from 'node:assert/strict';
import { makeLevel } from '../src/level.js';
import { CHAIN_TIME } from '../src/sim.js';
import { EasyFlight } from '../src/easy.js';
import { PLANES } from '../src/planes.js';

function perform(pilot, { plane = PLANES[0], secs = 3, y = 15, setup = () => {}, takeoff = false } = {}) {
  const L = makeLevel(1, 1); L.rings = []; L.obs = []; L.zones = []; L.hints = []; L.length = 1e9;
  const names = [], log = [], f = new EasyFlight(L, plane, (e, a) => { log.push(e); if (e === 'trick') names.push(a.name); }, { takeoff });
  if (!takeoff) f.y = y; setup(f, L);
  let low = 99, wide = 0;
  for (let i = 0, t = 0; t < secs; t = ++i / 120) { f.step(1 / 120, { pitch: 0, yaw: 0, roll: 0, loop: false, ...pilot(t, i, f) }); if (!takeoff) low = Math.min(low, f.y); wide = Math.max(wide, Math.abs(f.x)); }
  return { names, log, f, low, wide };
}
const level = f => Math.abs(f.sinBank) < .02 && f.cosBank > .99 && Math.abs(f.B[7]) < .02;

for (const plane of PLANES) {
  const is = (pilot, want, why, o) => { const r = perform(pilot, { plane, ...o }); assert.deepEqual(r.names, want, `${plane.name}: ${why}`); assert(level(r.f), `${plane.name}: ${why}: back to level by itself`); return r; };
  is(() => ({}), [], 'hands off');
  for (const roll of [1, -1]) is(t => ({ roll: t < .1 ? roll : 0 }), ['BARREL ROLL'], 'a tap is one barrel roll');
  is(t => ({ roll: t < .1 || (t > .2 && t < .3) ? 1 : 0 }), ['DOUBLE ROLL'], 'two taps are a double');
  is(t => ({ roll: t < 1.4 ? 1 : 0 }), ['KNIFE EDGE'], 'holding stops on edge');
  is(t => ({ inv: t < 1.6 }), ['INVERTED'], 'F flies upside down');
  is((t, i) => ({ loop: i === 0 }), ['LOOP'], 'one press is a loop');
  is((t, i) => ({ loop: i === 0, pitch: t < .05 ? -1 : 0 }), ['OUTSIDE LOOP'], 'with the nose down, an outside loop', { y: 38 });
  is((t, i) => ({ loop: i === 0, roll: t > .2 && t < .3 ? 1 : 0 }), ['BARREL ROLL', 'CORKSCREW LOOP'], 'rolling in a loop');
  is(t => ({ yaw: t < 1 ? 1 : 0, pitch: t < 1 ? .5 : 0 }), [], 'steering levels out');
  for (const [yaw, pitch] of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) {
    const r = perform(() => ({ yaw, pitch }), { plane, secs: 6 });
    assert(r.low > 2.5 && r.wide <= 30 && r.f.hull === plane.hull && !r.log.includes('crash') && !r.log.includes('scrape'), 'holding any direction never hits the ground or leaves the course');
  }
}
{ // Take-off needs no hands, and the streak behaves as in normal mode.
  const r = perform(() => ({}), { takeoff: true, secs: 9 });
  assert(r.log.includes('airborne') && r.f.y > 14 && r.f.hull === PLANES[0].hull && level(r.f), 'takes off by itself');
  const start = (f, L) => { f.add('ring', '', 100); f.ct = .3; L.rings.push({ s: 95, x: 25, y: 5, r: 5, k: 0, st: 0 }); };
  const a = perform((t, i) => ({ loop: i === 0 }), { setup: start, secs: 3 });
  assert(a.f.mult === 2 && !a.log.includes('bank'), 'a loop past a missed ring keeps the streak');
  assert(perform(() => ({}), { setup: start, secs: CHAIN_TIME }).log.includes('bank'), 'no trick lets it end');
}
{ // A crash still costs a heart, and flying goes on smoothly.
  const r = perform(() => ({}), { setup: (f, L) => { L.obs.push({ k: 'pylon', s: 150, x: 0, y: 0, near: 99, hit: 0 }); }, secs: 6 });
  assert(r.f.hull === PLANES[0].hull - 1 && r.f.phase === 'fly' && level(r.f), 'head-on into a pylon costs one heart');
}
console.log('easy ok');
