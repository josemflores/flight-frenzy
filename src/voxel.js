// Sprite stacking core.
// A model is authored as a tiny voxel grid, then cut into flat sprite slices along all three
// axes. At draw time the renderer picks the stack that faces the viewer best and draws its
// slices as textured quads, so a plane can roll, loop and yaw freely and still be a sprite stack.

export const ATLAS_W = 1024;

export class Vox {
  constructor(w, h, d) {
    this.w = w; this.h = h; this.d = d;
    this.cx = (w - 1) / 2;
    this.v = new Uint8Array(w * h * d);
  }
  at(x, y, z) {
    return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d
      ? 0 : this.v[x + this.w * (y + this.h * z)];
  }
  set(x, y, z, c) {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return;
    this.v[x + this.w * (y + this.h * z)] = c;
  }
  // Colours may be a palette index or a function (x, y, z) => index (undefined = leave as is).
  put(x, y, z, c) {
    if (typeof c === 'function') c = c(x, y, z);
    if (c !== undefined) this.set(x, y, z, c);
  }
  box(x0, y0, z0, x1, y1, z1, c) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.put(x, y, z, c);
  }
  // Mirrored box: x given as distance from the centre line.
  mbox(x0, y0, z0, x1, y1, z1, c) {
    this.box(this.cx + x0, y0, z0, this.cx + x1, y1, z1, c);
    this.box(this.cx - x1, y0, z0, this.cx - x0, y1, z1, c);
  }
  ell(cx, cy, cz, rx, ry, rz, c) {
    for (let z = Math.floor(cz - rz); z <= cz + rz; z++)
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1) this.put(x, y, z, c);
  }
  line(x0, y0, z0, x1, y1, z1, c) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0))) || 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, c);
    }
  }
  mline(x0, y0, z0, x1, y1, z1, c) {
    this.line(this.cx + x0, y0, z0, this.cx + x1, y1, z1, c);
    this.line(this.cx - x0, y0, z0, this.cx - x1, y1, z1, c);
  }
  // Fuselage: superellipse sections interpolated between [z, centreY, halfWidth, halfHeight].
  tube(pts, c, pow = 2.5) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      for (let z = a[0]; z <= b[0]; z++) {
        const t = (z - a[0]) / (b[0] - a[0] || 1);
        const cy = a[1] + (b[1] - a[1]) * t, rw = a[2] + (b[2] - a[2]) * t, rh = a[3] + (b[3] - a[3]) * t;
        for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
          if (Math.abs((x - this.cx) / (rw + .3)) ** pow + Math.abs((y - cy) / (rh + .3)) ** pow <= 1) this.put(x, y, z, c);
      }
    }
  }
  // Repaint filled voxels.
  map(fn) {
    for (let z = 0; z < this.d; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.at(x, y, z);
      if (c) { const n = fn(x, y, z, c); if (n !== undefined) this.set(x, y, z, n); }
    }
    return this;
  }
}

// Neighbourhood used to estimate a smooth surface normal from occupancy.
const NB = [];
for (let z = -2; z <= 2; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
  const l = x * x + y * y + z * z;
  if (l && l <= 5) NB.push([x, y, z, 1 / l]);
}

