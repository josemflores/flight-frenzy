// Flight model, collisions, tricks and scoring. Pure logic: no DOM, no GL, so it can be
// driven by a bot in tests. Everything visible or audible goes out through this.fx(event, data).
import { BOUND_X, MIN_Y, MAX_Y, RUNWAY_END, clamp, lerp, smooth } from './level.js';

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const HALF_SPAN = 4.6, HALF_BODY = 1.1, HALF_LEN = 3.5; // forgiving hitbox
const CHAIN_TIME = 2.9, LOOP_R = 13;

export const TRICK_PTS = { roll: 250, dbl: 700, tpl: 1500, loop: 600, outside: 900, cork: 1800, near: 200, style: 150 };

export class Flight {
  constructor(level, plane, fx, { takeoff = false, hull = plane.hull } = {}) {
    this.L = level; this.p = plane; this.fx = fx;
    this.t = 0; this.phase = takeoff ? 'takeoff' : 'fly';
    this.x = 0; this.y = takeoff ? 1.75 : 15; this.s = takeoff ? 20 : 70;
    this.v = takeoff ? 0 : level.speed; this.vx = 0; this.vy = 0;
    this.cs = this.s;          // smooth "base" position the camera follows (loops orbit around it)
    this.roll = 0; this.pitch = 0; this.yaw = 0;
    this.ra = 0; this.rm = 0; this.rd = 0; this.rheld = 0; this.rn = 0; this.rq = 0; // roll machine
    this.loop = null;
    this.boost = .35; this.boosting = false;
    this.hull = hull; this.inv = 0;
    this.ri = 0; this.oi = 0; this.hi = 0;
    this.score = 0; this.base = 0; this.mult = 0; this.ct = 0; this.last = ''; this.used = {}; this.hold = 0; this.holdK = '';
    this.st = { hit: 0, perfect: 0, tricks: 0, best: 0, near: 0 };
    this.zone = false;
  }

  // ---- scoring -------------------------------------------------------------------------
  add(kind, name, pts, m = 1) {
    const seen = this.used[kind] = (this.used[kind] || 0) + 1;
    const ringish = kind === 'ring';
    if (!ringish) {
      pts *= (this.v / 50) / (1 + (seen - 1) * .3); // faster pays more, repeats pay less
      if (this.zone) pts *= 2;
      this.st.tricks++;
      if (kind === this.last) m = 0;                 // variety grows the multiplier
      this.last = kind;
      this.boost = Math.min(this.p.bst, this.boost + .16);
    }
    pts = Math.round(pts / 10) * 10;
    this.base += pts; this.mult += m; this.mult = Math.max(1, Math.min(30, this.mult)); this.ct = CHAIN_TIME;
    if (name) this.fx('trick', { name, pts, ringish });
  }
  bank() {
    if (!this.base) return;
    const p = Math.round(this.base) * this.mult;
    this.score += p; this.st.best = Math.max(this.st.best, p);
    this.fx('bank', { p, m: this.mult });
    this.dropChain();
  }
  dropChain() { this.base = 0; this.mult = 0; this.ct = 0; this.last = ''; this.used = {}; }

