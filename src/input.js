// Every device writes into the same `inp` object; the game never asks where a value came from.
// Mobile later: add a touch source that sets the same fields (stick -> pitch/yaw, buttons -> the rest).
// One pair of keys per axis. + is nose up, nose right, right wing down.
// loop and inv (fly inverted) are easy mode's trick buttons.
export const inp = { pitch: 0, yaw: 0, roll: 0, boost: false, brake: false, loop: false, inv: false };
/** One-frame menu presses. */
export const press = { up: 0, down: 0, left: 0, right: 0, ok: 0, back: 0, pause: 0, mute: 0, click: 0, view: 0, unlock: 0 };
export const mouse = { x: -1, y: -1, moved: 0, cx: 0, cy: 0 };
/** Camera look: movement since last frame, wheel steps, and whether a button is held. */
export const look = { dx: 0, dy: 0, wheel: 0, held: false, locked: false, side: 0 }; // side: -1 left button, 1 right

const down = new Set(), hit = new Set(); // held now; pressed since the last frame, so a quick tap is never lost
const NAV = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyM: 'mute', KeyP: 'pause', KeyC: 'view',
};
const EAT = /^(Arrow|Space|Backspace|Tab)/;
let pad0 = {}, el, lostAt = -1e9, letGo = false, loopHit = 0;

export function initInput(canvas, onFirst, flying) {
  el = canvas;
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (EAT.test(e.code)) e.preventDefault();
    onFirst();
    if (e.repeat || (e.code === 'Escape' && performance.now() - lostAt < 300)) return;
    down.add(e.code); hit.add(e.code);
    if (NAV[e.code]) press[NAV[e.code]] = 1;
    if (e.code === 'Escape') press.pause = 1;
    if (e.code === 'Space') loopHit = 1;
  });
  addEventListener('keyup', e => { down.delete(e.code); });
  addEventListener('blur', () => { down.clear(); look.held = false; look.side = 0; });
  const at = e => {
    mouse.cx = e.clientX; mouse.cy = e.clientY; mouse.moved = 1;
    if (e.type === 'pointermove' && e.pointerType !== 'touch') { look.dx += e.movementX; look.dy += e.movementY; }
  };
  canvas.addEventListener('pointermove', at);
  canvas.addEventListener('pointerdown', e => { at(e); press.click = 1; look.held = true; look.side = e.button === 2 ? 1 : e.button === 0 ? -1 : 0; onFirst(); if (flying()) capture(); });
  addEventListener('pointerup', () => { look.held = false; look.side = 0; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); look.wheel += Math.sign(e.deltaY); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // The browser keeps Esc for itself while the mouse is captured, so losing the capture means "pause".
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === canvas;
    if (look.locked && !on && !letGo) { press.unlock = 1; lostAt = performance.now(); }
    look.locked = on; letGo = false;
  });
}
/** Capture the mouse so looking around never runs out of screen. Harmless if the browser says no. */
export function capture() { try { el.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ } }
export function release() { if (document.pointerLockElement) { letGo = true; document.exitPointerLock(); } }

const k = (a, b) => (down.has(a) || down.has(b) || hit.has(a) || hit.has(b) ? 1 : 0);
/** What rolls the plane. W/S and A/D are always pitch and yaw; the mouse and arrows share out the rest. */
export const ROLL = { ARROWS: 0, MOUSE: 1, QE: 2 };
const SWIPE = .009, MAX_SWIPE = 4; // radians of roll per pixel, and how far a flick may run ahead of the plane
const ARROW_LOOK = 480;            // camera speed on the arrow keys, in mouse pixels per second
let swipe = 0;
/** `rate` is the plane's roll rate: a swipe rolls the plane by an angle, as fast as that plane can. */
export function pollInput({ flip = false, roll = ROLL.ARROWS, flying = false, easy = false, rate = 3, dt = .016 } = {}) {
  const ax = k('ArrowRight') - k('ArrowLeft'), ay = k('ArrowUp') - k('ArrowDown');
  const mouseRoll = roll === ROLL.MOUSE;
  inp.pitch = k('KeyW') - k('KeyS'); inp.yaw = k('KeyD') - k('KeyA'); inp.roll = 0;
  if (!mouseRoll) inp.pitch = inp.pitch || ay;
  if (roll === ROLL.ARROWS) inp.roll = ax;
  if (roll === ROLL.QE) { inp.yaw = inp.yaw || ax; inp.roll = k('KeyE', 'Period') - k('KeyQ', 'Comma'); }
  if (mouseRoll && flying) {
    const max = easy ? 1 : MAX_SWIPE;
    swipe = Math.max(-max, Math.min(max, swipe + look.dx * SWIPE));
    if (Math.abs(swipe) < .01) swipe = 0;
    if (easy) { inp.roll = look.side || (Math.abs(swipe) > .35 ? Math.sign(swipe) : 0); swipe *= Math.exp(-dt * 9); } // a flick is a button press
    else { inp.roll = Math.max(-1, Math.min(1, swipe * 8 / rate)); swipe -= inp.roll * rate * dt; }
    look.dx = ax * ARROW_LOOK * dt; look.dy = -ay * ARROW_LOOK * dt; // the camera moves to the arrow keys
  } else swipe = 0;
  inp.boost = !!k('ShiftLeft', 'ShiftRight');
  inp.brake = !easy && !!k('Space'); inp.inv = easy && !!k('KeyF'); inp.loop = easy && flying && !!loopHit; loopHit = 0;
  if (flip) inp.pitch = -inp.pitch;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    const b = i => g.buttons[i] && g.buttons[i].value > .4 ? 1 : 0, st = i => { const v = g.axes[i] || 0, a = Math.abs(v); return a > .12 ? Math.sign(v) * ((a - .12) / .88) ** 1.5 : 0; };
    const n = { up: b(12) || st(1) < -.5, down: b(13) || st(1) > .5, left: b(14) || st(0) < -.5, right: b(15) || st(0) > .5, ok: b(0), back: b(1), pause: b(9), view: b(11) };
    for (const q in n) { if (n[q] && !pad0[q]) press[q] = 1; }
    if (easy && flying && n.ok && !pad0.ok) inp.loop = true;
    pad0 = n;
    inp.yaw = inp.yaw || st(0); inp.pitch = inp.pitch || (flip ? st(1) : -st(1));
    inp.roll = inp.roll || b(5) - b(4); inp.boost = inp.boost || !!b(7); inp.brake = inp.brake || (!easy && !!b(6)); inp.inv = inp.inv || (easy && !!b(2));
    look.dx += st(2) * 16; look.dy += st(3) * 12;
    break;
  }
  return inp;
}
export function endFrame() { for (const q in press) press[q] = 0; mouse.moved = 0; hit.clear(); look.dx = look.dy = look.wheel = 0; }
