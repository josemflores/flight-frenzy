// Each "roll with" setting: which device rolls, and that nothing else moves with it.
import assert from 'node:assert/strict';
const on = {}, listen = (e, f) => { (on[e] ||= []).push(f); }, fire = (e, d) => on[e].forEach(f => f({ preventDefault() {}, type: e, ...d }));
globalThis.addEventListener = listen; globalThis.document = { addEventListener: listen };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
const { initInput, pollInput, endFrame, look, ROLL } = await import('../src/input.js');
initInput({ addEventListener: listen }, () => {}, () => false);

/** Hold a key for one poll and report the controls and the camera movement. */
const held = (code, o) => { fire('keydown', { code }); const i = pollInput({ flying: true, ...o }), r = [i.pitch, i.yaw, i.roll, Math.sign(look.dx), Math.sign(-look.dy)].map(v => v + 0); fire('keyup', { code }); endFrame(); return r; };
//                      pitch yaw roll camera
for (const roll of [ROLL.ARROWS, ROLL.MOUSE, ROLL.QE]) {
  assert.deepEqual(held('KeyW', { roll }), [1, 0, 0, 0, 0]); assert.deepEqual(held('KeyS', { roll }), [-1, 0, 0, 0, 0]);
  assert.deepEqual(held('KeyD', { roll }), [0, 1, 0, 0, 0]); assert.deepEqual(held('KeyA', { roll }), [0, -1, 0, 0, 0]);
  assert.deepEqual(held('KeyW', { roll, flip: true }), [-1, 0, 0, 0, 0]);
}
assert.deepEqual(held('ArrowRight', { roll: ROLL.ARROWS }), [0, 0, 1, 0, 0]); assert.deepEqual(held('ArrowLeft', { roll: ROLL.ARROWS }), [0, 0, -1, 0, 0]);
assert.deepEqual(held('ArrowUp', { roll: ROLL.ARROWS }), [1, 0, 0, 0, 0]); assert.deepEqual(held('KeyE', { roll: ROLL.ARROWS }), [0, 0, 0, 0, 0]);
assert.deepEqual(held('ArrowRight', { roll: ROLL.MOUSE }), [0, 0, 0, 1, 0]); assert.deepEqual(held('ArrowUp', { roll: ROLL.MOUSE }), [0, 0, 0, 0, 1]);
assert.deepEqual(held('KeyE', { roll: ROLL.QE }), [0, 0, 1, 0, 0]); assert.deepEqual(held('KeyQ', { roll: ROLL.QE }), [0, 0, -1, 0, 0]);
assert.deepEqual(held('ArrowRight', { roll: ROLL.QE }), [0, 1, 0, 0, 0]);

/** Swipe the mouse, then add up how far the plane is told to roll. */
function swipe(px, o) {
  let turned = 0, camera = 0; const rate = 3, dt = 1 / 60;
  for (let i = 0; i < 180; i++) { if (i < 10) fire('pointermove', { movementX: px / 10, movementY: 5, pointerType: 'mouse' }); turned += pollInput({ flying: true, rate, dt, ...o }).roll * rate * dt; camera += Math.abs(look.dx) + Math.abs(look.dy); endFrame(); }
  return { turned, camera };
}
const small = swipe(30, { roll: ROLL.MOUSE }), big = swipe(300, { roll: ROLL.MOUSE }), left = swipe(-300, { roll: ROLL.MOUSE });
assert(small.turned > .1 && small.turned < .4, 'a small mouse movement tips the wing a little');
assert(big.turned > 2 && big.turned < 3.2 && Math.abs(big.turned + left.turned) < .01, 'a long one rolls further, the same both ways');
assert(big.camera === 0, 'rolling with the mouse leaves the camera alone');
assert(swipe(4000, { roll: ROLL.MOUSE }).turned < 5, 'one wild flick is not a free full roll');
assert(swipe(300, { roll: ROLL.MOUSE, flying: false }).turned === 0, 'moving the mouse in a menu does not roll');
for (const roll of [ROLL.ARROWS, ROLL.QE]) { const r = swipe(300, { roll }); assert(r.turned === 0 && r.camera > 0, 'otherwise the mouse only looks around'); }
console.log('input ok');