/** defs: [{ v: Vox, o: [x,y,z] origin in voxels, s: metres per voxel, dens: slices per voxel }] */
export function bake(defs) {
  const rects = [], models = [];

  for (const def of defs) {
    const { v, dens = 1 } = def, { w, h, d } = v, dim = [w, h, d];
    // texel = palette index + object-space normal (its length doubles as baked occlusion)
    const tex = new Uint8Array(w * h * d * 4);
    for (let z = 0, i = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const c = v.v[i];
      if (!c) continue;
      const o = i * 4;
      tex[o] = c;
      let nx = 0, ny = 1, nz = 0, ao = .55;
      if (!(v.at(x - 1, y, z) && v.at(x + 1, y, z) && v.at(x, y - 1, z) && v.at(x, y + 1, z) && v.at(x, y, z - 1) && v.at(x, y, z + 1))) {
        let gx = 0, gy = 0, gz = 0, f = 0;
        for (let k = 0; k < NB.length; k++) {
          const b = NB[k];
          if (v.at(x + b[0], y + b[1], z + b[2])) { gx -= b[0] * b[3]; gy -= b[1] * b[3]; gz -= b[2] * b[3]; f++; }
        }
        const l = Math.hypot(gx, gy, gz);
        if (l > .3) { nx = gx / l; ny = gy / l; nz = gz / l; }
        ao = 1 - Math.max(0, f / NB.length - .5) * .9;
      }
      tex[o + 1] = 128 + nx * ao * 127; tex[o + 2] = 128 + ny * ao * 127; tex[o + 3] = 128 + nz * ao * 127;
    }

    const m = { s: def.s, o: def.o, ax: [], r: Math.hypot(w, h, d) * def.s / 2 };
    for (let a = 0; a < 3; a++) {
      const ua = a === 0 ? 2 : 0, va = a === 1 ? 2 : 1; // in-plane axes of this stack
      const first = rects.length, p = [0, 0, 0];
      for (let k = 0; k < dim[a]; k++) {
        let u0 = 1e9, u1 = -1, v0 = 1e9, v1 = -1;
        p[a] = k;
        for (p[va] = 0; p[va] < dim[va]; p[va]++) for (p[ua] = 0; p[ua] < dim[ua]; p[ua]++)
          if (v.v[p[0] + w * (p[1] + h * p[2])]) {
            if (p[ua] < u0) u0 = p[ua]; if (p[ua] > u1) u1 = p[ua];
            if (p[va] < v0) v0 = p[va]; if (p[va] > v1) v1 = p[va];
          }
        if (u1 >= 0) rects.push({ tex, w, h, a, ua, va, k, u0, v0, uw: u1 - u0 + 1, vh: v1 - v0 + 1, o: def.o, dens, x: 0, y: 0 });
      }
      m.ax.push([first, rects.length]);
    }
    models.push(m);
  }

  // Shelf-pack every slice, tallest first.
  let x = 0, y = 0, shelf = 0;
  for (const r of rects.slice().sort((a, b) => b.vh - a.vh)) {
    if (x + r.uw + 1 > ATLAS_W) { x = 0; y += shelf + 1; shelf = 0; }
    if (r.vh > shelf) shelf = r.vh;
    r.x = x; r.y = y; x += r.uw + 1;
  }
  const atlasH = y + shelf + 1;
  const atlas = new Uint8Array(ATLAS_W * atlasH * 4);

  let quads = 0;
  for (const r of rects) quads += r.dens;
  const verts = new Int16Array(quads * 4 * 6); // x y z (quarter voxels) u v parity
  const idx = new Uint16Array(quads * 6);
  let q = 0;
  for (const r of rects) {
    r.q = q;
    const p = [0, 0, 0];
    p[r.a] = r.k;
    for (let j = 0; j < r.vh; j++) for (let i = 0; i < r.uw; i++) {
      p[r.ua] = r.u0 + i; p[r.va] = r.v0 + j;
      const s = (p[0] + r.w * (p[1] + r.h * p[2])) * 4;
      if (r.tex[s]) {
        const t = ((r.y + j) * ATLAS_W + r.x + i) * 4;
        atlas[t] = r.tex[s]; atlas[t + 1] = r.tex[s + 1]; atlas[t + 2] = r.tex[s + 2]; atlas[t + 3] = r.tex[s + 3];
      }
    }
    for (let n = 0; n < r.dens; n++, q++) {
      for (let c = 0; c < 4; c++) {
        const cu = c & 1, cv = c >> 1, b = (q * 4 + c) * 6;
        const P = [0, 0, 0];
        P[r.a] = r.k + (n + .5) / r.dens; P[r.ua] = r.u0 + cu * r.uw; P[r.va] = r.v0 + cv * r.vh;
        verts[b] = (P[0] - r.o[0]) * 4; verts[b + 1] = (P[1] - r.o[1]) * 4; verts[b + 2] = (P[2] - r.o[2]) * 4;
        verts[b + 3] = r.x + cu * r.uw; verts[b + 4] = r.y + cv * r.vh; verts[b + 5] = r.k & 1;
      }
      idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    }
  }
  for (const m of models) m.ax = m.ax.map(([a, b]) => {
    const f = rects[a].q, e = rects[b - 1];
    return { first: f * 6, count: (e.q + e.dens - f) * 6 };
  });
  return { atlas, atlasH, verts, idx, models };
}
