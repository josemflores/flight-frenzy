// Every device writes into the same `inp` object; the game never asks where a value came from.
// Mobile later: add a touch source that sets the same fields (stick -> pitch/yaw, buttons -> the rest).
// One pair of keys per axis. + is nose up, nose right, right wing down.
export const inp = { pitch: 0, yaw: 0, roll: 0, boost: false, brake: false };
/** One-frame menu presses. */
export const press = { up: 0, down: 0, left: 0, right: 0, ok: 0, back: 0, pause: 0, mute: 0, click: 0, view: 0, unlock: 0 };
export const mouse = { x: -1, y: -1, moved: 0, cx: 0, cy: 0 };
/** Camera look: movement since last frame, wheel steps, and whether a button is held. */
export const look = { dx: 0, dy: 0, wheel: 0, held: false, locked: false };

const down = new Set();
const NAV = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyM: 'mute', KeyP: 'pause', KeyC: 'view',
};
const EAT = /^(Arrow|Space|Backspace|Tab)/;
let pad0 = {}, el, lostAt = -1e9, letGo = false;

export function initInput(canvas, onFirst, flying) {
  el = canvas;
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (EAT.test(e.code)) e.preventDefault();
    onFirst();
    if (e.repeat || (e.code === 'Escape' && performance.now() - lostAt < 300)) return;
    down.add(e.code);
    if (NAV[e.code]) press[NAV[e.code]] = 1;
    if (e.code === 'Escape') press.pause = 1;
  });
  addEventListener('keyup', e => { down.delete(e.code); });
  addEventListener('blur', () => { down.clear(); look.held = false; });
  const at = e => {
    mouse.cx = e.clientX; mouse.cy = e.clientY; mouse.moved = 1;
    if (e.type === 'pointermove' && e.pointerType !== 'touch') { look.dx += e.movementX; look.dy += e.movementY; }
  };
  canvas.addEventListener('pointermove', at);
  canvas.addEventListener('pointerdown', e => { at(e); press.click = 1; look.held = true; onFirst(); if (flying()) capture(); });
  addEventListener('pointerup', () => { look.held = false; });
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

const k = (a, b) => (down.has(a) || down.has(b) ? 1 : 0);
export function pollInput(flipY) {
  inp.pitch = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS');
  inp.yaw = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA');
  inp.roll = k('KeyE', 'Period') - k('KeyQ', 'Comma');
  inp.boost = !!k('ShiftLeft', 'ShiftRight');
  inp.brake = !!k('Space', 'Space');
  if (flipY) inp.pitch = -inp.pitch;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    const b = i => g.buttons[i] && g.buttons[i].value > .4 ? 1 : 0, ax = i => { const v = g.axes[i] || 0, a = Math.abs(v); return a > .12 ? Math.sign(v) * ((a - .12) / .88) ** 1.5 : 0; };
    const n = { up: b(12) || ax(1) < -.5, down: b(13) || ax(1) > .5, left: b(14) || ax(0) < -.5, right: b(15) || ax(0) > .5, ok: b(0), back: b(1), pause: b(9), view: b(11) };
    for (const q in n) { if (n[q] && !pad0[q]) press[q] = 1; }
    pad0 = n;
    inp.yaw = inp.yaw || ax(0); inp.pitch = inp.pitch || (flipY ? ax(1) : -ax(1));
    inp.roll = inp.roll || b(5) - b(4); inp.boost = inp.boost || !!b(7); inp.brake = inp.brake || !!b(6);
    look.dx += ax(2) * 16; look.dy += ax(3) * 12;
    break;
  }
  return inp;
}
export function endFrame() { for (const q in press) press[q] = 0; mouse.moved = 0; look.dx = look.dy = look.wheel = 0; }
