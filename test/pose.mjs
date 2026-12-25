// Rings that show a plane: they pay when the wings are held at the angle shown, and only then.
// Everything else a player can mash must go stale.
import assert from 'node:assert/strict';
import { makeLevel } from '../src/level.js';
import { Flight, medals } from '../src/sim.js';
import { EasyFlight } from '../src/easy.js';
import { PLANES } from '../src/planes.js';

const HALF = Math.PI / 2, bank = f => Math.atan2(f.sinBank, f.cosBank), tap = v => Math.max(-1, Math.min(1, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Fly one ring that shows `pose`. */
function through(pose, pilot, { plane = PLANES[0], easy = false } = {}) {
  const L = makeLevel(1, 1); Object.assign(L, { obs: [], zones: [], hints: [], length: 1e9 });
  L.rings = [{ s: 230, x: 0, y: 25, r: 40, pose, k: 4, ax: 0, ay: 0, w: 0, ph: 0, st: 0, t: 0 }];
  let hit = null; const f = new (easy ? EasyFlight : Flight)(L, plane, (e, a) => { if (e === 'ring') hit = a; }); f.y = 25;
  for (let i = 0; !hit && i < 900; i++) f.step(1 / 120, { pitch: 0, yaw: 0, roll: 0, ...pilot(f, i / 120) });
  assert(hit, 'reached the ring');
  return { hit, f };
}
const hold = a => f => ({ roll: tap((wrap(a - bank(f)) - f.P * .15) * 3) });

for (const plane of PLANES) {
  for (const pose of [HALF, -HALF, Math.PI]) {
    const why = w => `${plane.name}, silhouette at ${Math.round(pose * 57.3)}: ${w}`, good = through(pose, hold(pose), { plane });
    assert(good.hit.match && good.f.st.poses === 1 && good.f.mult >= 2 && good.f.base >= 600, why('holding the attitude pays'));
    const off = through(pose, hold(pose + .45), { plane });
    assert(off.hit.match && off.f.base < good.f.base, why('25 degrees off still counts, for less'));
    for (const [name, p] of [['wings level', hold(0)], ['the other way up', hold(pose + Math.PI)]]) {
      if (Math.abs(wrap(pose)) < .1) continue;
      const bad = through(pose, p, { plane });
      assert(!bad.hit.match && bad.f.base === 50 && bad.f.st.hit === 1, why(`${name} is a ring, but worth next to nothing`));
    }
    const fix = through(pose, (f, t) => ({ ...hold(pose)(f), ...(f.s > 212 && f.s < 216 ? { roll: 1 } : {}) }), { plane });
    assert(fix.hit.match, why('a small correction just before the ring does not spoil it'));
    // Rolling without a pause must not match by luck, wherever in the turn the ring comes.
    for (let i = 0; i < 12; i++) assert(!through(pose, (f, t) => (t > i * .06 ? { roll: 1 } : {}), { plane }).hit.match, why('spinning through does not count'));
  }
  // Easy mode: hold the arrow for knife edge, F for upside down; tapping away does nothing.
  const E = { plane, easy: true };
  assert(through(HALF, () => ({ roll: 1 }), E).hit.match && through(-HALF, () => ({ roll: -1 }), E).hit.match && through(Math.PI, () => ({ inv: true }), E).hit.match, 'easy mode: hold the key that matches');
  assert(!through(HALF, () => ({ roll: -1 }), E).hit.match, 'easy mode: the wrong side does not match');
  for (let i = 0; i < 12; i++) assert(!through(HALF, (f, t) => ({ roll: (t + i * .02) % .24 < .06 ? 1 : 0 }), E).hit.match, 'easy mode: mashing the arrow does not match');
}

{ // Repeats: half as much each time, no multiplier, no more time on the clock. Matching a ring brings them back.
  const L = makeLevel(1, 1), f = new Flight(L, PLANES[0], () => {}), pay = k => { const b = f.base, m = f.mult, c = (f.ct = 1); f.add(k, 'X', 800); return [f.base - b, f.mult - m, f.ct > c]; };
  assert.deepEqual(pay('loop'), [800, 1, true]); assert.deepEqual(pay('loop'), [400, 0, true]);
  assert.deepEqual(pay('loop'), [200, 0, false]); assert.deepEqual(pay('outside'), [100, 0, false], 'the whole family goes stale');
  assert.equal(pay('roll')[0], 800, 'another kind of trick is still fresh');
  for (let i = 0; i < 40; i++) pay('loop');
  f.freshen(5); assert.equal(pay('loop')[0], 800, 'and staleness never gets out of reach');
}
{ // Courses: silhouettes are there on every level, spaced out, and never packed into the tight spirals.
  for (const n of [1, 2, 3, 6, 12, 25, 50]) for (let q = 0; q < 60; q++) {
    const L = makeLevel(n, q * 13 + 1), R = L.rings, P = R.filter(g => g.pose !== null);
    assert(P.length >= 2 && P.length < R.length * .65, `level ${n} seed ${q}: ${P.length} silhouettes in ${R.length} rings`);
    if (n === 1) assert(P.every(g => Math.abs(g.pose) < 2), 'no upside down flying on level 1');
    R.forEach((g, i) => { if (g.pose !== null && i) assert((g.s - R[i - 1].s) / L.speed > (g.pose === Math.PI ? 2.2 : 1.8), `level ${n}: time to roll into it`); });
    const m = medals(L); assert(m[0] > 0 && m[0] < m[1] && m[1] < m[2]);
  }
}
console.log('pose ok');