  // ---- main step -----------------------------------------------------------------------
  step(dt, inp) {
    this.t += dt;
    const { p, L } = this, ps = this.s;
    if (this.inv > 0) this.inv -= dt;

    if (this.phase === 'dead') return this.fall(dt);
    const auto = this.phase === 'done';
    const live = this.phase === 'fly';
    let ix = live ? clamp(inp.x, -1, 1) : 0, iy = live ? clamp(inp.y, -1, 1) : 0;

    // Speed and boost
    this.boosting = live && inp.boost && this.boost > 0;
    if (this.boosting) { this.boost = Math.max(0, this.boost - dt * .4); if (!this.boost) this.fx('boostOut'); }
    let tv = L.speed * (this.boosting ? 1.5 : 1);
    if (auto) tv = 30;
    if (this.phase === 'takeoff') { this.v += Math.min(24, 8 + this.t * 14) * dt * L.speed / 50; if (this.v > L.speed) this.v = L.speed; }
    else this.v += (tv - this.v) * (1 - Math.exp(-dt * (this.boosting ? 4 : 2)));

    if (live) this.stunts(dt, inp);

    // Steering. Knife edge trades lift for a narrow profile; rolling costs a little authority.
    const knife = Math.abs(Math.sin(this.ra)), auth = 1 - .3 * knife, k = 1 - Math.exp(-dt * p.agi);
    this.vx += (ix * p.hnd * auth - this.vx) * k;
    this.vy += (iy * p.hnd * .82 * auth - knife * 1.5 - this.vy) * k;

    if (this.phase === 'takeoff') {
      const c = smooth(95, 190, this.s);
      this.y += (lerp(1.75, 15, c) - this.y) * (1 - Math.exp(-dt * 5));
      this.vy = c > 0 && c < 1 ? 13 * Math.sin(c * Math.PI) : 0;
      if (this.s > 95 && !this.air) { this.air = 1; this.fx('airborne'); }
      if (this.s > 200) { this.phase = 'fly'; this.vy = 0; }
    } else if (auto) {
      this.vx += (-this.x * .5 - this.vx) * k; this.vy += ((20 - this.y) * .6 - this.vy) * k;
    }

    this.x += this.vx * dt;
    if (Math.abs(this.x) > BOUND_X) { this.x = clamp(this.x, -BOUND_X, BOUND_X); this.vx *= .5; }

    if (this.loop) this.flyLoop(dt);
    else {
      this.s += this.v * dt; this.cs = this.s;
      if (this.phase !== 'takeoff') this.y += this.vy * dt;
      if (this.y < MIN_Y && this.phase !== 'takeoff') { this.y = MIN_Y; if (this.vy < -6) this.fx('scrape'); this.vy = Math.max(0, this.vy); }
      if (this.y > MAX_Y) { this.y = MAX_Y; this.vy = Math.min(0, this.vy); }
      this.pitch += (clamp(this.vy / 45, -.6, .6) - this.pitch) * (1 - Math.exp(-dt * 10));
    }
    this.yaw = this.vx / 62;
    this.roll = clamp(this.vx / p.hnd, -1.2, 1.2) * .78 * Math.cos(this.ra) + this.ra;

    if (live) { this.rings(ps); this.hazards(); this.passive(dt); }
    this.hintsAt();
    if (live && this.cs > L.length) { this.endHold(); this.bank(); this.phase = 'done'; this.fx('finish'); }
  }

  // ---- tricks --------------------------------------------------------------------------
  // Roll machine (rm): 0 level, 1 rolling into a hold, 2 holding, 3 returning, 4 committed 360.
  // A tap on roll does a full barrel roll; holding stops at 90 degrees (knife edge) or 180 (inverted).
  stunts(dt, inp) {
    const w = this.p.rr, held = inp.roll || (inp.inv ? 2 : 0); // -1, +1, or 2 = inverted
    if (this.rm === 0 && held) { this.rm = 1; this.rd = held === 2 ? 1 : held; this.rk = held; this.rheld = 0; this.rn = 0; this.fx('roll'); }
    else if (this.rm === 4 && held && held !== 2 && !this.prevHeld && Math.sign(held) === this.rd) this.rq = 1;
    this.prevHeld = held;
    const goal = this.rk === 2 ? Math.PI : HALF;
    if (this.rm === 1) {
      this.rheld += dt;
      this.ra += this.rd * Math.min(w * dt, Math.max(0, goal - Math.abs(this.ra)));
      if (held !== this.rk) { this.rm = this.rk === 2 ? 3 : 4; if (this.rm === 4) this.vx += this.rd * 5; }
      else if (Math.abs(this.ra) >= goal - .001 && this.rheld > .21) this.rm = 2;
    } else if (this.rm === 2) {
      if (held !== this.rk) this.rm = 3;
    } else if (this.rm === 3) {
      this.ra -= Math.sign(this.ra) * Math.min(w * .7 * dt, Math.abs(this.ra));
      if (Math.abs(this.ra) < .001) { this.ra = 0; this.rm = 0; }
    } else if (this.rm === 4) {
      this.ra += this.rd * w * dt;
      if (Math.abs(this.ra) >= TAU) {
        this.rn++;
        if (this.loop) this.loop.rolls++;
        if (this.rq) { this.ra -= this.rd * TAU; this.rq = 0; this.fx('roll'); }
        else {
          this.ra = 0; this.rm = 0;
          if (this.rn === 1) this.add('roll', 'BARREL ROLL', TRICK_PTS.roll);
          else if (this.rn === 2) this.add('dbl', 'DOUBLE ROLL', TRICK_PTS.dbl);
          else this.add('tpl', this.rn > 3 ? this.rn + 'X ROLL' : 'TRIPLE ROLL', TRICK_PTS.tpl * (this.rn - 2));
        }
      }
    }
    if (inp.loop && !this.loop) {
      const dir = inp.y < -.5 && this.y > LOOP_R * 2 + 5 ? -1 : 1;
      this.loop = { a: 0, d: dir, y: this.y, s: this.s, rolls: 0, T: clamp(1.32 - (this.p.agi - 5) * .06, .95, 1.32) * 50 / Math.max(50, this.v * .8) };
      this.fx('loop');
    }
  }
  flyLoop(dt) {
    const o = this.loop;
    o.a += dt / o.T * TAU;
    o.y = clamp(o.y + this.vy * dt * .35, MIN_Y, MAX_Y);
    o.s += this.v * dt * .5;
    const a = Math.min(o.a, TAU);
    this.y = o.y + o.d * LOOP_R * (1 - Math.cos(a));
    this.s = o.s + LOOP_R * Math.sin(a);
    this.cs = o.s;
    this.pitch = o.d * a;
    if (o.a >= TAU) {
      this.loop = null; this.pitch = 0; this.s = o.s;
      if (o.rolls) this.add('cork', 'CORKSCREW LOOP', TRICK_PTS.cork);
      else if (o.d < 0) this.add('outside', 'OUTSIDE LOOP', TRICK_PTS.outside);
      else this.add('loop', 'LOOP', TRICK_PTS.loop);
    }
  }
  // Held stunts drip points into the chain and add to the multiplier when released.
  passive(dt) {
    const k = this.rm === 2 ? (this.rk === 2 ? 'INVERTED' : 'KNIFE EDGE') : !this.loop && this.y < 5.6 && this.rm === 0 ? 'LOW PASS' : '';
    if (k !== this.holdK) { this.endHold(); this.holdK = k; }
    if (k) {
      this.hold += dt;
      if (this.hold > .3) {
        this.holdP = (this.holdP || 0) + dt * (k === 'LOW PASS' ? 160 : 260) * (this.v / 50) * (this.zone ? 2 : 1) / (1 + this.hold * .35);
        if (this.base) this.ct = Math.max(this.ct, 1.2);
      }
    }
    const z = this.L.zones.some(z => this.cs > z.a && this.cs < z.b);
    if (z !== this.zone) { this.zone = z; this.fx('zone', z); }
    if (this.base && !this.loop && this.rm !== 4 && (this.ct -= dt) <= 0) this.bank();
  }
  endHold() {
    if (this.holdK && this.hold > .5 && this.holdP > 20) {
      const pts = Math.round(this.holdP / 10) * 10, long = this.hold > 1.6;
      this.st.tricks++;
      this.base += pts; if (this.last !== this.holdK) this.mult++; this.mult = clamp(this.mult, 1, 30); this.last = this.holdK; this.ct = CHAIN_TIME;
      this.boost = Math.min(this.p.bst, this.boost + (long ? .2 : .1));
      this.fx('trick', { name: (long ? 'LONG ' : '') + this.holdK, pts });
    }
    this.hold = 0; this.holdP = 0; this.holdK = '';
  }

