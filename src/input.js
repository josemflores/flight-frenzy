// Every device writes into the same `inp` object; the game never asks where a value came from.
// Mobile later: add a touch source that sets the same fields (stick -> x/y, buttons -> the rest).
export const inp = { x: 0, y: 0, roll: 0, inv: false, loop: false, boost: false };
/** One-frame menu presses. */
export const press = { up: 0, down: 0, left: 0, right: 0, ok: 0, back: 0, pause: 0, mute: 0, click: 0 };
export const mouse = { x: -1, y: -1, moved: 0, cx: 0, cy: 0 };

const down = new Set();
const NAV = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyM: 'mute', KeyP: 'pause',
};
const EAT = /^(Arrow|Space|Backspace|Tab)/;
let loopEdge = 0, pad0 = {};

export function initInput(canvas, onFirst) {
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (EAT.test(e.code)) e.preventDefault();
    onFirst();
    if (e.repeat) return;
    down.add(e.code);
    if (NAV[e.code]) press[NAV[e.code]] = 1;
    if (e.code === 'Escape') press.pause = 1;
    if (e.code === 'Space') loopEdge = 1;
  });
  addEventListener('keyup', e => { down.delete(e.code); });
  addEventListener('blur', () => down.clear());
  const at = e => { mouse.cx = e.clientX; mouse.cy = e.clientY; mouse.moved = 1; };
  canvas.addEventListener('pointermove', at);
  canvas.addEventListener('pointerdown', e => { at(e); press.click = 1; onFirst(); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

const k = (a, b) => (down.has(a) || down.has(b) ? 1 : 0);
export function pollInput(flipY) {
  inp.x = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA');
  inp.y = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS');
  inp.roll = k('KeyE', 'Period') - k('KeyQ', 'Comma');
  inp.inv = !!k('KeyF', 'Slash');
  inp.boost = !!k('ShiftLeft', 'ShiftRight');
  inp.loop = !!loopEdge; loopEdge = 0;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    const b = i => g.buttons[i] && g.buttons[i].value > .4 ? 1 : 0, ax = i => Math.abs(g.axes[i] || 0) > .18 ? g.axes[i] : 0;
    const n = { up: b(12) || ax(1) < -.6, down: b(13) || ax(1) > .6, left: b(14) || ax(0) < -.6, right: b(15) || ax(0) > .6, ok: b(0), back: b(1), pause: b(9) };
    for (const q in n) { if (n[q] && !pad0[q]) press[q] = 1; }
    if (n.ok && !pad0.ok) inp.loop = true;
    pad0 = n;
    inp.x = inp.x || ax(0) || b(15) - b(14); inp.y = inp.y || -ax(1) || b(12) - b(13);
    inp.roll = inp.roll || b(5) - b(4); inp.inv = inp.inv || !!b(2); inp.boost = inp.boost || !!b(7);
    break;
  }
  if (flipY) inp.y = -inp.y;
  return inp;
}
export function endFrame() { for (const q in press) press[q] = 0; mouse.moved = 0; }
