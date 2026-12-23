// Scripted inputs against the flight model: does each control produce the stunt it promises?
import assert from 'node:assert/strict';
import { makeLevel } from '../src/level.js';
import { Flight } from '../src/sim.js';
import { PLANES } from '../src/planes.js';

/** script: [[seconds, { inputs }], ...] flown in empty sky; returns the tricks that were called out. */
function perform(script, plane = PLANES[0], setup = () => {}) {
  const L = makeLevel(1, 1); L.rings = []; L.obs = []; L.zones = [];
  const names = [], f = new Flight(L, plane, (e, a) => { if (e === 'trick') names.push(a.name); });
  f.y = 20; setup(f, L);
  for (const [secs, keys] of [...script, [2, {}]]) {
    let edge = keys.loop;
    for (let t = 0; t < secs; t += 1 / 120) { f.step(1 / 120, { x: 0, y: 0, roll: 0, inv: false, boost: false, ...keys, loop: !!edge }); edge = false; }
  }
  return { names, f };
}

for (const p of PLANES) {
  assert.deepEqual(perform([[.08, { roll: 1 }]], p).names, ['BARREL ROLL'], p.name + ': tap rolls');
  assert.deepEqual(perform([[.08, { roll: -1 }], [.1, {}], [.08, { roll: -1 }]], p).names, ['DOUBLE ROLL'], p.name + ': tap again mid-roll');
  assert.deepEqual(perform([[1, { roll: 1 }]], p).names, ['KNIFE EDGE'], p.name + ': hold is knife edge');
  assert.deepEqual(perform([[1.2, { inv: true }]], p).names, ['INVERTED'], p.name + ': inverted');
  assert.deepEqual(perform([[.05, { loop: true }]], p).names, ['LOOP'], p.name + ': loop');
  assert.deepEqual(perform([[.05, { loop: true, y: -1 }]], p, f => { f.y = 40; }).names, ['OUTSIDE LOOP'], p.name + ': outside loop');
  assert(perform([[.05, { loop: true }], [.08, { roll: 1 }]], p).names.includes('CORKSCREW LOOP'), p.name + ': roll inside a loop');
  const { f } = perform([[.05, { loop: true }]], p);
  assert(Math.abs(f.y - 20) < 2 && f.pitch < .1 && f.ra === 0, p.name + ': loop exits level at the height it began');
}
{ // A wingspan-wide gate must stop a level plane and pass a knife edge.
  const gate = (f, L) => { for (const q of [-5.1, 5.1]) L.obs.push({ k: 'pylon', s: 150, x: q, y: 0, near: 99, hit: 0 }); };
  assert.equal(perform([[2, {}]], PLANES[0], gate).f.hull, PLANES[0].hull - 1, 'level wings clip a narrow gate');
  assert.equal(perform([[2, { roll: 1 }]], PLANES[0], gate).f.hull, PLANES[0].hull, 'knife edge fits through');
}
{ // A chain banks after a pause (2.9 s without a trick), but a crash burns whatever is unbanked.
  const { f } = perform([[.08, { roll: 1 }], [2, {}]], PLANES[0]);
  assert(f.score > 0 && f.base === 0, 'chain banks after a pause');
  const wall = (f, L) => L.obs.push({ k: 'pylon', s: 150, x: 0, y: 0, near: 99, hit: 0 });
  const { f: g } = perform([[.08, { roll: 1 }], [2, {}]], PLANES[0], wall);
  assert(g.score === 0 && g.base === 0 && g.hull === PLANES[0].hull - 1, 'crash burns the chain');
}
console.log('tricks ok');