  // ---- course --------------------------------------------------------------------------
  rx(g) { return g.x + (g.ax ? g.ax * Math.sin(this.t * g.w + g.ph) : 0); }
  ry(g) { return g.y + (g.ay ? g.ay * Math.sin(this.t * g.w + g.ph) : 0); }
  rings() {
    const R = this.L.rings;
    while (this.ri < R.length && R[this.ri].s <= this.s) {
      const g = R[this.ri++], d = Math.hypot(this.x - this.rx(g), this.y - this.ry(g));
      if (d < g.r + .8) {
        g.st = 1; this.st.hit++;
        const perfect = d < g.r * .36;
        if (perfect) this.st.perfect++;
        this.add('ring', '', perfect ? 200 : 100);
        this.boost = Math.min(this.p.bst, this.boost + (g.k === 3 ? .45 : .07));
        this.fx('ring', { g, perfect, m: this.mult });
        if (this.loop || this.rm === 4 || this.rm === 2) this.add('style', g.k === 1 && this.rm === 2 ? 'KNIFE RING' : 'STYLE RING', TRICK_PTS.style);
      } else { g.st = 2; this.fx('miss', g); this.bank(); }
    }
  }
  ox(o) { return o.x + (o.ax ? o.ax * Math.sin(this.t * o.w + o.ph) : 0); }
  oy(o) { return o.y + (o.ay ? o.ay * Math.sin(this.t * .8 + o.ph) : 0); }

