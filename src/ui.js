// Pixel UI on top of the renderer's quad batch. Immediate mode: draw it, get clicks back.
import { GLYPH_W, GLYPH_X, CW, CH } from './render.js';
import { press, mouse } from './input.js';
import { sfx } from './audio.js';

export const C = { white: 0xffffff, cream: 0xf8ecc8, gold: 0xfcd040, orange: 0xf48028, red: 0xf04848, green: 0x7ce068, blue: 0x70c8f8, grey: 0xa8acc4, dim: 0x7880a4, ink: 0x14122a, panel: 0x1c2050, edge: 0xf8ecc8, bronze: 0xe09058, silver: 0xd0d8e8 };
let R;
export const ui = { sel: 0, bind(r) { R = r; } };

export function width(str, s = 1, bold = 1) {
  let w = 0; str = String(str);
  for (let i = 0; i < str.length; i++) w += (GLYPH_W[str.charCodeAt(i) - 32] ?? 5) - (GLYPH_X[str.charCodeAt(i) - 32] || 0) + 1 + bold;
  return (w - 1) * s;
}
/** al: 0 left, .5 centre, 1 right. */
export function text(str, x, y, col = C.white, s = 1, al = 0, bold = 1, a = 1) {
  str = String(str);
  if (al) x -= width(str, s, bold) * al;
  x = Math.round(x); y = Math.round(y);
  for (let i = 0; i < str.length; i++) {
    const g = str.charCodeAt(i) - 32;
    if (g < 0 || g > 64) continue;
    if (g) R.quad(x - (1 + GLYPH_X[g]) * s, y - s, CW * s, CH * s, (g % 16) * CW, ((g >> 4) + bold * 4) * CH, CW, CH, col, a);
    x += (GLYPH_W[g] - GLYPH_X[g] + 1 + bold) * s;
  }
}
export const rect = (x, y, w, h, col, a = 1) => R.quad(Math.round(x), Math.round(y), Math.round(w), Math.round(h), -1, 0, 0, 0, col, a);
export function panel(x, y, w, h, a = .82) {
  x = Math.round(x); y = Math.round(y);
  rect(x + 2, y, w - 4, h, C.panel, a); rect(x, y + 2, 2, h - 4, C.panel, a); rect(x + w - 2, y + 2, 2, h - 4, C.panel, a);
  rect(x + 2, y, w - 4, 1, C.edge); rect(x + 2, y + h - 1, w - 4, 1, C.dim); rect(x, y + 2, 1, h - 4, C.edge); rect(x + w - 1, y + 2, 1, h - 4, C.dim);
  rect(x + 1, y + 1, 1, 1, C.edge); rect(x + w - 2, y + 1, 1, 1, C.edge); rect(x + 1, y + h - 2, 1, 1, C.dim); rect(x + w - 2, y + h - 2, 1, 1, C.dim);
}
export function bar(x, y, w, h, f, col, max = 1) {
  rect(x - 1, y - 1, w + 2, h + 2, C.ink); rect(x, y, w, h, 0x3a3e68);
  const fw = Math.round(w * Math.min(1, f / max));
  if (fw > 0) { rect(x, y, fw, h, col); rect(x, y, fw, 1, C.white, .5); }
}

/** items: [{ t: label, v?: value text, go?(dir) , adj?: left/right changes it, off? }] */
export function menu(items, x, y, w, rowH = 16) {
  if (ui.sel >= items.length) ui.sel = 0;
  const move = d => { do ui.sel = (ui.sel + d + items.length) % items.length; while (items[ui.sel].off); sfx('move'); };
  if (press.up) move(-1);
  if (press.down) move(1);
  let hit = -1;
  items.forEach((it, i) => {
    const ry = y + i * rowH, over = mouse.x >= x && mouse.x < x + w && mouse.y >= ry && mouse.y < ry + rowH;
    if (over && mouse.moved && !it.off && ui.sel !== i) { ui.sel = i; sfx('move'); }
    if (over && press.click && !it.off) hit = i;
    const on = ui.sel === i;
    if (on) { rect(x + 3, ry, w - 6, rowH - 1, C.orange, .95); rect(x + 3, ry, w - 6, 1, C.gold); text('_', x + 8 + Math.sin(performance.now() / 120), ry + 4, C.white); }
    const col = it.off ? C.dim : on ? C.white : C.cream;
    text(it.t, x + 17, ry + 4, col);
    if (it.v !== undefined) { text(it.v, x + w - (it.adj ? 19 : 10), ry + 4, on ? C.white : C.gold, 1, 1); if (it.adj && on) { text('^', x + w - 26 - width(it.v), ry + 4); text('_', x + w - 14, ry + 4); } }
  });
  const it = items[ui.sel];
  if (it.adj && (press.left || press.right)) { sfx('move'); it.go(press.right ? 1 : -1); }
  else if (press.ok && !it.off) { sfx('ok'); it.go(1); }
  else if (hit >= 0) { ui.sel = hit; sfx('ok'); items[hit].go(items[hit].adj && mouse.x < x + w - 26 && mouse.x > x + w * .45 ? -1 : 1); }
}
export const num = n => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, ',');
