// Endless procedural courses. Everything is derived from (level number, seed), so a retry
// flies the same course and a new run gets a fresh one. No rendering code in here.
//
// World axes: x = right, y = up, s = distance along the course.

export function rng(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

export const BOUND_X = 30, MIN_Y = 2.6, MAX_Y = 42;
export const RUNWAY_END = 300;
const CELL = 40, HALF = Math.PI / 2;

const NAME_A = ['DUSTY', 'WINDY', 'CLOVER', 'MAPLE', 'COPPER', 'PRAIRIE', 'SUNNY', 'WILLOW', 'THUNDER', 'EAGLE', 'HARVEST', 'JUNIPER', 'RUSTY', 'SILVER'];
const NAME_B = ['CREEK', 'HOLLOW', 'RIDGE', 'FIELDS', 'BEND', 'VALLEY', 'ACRES', 'CROSSING', 'MEADOW', 'FORK', 'SPRINGS', 'FLATS'];
const NAME_C = ['AIR SHOW', 'FLY-IN', 'STUNT CUP', 'AIR RALLY', 'JAMBOREE', 'AERO FAIR'];

/** Difficulty curve in one place: d goes 0 -> 1 and never quite gets there, speed keeps creeping up. */
export function tuning(n) {
  const d = 1 - Math.exp(-(n - 1) / 9);
  return {
    d,
    speed: 46 + 30 * d + Math.min(n - 1, 80) * .22, // m/s for the starter plane
    gap: lerp(3, 1.7, d),     // seconds between rings
    ring: lerp(9, 5, d),       // ring radius in metres
    chunks: Math.min(12, 5 + Math.floor(n * .45)),
  };
}

export function makeLevel(n, seed, planeSpeed = 1) {
  const T = tuning(n), { d } = T, r = rng(seed ^ n * 7919), pick = a => a[Math.floor(r() * a.length)];
  const speed = T.speed * planeSpeed;
  const L = {
    n, seed, speed, d,
    name: `${pick(NAME_A)} ${pick(NAME_B)} ${pick(NAME_C)}`,
    rings: [], obs: [], zones: [], hints: [],
    ra: r() * 6.28, rb: r() * 6.28, ca: r() * 6.28, cb: r() * 6.28,
    bend: (.6 + d) * .00042,
  };
  L.riverX = s => 70 * Math.sin(s * .0031 + L.ra) + 34 * Math.sin(s * .0079 + L.rb);
  L.riverW = s => (9 + 4 * Math.sin(s * .011)) * smooth(RUNWAY_END + 60, RUNWAY_END + 260, s);
  L.curve = s => L.bend * smooth(RUNWAY_END - 100, RUNWAY_END + 300, s) * (Math.sin(s / 290 + L.ca) + .6 * Math.sin(s / 160 + L.cb));
  L.hill = s => .00016 * smooth(RUNWAY_END, RUNWAY_END + 400, s) * Math.sin(s / 330 + L.cb);

  // ---- course cursor: rings are laid down in seconds of flight, then converted to metres
  let s = RUNWAY_END, x = 0, y = 15;
  const reach = lerp(7, 17, d); // sideways m/s a ring may demand of the pilot
  const lim = R => BOUND_X - R * .5;
  // Some rings show a plane silhouette: fly through at that bank (radians, + = right wing down) to
  // score big. They come every few rings, never drift, and get extra room before and after.
  const POSES = n > 1 ? [HALF, -HALF, Math.PI] : [HALF, -HALF];
  let due = 2, room = 1;
  const posed = o => {
    if (o.k === 1) return POSES[r() < .5 ? 0 : 1];                 // narrow gates always want knife edge
    if (--due > 0 || o.plain || o.k) return null;                  // `plain` rings are too close together or too near something
    due = 2 + Math.floor(r() * lerp(1.8, 1.4, d));
    return pick(POSES);
  };
  const ring = (nx, ny, t = 1, o = {}) => {
    const pose = posed(o), base = T.gap * t, R = (o.r || 1) * T.ring;
    const mx = reach * base, my = reach * .7 * base; // the extra room is for rolling, not for wandering further
    const dt = Math.max(base * room, pose === null ? 0 : base + (pose === Math.PI ? lerp(1.5, 1, d) : lerp(.9, .5, d))); // less of it on later levels
    room = pose === null ? 1 : lerp(1.35, 1.1, d);
    s += speed * dt;
    x = clamp(clamp(nx, x - mx, x + mx), -lim(R), lim(R));
    y = clamp(clamp(ny, y - my, y + my), Math.max(R * .72, pose === null ? 5 : 8), 34);
    const g = { s, x, y, r: R, pose, k: o.k || (pose === null ? 0 : 4), ax: 0, ay: 0, w: 0, ph: 0, st: 0, t: 0 };
    if (!o.fixed && pose === null && n > 4 && r() < d * .45) { // drifting ring
      const a = lerp(3, 7, d);
      if (r() < .6) g.ax = a; else g.ay = a * .7;
      g.w = lerp(.9, 1.7, d); g.ph = r() * 6.28; g.k = 2;
    }
    L.rings.push(g);
    return g;
  };
  const ob = (k, os, ox, oy, o = {}) => { const e = { k, s: os, x: ox, y: oy, near: 99, hit: 0, ...o }; L.obs.push(e); return e; };
  const hint = (t, at = s) => L.hints.push({ s: at, t });
  const sgn = () => r() < .5 ? -1 : 1;
  // Clearance between the ideal line and a hazard: generous early, tight later.
  const clear = () => lerp(10, 3.5, d) + r() * 3;
  // Drop hazards beside the straight path that connects the two latest rings.
  const flank = (kind, half, t = .5, side = sgn()) => {
    const b = L.rings[L.rings.length - 1], a = L.rings[L.rings.length - 2] || { s: RUNWAY_END, x: 0, y: 15 };
    const px = lerp(a.x, b.x, t);
    return ob(kind, lerp(a.s, b.s, t), px + side * (half + T.ring * .6 + clear()), lerp(a.y, b.y, t));
  };

  const CH = {
    line() {
      const k = 4 + Math.floor(r() * 3), dx = sgn() * r() * 7, dy = (r() - .5) * 6;
      for (let i = 0; i < k; i++) { ring(x + dx, y + dy); if (d > .2 && r() < d) flank('pylon', 2); }
    },
    weave() {
      let side = sgn(); const a = lerp(8, 17, d), k = 5 + Math.floor(r() * 2);
      for (let i = 0; i < k; i++, side = -side) ring(side * a, y + (r() - .5) * 6, .95);
    },
    stairs() {
      const up = y < 16 ? 1 : -1, k = 4;
      for (let i = 0; i < k; i++) ring(x + (r() - .5) * 8, y + up * lerp(4, 7, d), .85);
      ring(x, up > 0 ? 9 : 26, 1.35, { k: 3 });
    },
    corkscrew() {
      const k = 8, cx = clamp(x, -14, 14), cy = 18, a0 = r() * 6.28, dir = sgn(), R = lerp(8, 11.5, d);
      ring(cx + R * Math.cos(a0), cy + R * Math.sin(a0), 1.2, { fixed: 1, plain: 1 });
      for (let i = 1; i < k; i++) ring(cx + R * Math.cos(a0 + dir * i * .8), cy + R * Math.sin(a0 + dir * i * .8), .5, { fixed: 1, plain: 1 });
    },
    treetops() {
      hint('STAY LOW FOR BONUS POINTS');
      for (let i = 0; i < 5; i++) {
        ring(x + (r() - .5) * 18, 6, 1, { fixed: 1, plain: 1 });
        for (const sd of [-1, 1]) if (r() < .5 + d * .5) flank('pine', 3, .3 + r() * .5, sd).y = 0;
      }
    },
    slalom() {
      let side = sgn(); const k = 5 + Math.floor(d * 3);
      for (let i = 0; i < k; i++, side = -side) {
        ring(side * lerp(7, 13, d), 11 + r() * 5, .95, { fixed: 1 });
        const g = L.rings[L.rings.length - 1];
        ob('pylon', g.s, g.x - side * (g.r + lerp(6, 3, d)), 0);
        if (d > .35) ob('pylon', g.s, g.x + side * (g.r + lerp(8, 3.5, d)), 0);
      }
    },
    balloons() {
      const k = 5 + Math.floor(d * 3);
      for (let i = 0; i < k; i++) {
        ring(x + (r() - .5) * 26, 13 + r() * 16);
        const m = 1 + (r() < d ? 1 : 0), sd = sgn();
        for (let j = 0; j < m; j++) Object.assign(flank('balloon', 7.5, .3 + r() * .4, j ? -sd : sd), { y: 15 + r() * 12, ay: d > .3 ? 3 * r() : 1, ph: r() * 6, c: Math.floor(r() * 5) });
      }
    },
    stunt() {
      hint('STUNT ZONE - TRICKS PAY DOUBLE!');
      const len = speed * lerp(10, 8, d);
      L.zones.push({ a: s + speed * .5, b: s + len });
      s += len; y = 16;
      ring(x, 16, .7, { k: 3, fixed: 1 });
    },
    barn() {
      let bx = clamp(x + (r() - .5) * 20, -16, 16);
      const os = s + speed * T.gap * 1.7;
      if (Math.abs(L.riverX(os) - bx) < 36) bx = L.riverX(os) > bx ? -16 : 16; // no barns in the river
      hint('THROUGH THE BARN!');
      ring(bx, 8, 1.7, { fixed: 1, r: 7 / T.ring, k: 3 });
      ob('barn', s, x, 0);
      ring(x, 17, 1.2, { fixed: 1 });
    },
    knife() {
      const k = 1 + (d > .4) + (d > .75), gap = lerp(6.4, 4.4, smooth(3, 14, n));
      hint(gap > 5.4 ? 'NARROW GATE' : 'TIGHT GATE - MATCH THE PLANE!');
      for (let i = 0; i < k; i++) {
        const g = ring(x + (r() - .5) * 16, 13 + r() * 4, i ? 1.3 : 1.7, { fixed: 1, k: 1, r: .8 });
        ob('pylon', g.s, g.x - gap - 1.6, 0, { gate: 1 }); ob('pylon', g.s, g.x + gap + 1.6, 0, { gate: 1 });
      }
    },
    mills() {
      const k = 2 + Math.floor(d * 2);
      for (let i = 0; i < k; i++) {
        ring(x + sgn() * 9, 14 + r() * 5, 1.2, { fixed: 1 });
        const o = flank('mill', 7, .55); o.y = 0; o.w = sgn() * lerp(.8, 1.9, d); o.ph = r() * 6;
      }
    },
    masts() {
      const k = 5;
      for (let i = 0; i < k; i++) {
        ring(x + (r() - .5) * 24, 14 + r() * 12);
        flank('mast', 2, .5, 1).y = 0; if (r() < .4 + d * .5) flank('mast', 2, .5, -1).y = 0;
      }
    },
    blimp() {
      ring(x * .4, 10, 1.3, { fixed: 1 });
      const o = ob('blimp', s + speed * T.gap * .9, 0, 24, { ax: 13, w: .5 + d * .5, ph: r() * 6 });
      const under = r() < .6;
      ring(0, under ? 9 : 33, 1.8, { fixed: 1, k: 3 });
      if (!under) o.y = 16;
      ring(x + (r() - .5) * 10, 17, 1.2);
    },
  };
  // [chunk, first level, weight]
  const table = [['line', 1, 3], ['weave', 1, 2], ['stairs', 1, 2], ['treetops', 1, 1.5], ['corkscrew', 2, 2], ['slalom', 2, 2], ['balloons', 2, 2.5],
    ['barn', 3, 1.6], ['knife', 4, 2], ['mills', 4, 1.8], ['masts', 5, 1.8], ['blimp', 6, 1.5]].filter(e => e[1] <= n);
  let last = '';
  const stuntAt = 1 + Math.floor(r() * (T.chunks - 2));
  for (let i = 0; i < T.chunks; i++) {
    let c;
    if (i === 0) c = n === 1 ? 'line' : pick(['line', 'weave', 'stairs']);
    else if (i === stuntAt || (T.chunks > 8 && i === stuntAt - 4)) c = 'stunt';
    else {
      // Newly unlocked toys are twice as likely on the level that introduces them.
      const w = e => e[0] === last ? 0 : e[2] * (e[1] === n && n > 1 ? 3 : 1);
      let t = r() * table.reduce((a, e) => a + w(e), 0);
      for (const e of table) if ((t -= w(e)) <= 0) { c = e[0]; break; }
      c ||= 'line';
    }
    CH[c](); last = c;
    s += speed * lerp(.5, .1, d);
  }
  L.length = s + speed * 1.6;
  if (n === 1) L.hints.push({ s: RUNWAY_END - 60, t: '{STEER}' }, { s: RUNWAY_END + 330, t: '{ROLL}' });
  if (n <= 3) { const g = L.rings.find(g => g.k === 4); if (g) L.hints.push({ s: g.s - speed * 3.6, t: g.pose === Math.PI ? '{INVERT}' : g.pose > 0 ? '{RIGHT}' : '{LEFT}' }); }
  L.hints.sort((a, b) => a.s - b.s);
  L.obs.sort((a, b) => a.s - b.s);

  // ---- scenery is generated lazily, one 40 m strip at a time, so levels start instantly
  const cells = new Map();
  L.cell = i => {
    let c = cells.get(i);
    if (!c) {
      if (cells.size > 60) cells.delete(cells.keys().next().value);
      cells.set(i, c = makeCell(L, i));
    }
    return c;
  };
  L.CELL = CELL;
  return L;
}

/** Ground height; the vertex shader mirrors this formula. */
export function ground(L, x, s) {
  const a = Math.abs(x);
  if (a < 50) return 0;
  const h = 12 + 9 * Math.sin(x * .021 + s * .013) + 8 * Math.sin(s * .019 - x * .008) + 4 * Math.sin(s * .043 + x * .037);
  return Math.max(0, h) * smooth(50, 170, a) * smooth(14, 60, Math.abs(x - L.riverX(s)));
}

const WHITE = [1, 1, 1], ROOFS = [[.86, .34, .28], [.35, .5, .75], [.5, .38, .42], [.3, .58, .45]];
function makeCell(L, i) {
  const r = rng(L.seed * 31 + i * 1013), out = [], s0 = i * CELL;
  const add = (m, x, s, k = 1, yaw = 0, c = WHITE, y = ground(L, x, s)) => out.push({ m, x, y, s, k, c: Math.cos(yaw), n: Math.sin(yaw), t: c, lo: y < 1 });
  const dry = (x, s, m = 6) => Math.abs(x - L.riverX(s)) > L.riverW(s) + m;
  const airport = s0 >= -200 && s0 < RUNWAY_END + 40;

  if (airport) {
    if (s0 === 40) { add('ctower', 44, 70); add('shed', 62, 52, 1, -Math.PI / 2, [.9, .3, .3]); }
    if (s0 === 80) add('shed', 62, 92, 1, -Math.PI / 2, [.3, .5, .9]);
    if (s0 === 0) { add('shed', 60, 12, 1, -Math.PI / 2, [.95, .75, .2]); add('sock', -19, 34, 1, .5); add('stand', -38, 20, 1, Math.PI); }
    if (s0 === 40 || s0 === 80) add('stand', -38, s0 + 20, 1, Math.PI);
    if (s0 === 120) { add('sock', 20, 150, 1, .3); add('silo', 52, 140); }
    if (s0 === 160) add('house', -46, 180, 1, 1.5, ROOFS[1]);
  }
  const wood = r() < .45;
  for (const sd of [-1, 1]) {
    const k = wood ? 7 : 3;
    for (let j = 0; j < k; j++) {
      const x = sd * (airport ? 78 + r() * 130 : 40 + r() ** 1.5 * 170), s = s0 + r() * CELL;
      if (dry(x, s)) add(r() < .55 ? 'pine' : 'oak', x, s, .8 + r() * .7, r() * 1.2 - .6);
    }
    if (!airport) {
      const q = r(), x = sd * (44 + r() * 45), s = s0 + r() * CELL;
      if (dry(x, s, 14)) {
        if (q < .1) add('house', x, s, 1, (r() - .5) * 1.4, ROOFS[Math.floor(r() * 4)]);
        else if (q < .16) { add('silo', x, s); add('silo', x + sd * 7, s + 3, .85); }
        else if (q < .28) for (let j = 0; j < 4; j++) add('cow', x + r() * 16 - 8, s + r() * 18, 1, r() * 6.28);
      }
    }
  }
  if (!airport) { // knee-high clutter on the course itself: harmless, sells the speed
    const q = r(), x0 = (r() - .5) * 50;
    for (let j = 0; j < 4; j++) {
      const x = q < .35 ? x0 + j * 5 : (r() - .5) * 70, s = s0 + r() * CELL;
      if (dry(x, s, 3)) add(q < .35 ? 'bale' : q < .5 ? 'cow' : 'bush', x, s, .8 + r() * .5, q < .35 ? 0 : r() * 6.28);
    }
  }
  if (r() < .5) add(r() < .5 ? 'cloudA' : 'cloudB', (r() - .5) * 420, s0 + r() * CELL, .8 + r() * .8, 0, WHITE, 62 + r() * 60);
  return out;
}