  /** Gap in metres between the plane's box and an obstacle (<= 0 means contact). */
  gap(o) {
    const sr = Math.abs(Math.sin(this.roll)), cr = Math.abs(Math.cos(this.roll));
    const ex = HALF_SPAN * cr + HALF_BODY * sr, ey = HALF_SPAN * sr + HALF_BODY * cr;
    const x = this.ox(o), y = this.oy(o), dx = Math.abs(this.x - x), dy = Math.abs(this.y - y);
    const box = (hw, y0, y1) => Math.max(dx - hw - ex, y0 - this.y - ey, this.y - ey - y1);
    const oval = (rx, ry) => {
      const nx = Math.max(0, dx - ex) / rx, ny = Math.max(0, dy - ey) / ry, l = Math.hypot(nx, ny);
      return (l - 1) * Math.min(rx, ry);
    };
    switch (o.k) {
      case 'pylon': return box(1.6, 0, 25);
      case 'pine': return box(1.8, 0, 11);
      case 'mast': return box(1.5, 0, 39);
      case 'balloon': return Math.min(oval(7, 7.4), box(1.6, y - 14.5, y - 7));
      case 'blimp': return oval(7, 7);
      case 'barn': {
        const roof = 18.5 - dx * .42;
        if (dx > 14.6 + ex || this.y - ey > roof) return Math.max(dx - 14.6 - ex, this.y - ey - roof);
        return Math.min(8.4 - dx - ex, 12.4 - this.y - ey); // inside the opening?
      }
      case 'mill': {
        let g = box(3.6, 0, 22.5);
        const hy = this.y - 20, r = Math.hypot(dx, hy);
        if (r < 11.4) { // spinning blades: safe between them if you time it
          const a = Math.atan2(hy, this.x - x) - (this.t * o.w + o.ph), m = Math.abs(((a % HALF) + HALF * 1.5) % HALF - HALF / 2);
          g = Math.min(g, Math.min(m, HALF - m) * r - 1.6);
        } else g = Math.min(g, r - 11.4);
        return g;
      }
    }
    return 99;
  }
  hazards() {
    const O = this.L.obs, DS = { balloon: 4, blimp: 5, barn: 10, mill: .8 };
    for (let i = this.oi; i < O.length; i++) {
      const o = O[i], ds = (DS[o.k] || 1.2) + HALF_LEN;
      if (o.s - ds > this.s) break;
      if (o.s + ds < this.s) {
        if (i === this.oi && !this.loop) this.oi++;
        if (!o.done) {
          o.done = 1;
          if (!o.hit && o.near < 2.4) {
            this.st.near++;
            this.add('near', o.k === 'barn' ? 'BARNSTORMER' : o.gate ? 'THREADED IT' : o.near < 1 ? 'CLOSE SHAVE' : 'NEAR MISS', TRICK_PTS.near * (o.k === 'barn' ? 3 : o.near < 1 ? 1.75 : 1));
          }
        }
        continue;
      }
      const g = this.gap(o);
      if (g < o.near) o.near = g;
      if (g <= 0 && !o.hit) { o.hit = 1; if (this.inv <= 0) this.crash(o); }
    }
  }
  crash(o) {
    this.hull--; this.inv = 1.8;
    const lost = Math.round(this.base) * this.mult;
    this.dropChain(); this.hold = 0; this.holdK = ''; this.holdP = 0;
    this.v *= .55;
    const side = Math.sign(this.x - this.ox(o)) || 1;
    if (o.k !== 'barn') this.vx = side * 16;
    this.fx('crash', { lost, dead: this.hull <= 0 });
    if (this.hull <= 0) { this.phase = 'dead'; this.dt0 = 0; this.vy = 9; this.spin = side * 7; }
  }
  fall(dt) {
    this.dt0 += dt; this.vy -= 26 * dt; this.v *= Math.exp(-dt * .9);
    if (this.loop) { this.loop = null; this.pitch = Math.atan2(Math.sin(this.pitch), Math.cos(this.pitch)); }
    this.x = clamp(this.x + this.vx * dt, -BOUND_X, BOUND_X); this.s += this.v * dt; this.cs = this.s; this.y += this.vy * dt;
    this.roll += this.spin * dt; this.pitch += (clamp(this.vy / 30, -1.1, .5) - this.pitch) * dt * 4;
    if (this.y < 1.6) {
      this.y = 1.6;
      if (this.vy < -7) { this.fx('boom'); this.vy *= -.35; this.spin *= .5; } else { this.vy = 0; this.spin *= Math.exp(-dt * 6); this.v *= Math.exp(-dt * 2); }
    }
  }
  hintsAt() {
    const H = this.L.hints;
    if (this.hi < H.length && this.cs > H[this.hi].s - 20) this.fx('hint', H[this.hi++].t);
  }
}

/** Medal line: scales with how many rings the course has. */
export function medals(L) {
  const k = L.rings.length;
  const gold = Math.round(100 * k * k * .6 * (1 + L.d * .5) / 500) * 500;
  return [Math.round(gold * .22 / 100) * 100, Math.round(gold * .5 / 100) * 100, gold];
}
