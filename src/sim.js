// Flight model, trick spotting, collisions and scoring. Pure logic: no DOM, no GL, so a bot can
// fly it in tests. Everything visible or audible goes out through this.fx(event, data).
//
// Pitch, yaw and roll are three separate controls: each key turns the plane about one of its own axes
// and does nothing else. There are no canned manoeuvres: tricks are recognised afterwards from what the
// aircraft really did (see `spot`).
import { clamp, lerp, smooth, ground } from './level.js';
import { basis, rollBy, pitchBy, yawBy, square } from './attitude.js';

const TAU = Math.PI * 2;
const G = 14;                 // gravity, m/s2, a little heavy so energy matters
const STALL = 19;             // m/s
const WHEELS = 1.75;          // ground clearance when standing
const HALF_SPAN = 4.6, HALF_BODY = 1.1, HALF_LEN = 2.6;
const CORE = 1.7;             // half width of the part that really hurts to hit; outside it is a wingtip clip
const STEEP = -.66;           // dive angle (sine) from which the ground is a crash, not a bounce
export const CHAIN_TIME = 4.5;
const LOST_X = 90, LOST_Y = 150, LOST_TIME = 7;

export const TRICK_PTS = {
  roll: 250, barrel: 400, dbl: 600, tpl: 1100, loop: 800, outside: 1500, cork: 2200,
  immel: 600, split: 600, touch: 500, near: 200, style: 150,
};
// Scenery is solid too: [radius, height] in metres.
const SOLID = { pine: [2, 10.5], oak: [3, 8.5], house: [5, 9], silo: [3, 15], ctower: [4.2, 20], shed: [12.5, 12], stand: [7, 7] };

export class Flight {
  constructor(level, plane, fx, { takeoff = false, hull = plane.hull } = {}) {
    this.L = level; this.p = plane; this.fx = fx;
    this.t = 0; this.phase = 'fly';            // fly | dead | done
    this.x = 0; this.y = takeoff ? WHEELS : 15; this.s = takeoff ? 20 : 70;
    this.B = basis(0, 0, 0, new Float64Array(9));
    this.d = [0, 0, 1];                         // direction of travel; chases the nose
    this.v = takeoff ? 0 : level.speed; this.w = 0; // airspeed, extra sink
    this.cp = this.cy = this.cr = 0;            // control deflection: pitch, yaw, roll
    this.P = this.Q = this.Y = 0;               // current roll, pitch and yaw rate
    this.skim = 0; this.bumpT = 0;              // bouncing off the ground; time since the last scrape
    this.grounded = takeoff; this.gt = 0; this.rolling = takeoff;
    this.rec = 0; this.lost = 0; this.stall = false;
    this.boost = .35; this.boosting = false;
    this.hull = hull; this.inv = 0;
    this.ri = 0; this.hi = 0; this.far = this.s;
    this.score = 0; this.base = 0; this.mult = 0; this.ct = 0; this.last = ''; this.used = {};
    this.st = { hit: 0, perfect: 0, tricks: 0, best: 0, near: 0 };
    this.zone = false;
    this.resetSpotter();
  }
  get level() { return Math.max(.001, Math.hypot(this.B[6], this.B[8])); } // 1 = nose on the horizon
  get cosBank() { return clamp(this.B[4] / this.level, -1, 1); }
  get sinBank() { return clamp(-this.B[1] / this.level, -1, 1); }          // + = right wing down
  floor(x = this.x, s = this.s) { return ground(this.L, x, s); }

  // ---- scoring -------------------------------------------------------------------------
  // Rings and tricks build one chain. Only running out of time without completing anything ends
  // it, and the clock stands still while a trick is in progress. Crashing burns it.
  add(kind, name, pts, m = 1) {
    const seen = this.used[kind] = (this.used[kind] || 0) + 1;
    const ring = kind === 'ring';
    if (!ring) {
      pts *= clamp(this.L.speed / 50, 1, 2.5) * (this.boosting ? 1.25 : 1) / (1 + (seen - 1) * .2);
      if (this.zone) pts *= 2;
      this.st.tricks++;
      if (kind === this.last) m = 0; // variety grows the multiplier
      this.last = kind;
      this.boost = Math.min(this.p.bst, this.boost + .2);
    }
    pts = Math.round(pts / 10) * 10;
    this.base += pts; this.mult = clamp(this.mult + m, 1, 30);
    this.ct = CHAIN_TIME; this.busyT = 0;
    if (name) this.fx('trick', { name, pts });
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
    if (this.inv > 0) this.inv -= dt;
    if (this.phase === 'dead') return this.fall(dt);
    const { L } = this, ps = this.s, px = this.x, py = this.y;
    const live = this.phase === 'fly' && this.rec <= 0;

    // Keys are on/off, control surfaces are not: a tap is a nudge, holding builds to full deflection.
    const ease = (c, q) => { const w = live ? clamp(inp[q] || 0, -1, 1) : 0; return c + (w - c) * (1 - Math.exp(-dt * (Math.abs(w) > Math.abs(c) || w * c < 0 ? 8 : 14))); };
    this.cp = ease(this.cp, 'pitch'); this.cy = ease(this.cy, 'yaw'); this.cr = ease(this.cr, 'roll');
    this.bumpT -= dt;

    this.boosting = live && inp.boost && this.boost > 0;
    if (this.boosting) { this.boost = Math.max(0, this.boost - dt * .3); if (!this.boost) this.fx('boostOut'); }
    this.braking = live && !!inp.brake && !this.boosting;

    if (this.rec > 0 || this.phase === 'done') this.autopilot(dt);
    else if (this.grounded) this.taxi(dt);
    else this.fly(dt, inp);

    if (this.phase === 'fly') {
      if (!this.grounded && this.rec <= 0) this.touch();
      if (this.phase !== 'fly') return;
      this.rings(px, py, ps); this.hazards();
      if (this.phase !== 'fly') return;
      if (this.rec <= 0) this.spot(dt);
      this.course(dt);
      this.clock(dt);
    }
    if (this.s > this.far) this.far = this.s;
    const H = L.hints;
    if (this.hi < H.length && this.s > H[this.hi].s - 20) this.fx('hint', H[this.hi++].t);
    if (this.phase === 'fly' && this.s > L.length) { this.endHold(); this.bank(); this.phase = 'done'; this.fx('finish'); }
  }

  /** Airborne: each control turns the nose about its own axis, and the flight path follows the nose. */
  fly(dt, inp) {
    const { B, d, p, L } = this, V = L.speed, h = this.level, cb = this.cosBank, sb = this.sinBank;
    const bite = clamp(this.v / (V * .72), .3, 1.1);        // slow air = softer controls
    const fast = Math.pow(V / 50, .4);                      // later levels fly faster, keep loops loop-sized
    const stall = this.v < STALL;
    if (stall && !this.stall) this.fx('stall');
    this.stall = stall;

    let P = this.cr * p.rr * Math.min(1, bite * 1.1);
    let Q = this.cp * p.pr * bite * fast * (this.cp < 0 ? .85 : 1) * (this.braking ? 1.15 : 1);
    let Y = this.cy * p.yr * bite * fast;
    const pull = Q;
    // Friction at the end of a full roll: the wings drag as they come round to level, and if you let go
    // anywhere near it they catch there. Otherwise nearly level wings settle, and past that they stay put.
    const bank = Math.atan2(sb, cb), turned = Math.abs(this.roll) > 4.4;
    if (turned) { const cap = lerp(p.rr, 1.3, smooth(.8, .97, cb)); P = clamp(P, -cap, cap); }
    if (!inp.roll && turned && cb > .1) P = lerp(-bank * 7, P, Math.min(1, Math.abs(this.cr) * 1.5));
    else if (Math.abs(this.cr) < .08 && cb > .6) P -= sb * p.stab;
    if (Math.abs(this.cp) < .08 && cb > .6 && Math.abs(B[7]) < .3) Q -= B[7] * .8;
    // Gravity only nags a little when the wings are not holding you up; a stall drops the nose for real.
    const drop = (G / Math.max(this.v, 15)) * (.1 * (1 - cb) * h + (stall ? 1.5 : 0));
    Q -= drop * B[4]; Y -= drop * B[1];

    rollBy(B, P * dt); pitchBy(B, Q * dt); yawBy(B, Y * dt);
    if (this.skim > 0) { this.skim -= dt; if (B[7] < .16) B[7] += (.16 - B[7]) * (1 - Math.exp(-dt * 10)); }
    square(B);
    this.P = P; this.Q = Q; this.Y = Y; this.pull = pull;

    const grip = 1 - Math.exp(-dt * (stall ? 1.6 : 7));
    for (let i = 0; i < 3; i++) d[i] += (B[6 + i] - d[i]) * grip;
    const l = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= l; d[1] /= l; d[2] /= l;

    const tv = V * (this.boosting ? 1.45 : this.braking ? .55 : 1);
    this.v += ((tv - this.v) * (this.boosting || this.braking ? .85 : .6) - G * d[1] - Math.abs(pull) * this.v * .045) * dt;
    this.v = clamp(this.v, 9, V * 2);
    const sink = -h * (1 - cb) - (stall ? 6 : 0);
    this.w += (sink - this.w) * (1 - Math.exp(-dt * 3));
    this.move(dt);
  }
  move(dt) { this.x += this.d[0] * this.v * dt; this.y += (this.d[1] * this.v + this.w) * dt; this.s += this.d[2] * this.v * dt; }

  /** Wheels on the grass: used for take-off and for touch-and-goes. */
  taxi(dt) {
    const { B, d, L } = this, V = L.speed;
    this.gt += dt;
    if (this.rolling) this.v = Math.min(V, this.v + Math.min(17, 5 + this.gt * 9) * dt);
    else this.v += ((this.boosting ? V * 1.3 : V * .9) - this.v) * .4 * dt;
    let yaw = Math.atan2(B[6], B[8]); yaw = clamp(yaw + this.cy * .7 * dt, -.6, .6);
    const rotate = V * .62, ready = this.v > rotate;
    if (ready && this.rolling && !this.told) { this.told = 1; this.fx('rotate'); }
    basis(yaw, ready ? Math.max(0, this.cp) * .16 : 0, 0, B);
    d[0] = B[6]; d[1] = 0; d[2] = B[8]; this.w = 0; this.P = this.Q = this.Y = 0;
    this.move(dt);
    this.y = this.floor() + WHEELS;
    if (this.wet()) { this.grounded = false; this.scrape('water'); return; }
    if (ready && this.cp > .4 && this.gt > .25) {
      this.grounded = false; basis(yaw, .15, 0, B); d[1] = .15; this.y += .1;
      if (this.rolling) this.fx('airborne'); else this.add('touch', 'TOUCH AND GO', TRICK_PTS.touch);
      this.rolling = false;
    }
  }
  wet() { const { L } = this; return Math.abs(this.x - L.riverX(this.s)) < L.riverW(this.s) - 1; }
  /** Met the ground: a landing, a bounce, or (only when diving steeply into it) a crash. */
  touch() {
    const { B, d } = this, g = this.floor(), cb = this.cosBank;
    const low = cb > .5 ? WHEELS : 1 + HALF_SPAN * Math.abs(B[1]);
    if (this.y - low > g) return;
    const wet = this.wet(), k = wet ? 'water' : 'ground';
    if (cb > .86 && d[1] * this.v + this.w > -11 && B[7] > -.24 && B[7] < .5 && g < .6 && !wet && this.skim <= 0) {
      this.grounded = true; this.gt = 0; this.resetSpotter(); this.fx('touch');
    } else if (d[1] < STEEP) this.crash({ k });
    else { this.y = g + low; this.scrape(k); }
  }
  /** A glancing hit: sparks and lost speed, but no damage and the chain lives on. */
  scrape(k) {
    const { d } = this;
    if (k === 'ground' || k === 'water') { this.skim = .45; d[1] = Math.max(d[1], .02); this.w = 0; }
    if (this.bumpT > 0) return;
    this.bumpT = .5; this.v *= .88;
    this.fx('scrape', k);
  }

  /** Rights the plane after a hit and flies it away after the finish line. */
  autopilot(dt) {
    const { B, d, L } = this, done = this.phase === 'done';
    if (!done) this.rec -= dt;
    this.grounded = false;
    const hx = done ? 0 : clamp(this.x, -18, 18), hy = (done ? 22 : 17) + this.floor();
    basis(clamp((hx - this.x) * .03, -.6, .6), clamp((hy - this.y) * .03, -.3, .4), 0, T);
    const k = 1 - Math.exp(-dt * (done ? 2.2 : 6));
    if (B[6] * T[6] + B[7] * T[7] + B[8] * T[8] < -.8) yawBy(B, dt * 4); // facing dead backwards: pick a side
    for (let i = 0; i < 9; i++) B[i] += (T[i] - B[i]) * k;
    square(B);
    for (let i = 0; i < 3; i++) d[i] += (B[6 + i] - d[i]) * k;
    this.v += ((done ? 30 : L.speed * .8) - this.v) * (1 - Math.exp(-dt * 2)); this.w = 0; this.P = this.Q = this.Y = 0;
    this.move(dt);
    const min = this.floor() + 3; if (this.y < min) this.y = min;
    if (this.rec <= 0 && !done) this.resetSpotter();
  }

  // ---- trick spotting ------------------------------------------------------------------
  resetSpotter() {
    this.roll = 0; this.rollN = 0; this.steady = 0; this.r0 = null;       // net roll about the nose
    this.gate = 0; this.steps = 0; this.gateT = 0; this.pitched = 0; this.loopRolls = 0; // loop quadrants
    this.hold = 0; this.holdK = ''; this.holdP = 0; this.gap0 = 0;
    this.busyT = 0; this.busy = false; this.prog = null;
  }
  /**
   * Rolls: add up real roll rate until it makes a full turn. Rolling back undoes it.
   * Loops: the attitude sphere is split in four gates (level, nose up, on its back, nose down).
   * Passing them in order while pulling is an inside loop, while pushing an outside one;
   * swapping top for bottom by rolling half way gives the Immelmann and the split-S.
   */
  spot(dt) {
    if (this.grounded) return;
    const { B, d } = this, fy = B[7], uy = B[4], cb = this.cosBank;

    if (!this.r0 || Math.abs(this.roll) < .35) { this.r0 = [d[0], d[1], d[2]]; this.wide = 1; } // measured from where the roll starts
    this.roll += this.P * dt;
    const c = d[0] * this.r0[0] + d[1] * this.r0[1] + d[2] * this.r0[2];
    if (c < this.wide) this.wide = c;                      // how far the path strayed: aileron or barrel?
    if (Math.abs(this.P) < .5 && cb > .85 && Math.abs(fy) < .8) {
      if ((this.steady += dt) > .22) { this.roll = 0; this.rollN = 0; this.r0 = null; this.wide = 1; }
    } else this.steady = 0;
    if (Math.abs(this.roll) > (this.rollN + 1) * TAU - .3) {
      const n = ++this.rollN;
      if (this.steps) this.loopRolls++;
      if (n === 1) this.wide < .93 ? this.add('barrel', 'BARREL ROLL', TRICK_PTS.barrel) : this.add('roll', 'AILERON ROLL', TRICK_PTS.roll);
      else if (n === 2) this.add('dbl', 'DOUBLE ROLL', TRICK_PTS.dbl);
      else this.add('tpl', n === 3 ? 'TRIPLE ROLL' : n + 'X ROLL', TRICK_PTS.tpl);
      this.wide = 1; this.r0 = null;
    }

    this.pitched += this.Q * dt; this.gateT += dt;
    let g = this.gate;
    if (fy > .72) g = 1; else if (fy < -.72) g = 3;
    else if (uy > .4 && (this.gate !== 3 || fy > -.3) && (this.gate !== 1 || fy < .6)) g = 0;
    else if (uy < -.4) g = 2;
    if (g !== this.gate) {
      const step = (g - this.gate + 4) % 4, dir = step === 1 ? 1 : step === 3 ? -1 : 0;
      if (dir && this.pitched * dir > .45) {
        if (this.steps * dir < 0) { this.steps = 0; this.loopRolls = 0; }
        this.steps += dir;
        if (this.steps === 4 || this.steps === -4) {
          const out = this.steps < 0;
          if (this.loopRolls) this.add('cork', 'CORKSCREW LOOP', TRICK_PTS.cork);
          else if (out) this.add('outside', 'OUTSIDE LOOP', TRICK_PTS.outside);
          else this.add('loop', 'LOOP', TRICK_PTS.loop);
          this.steps = 0; this.loopRolls = 0;
        } else if (this.steps === 2 && g === 0 && this.flipped) { this.add('split', 'SPLIT-S', TRICK_PTS.split); this.steps = 0; }
      } else {
        if (this.gate === 2 && g === 0 && this.steps === 2) this.add('immel', 'IMMELMANN', TRICK_PTS.immel);
        this.steps = 0; this.loopRolls = 0; this.flipped = g === 2; // got onto its back by rolling
      }
      if (g === 0) this.flipped = false;
      this.gate = g; this.gateT = 0; this.pitched = 0;
    } else if (this.gateT > 4 && this.steps) { this.steps = 0; this.loopRolls = 0; }

    this.holds(dt, cb, fy);

    // Something in the works? Then the chain clock waits for it (but not forever).
    const rolling = Math.abs(this.roll) > .9 && Math.abs(this.P) > .7, looping = this.steps !== 0 || this.gate === 1 || this.gate === 3 || (Math.abs(fy) > .4 && Math.abs(this.Q) > .6);
    this.busy = rolling || looping || this.hold > .35;
    if (this.busy) this.busyT += dt; else this.busyT = Math.max(0, this.busyT - dt);
    const arc = this.steps ? (Math.abs(this.steps) + clamp(Math.abs(this.pitched) / 1.57, 0, .95)) / 4 : 0;
    this.prog = arc > .2 ? ['LOOP', arc] : rolling ? ['ROLL', (Math.abs(this.roll) % TAU) / TAU] : null;
  }
  /** Held attitudes drip points while you keep them up. */
  holds(dt, cb, fy) {
    const alt = this.y - WHEELS - this.floor();
    const still = Math.abs(fy) < .5 && Math.abs(this.P) < 1.6, posed = still && Math.abs(this.Q) < .8; // holding a pose, not passing through it
    const k = posed && cb < -.8 ? 'INVERTED' : posed && Math.abs(this.sinBank) > .9 ? 'KNIFE EDGE' : still && alt < 5 && cb > .6 ? 'LOW PASS' : '';
    if (k !== this.holdK) {
      if (this.holdK && !k && (this.gap0 += dt) < .15) return; // brief wobble is fine
      this.endHold(); this.holdK = k;
    }
    this.gap0 = 0;
    if (!k) return;
    this.hold += dt;
    if (this.hold > .3) this.holdP += dt * (k === 'LOW PASS' ? 170 : 300) * clamp(this.L.speed / 50, 1, 2.5) * (this.zone ? 2 : 1) / (1 + this.hold * .3);
  }
  endHold() {
    if (this.holdK && this.hold > .7) {
      const pts = Math.round(this.holdP / 10) * 10, long = this.hold > 2;
      this.st.tricks++;
      this.base += pts; this.mult = clamp(this.mult + (this.last !== this.holdK ? 1 : 0), 1, 30); this.last = this.holdK; this.ct = CHAIN_TIME; this.busyT = 0;
      this.boost = Math.min(this.p.bst, this.boost + (long ? .25 : .12));
      this.fx('trick', { name: (long ? 'LONG ' : '') + this.holdK, pts });
    }
    this.hold = 0; this.holdP = 0; this.holdK = '';
  }
  clock(dt) {
    const z = this.L.zones.some(z => this.s > z.a && this.s < z.b);
    if (z !== this.zone) { this.zone = z; this.fx('zone', z); }
    if (!this.base || (this.busy && this.busyT < 8)) return;
    if ((this.ct -= dt) <= 0) this.bank();
  }

  // ---- course --------------------------------------------------------------------------
  rx(g) { return g.x + (g.ax ? g.ax * Math.sin(this.t * g.w + g.ph) : 0); }
  ry(g) { return g.y + (g.ay ? g.ay * Math.sin(this.t * g.w + g.ph) : 0); }
  rings(px, py, ps) {
    const R = this.L.rings;
    for (let i = this.ri; i < R.length && R[i].s < this.s + 12; i++) {
      const g = R[i];
      if (g.st) continue;
      if ((ps < g.s) !== (this.s < g.s)) { // crossed its plane, in either direction
        const f = (g.s - ps) / (this.s - ps || 1), d = Math.hypot(lerp(px, this.x, f) - this.rx(g), lerp(py, this.y, f) - this.ry(g));
        if (d < g.r + .4) {
          g.st = 1; this.st.hit++;
          const perfect = d < g.r * .33;
          if (perfect) this.st.perfect++;
          this.boost = Math.min(this.p.bst, this.boost + (g.k === 3 ? .45 : .07));
          this.add('ring', '', perfect ? 200 : 100);
          this.fx('ring', { g, perfect, m: this.mult });
          if (this.busy) this.add('style', Math.abs(this.sinBank) > .85 ? 'KNIFE RING' : 'STYLE RING', TRICK_PTS.style);
        }
      }
      // A ring is only gone once it is well behind: loop back round and you can still have it.
      if (!g.st && this.far > g.s + 60 && this.s > g.s + 40) { g.st = 2; this.fx('miss', g); }
    }
    while (this.ri < R.length && R[this.ri].st) this.ri++;
  }
  ox(o) { return o.x + (o.ax ? o.ax * Math.sin(this.t * o.w + o.ph) : 0); }
  oy(o) { return o.y + (o.ay ? o.ay * Math.sin(this.t * .8 + o.ph) : 0); }

  /** Gap in metres between the plane's box and an obstacle (<= 0 means contact). */
  gap(o, ex, ey) {
    const x = this.ox(o), y = this.oy(o), dx = Math.abs(this.x - x), dy = Math.abs(this.y - y);
    const box = (hw, y0, y1) => Math.max(dx - hw - ex, y0 - this.y - ey, this.y - ey - y1);
    const oval = (rx, ry) => (Math.hypot(Math.max(0, dx - ex) / rx, Math.max(0, dy - ey) / ry) - 1) * Math.min(rx, ry);
    switch (o.k) {
      case 'pylon': return box(1.6, 0, 25);
      case 'pine': return box(1.8, 0, 11);
      case 'mast': return box(1.5, 0, 39);
      case 'balloon': return Math.min(oval(7, 7.4), box(1.6, y - 14.5, y - 7));
      case 'blimp': return oval(7, 7);
      case 'barn': { // drawn 1.25x, hollow through the middle
        const roof = 23 - dx * .42;
        if (dx > 18.2 + ex || this.y - ey > roof) return Math.max(dx - 18.2 - ex, this.y - ey - roof);
        return Math.min(10.6 - dx - ex, 15.4 - this.y - ey);
      }
      case 'mill': {
        let g = box(3.6, 0, 22.5);
        const hy = this.y - 20, r = Math.hypot(dx, hy);
        if (r < 11.4) { // spinning blades: safe between them if you time it
          const q = Math.PI / 2, a = Math.atan2(hy, this.x - x) - (this.t * o.w + o.ph), m = Math.abs(((a % q) + q * 1.5) % q - q / 2);
          g = Math.min(g, Math.min(m, q - m) * r - 1.6);
        } else g = Math.min(g, r - 11.4);
        return g;
      }
    }
    return 99;
  }
  hazards() {
    const { B, L } = this, DS = { balloon: 4, blimp: 5, barn: 12.5, mill: .8 };
    // Project the oriented wings, body and fuselage on the course axes: knife edge really is narrow.
    const ext = (i, span) => span * Math.abs(B[i]) + HALF_BODY * Math.abs(B[3 + i]) + HALF_LEN * Math.abs(B[6 + i]);
    const ex = ext(0, HALF_SPAN), ey = ext(1, HALF_SPAN), es = ext(2, HALF_SPAN), cx = ext(0, CORE), cy = ext(1, CORE);
    for (const o of L.obs) {
      const ds = (DS[o.k] || 1.2) + es;
      if (Math.abs(o.s - this.s) > ds) {
        if (o.in) { // just left it behind
          o.in = 0;
          if (!o.hit && o.near < (o.gate ? 6 : 2.4) && this.rec <= 0) {
            this.st.near++;
            this.add('near', o.k === 'barn' ? 'BARNSTORMER' : o.gate ? 'THREADED IT' : o.near < 1 ? 'CLOSE SHAVE' : 'NEAR MISS', TRICK_PTS.near * (o.k === 'barn' ? 3 : o.near < 1 ? 1.75 : 1));
          }
          o.near = 99;
        }
        continue;
      }
      o.in = 1;
      const g = this.gap(o, ex, ey);
      if (g < o.near) o.near = g;
      if (g > 0 || this.inv > 0) continue;
      if (this.gap(o, cx, cy) <= 0) { if (o.hit < 2) { o.hit = 2; return this.crash(o); } }
      else if (!o.hit) { o.hit = 1; this.d[0] += this.x < this.ox(o) ? -.1 : .1; this.scrape(o.k); }
    }
    if (Math.abs(this.x) < 30 || this.inv > 0) return;
    const c = Math.floor(this.s / L.CELL);
    for (let i = c - 1; i <= c + 1; i++) for (const o of L.cell(i)) {
      const q = SOLID[o.m];
      if (!q || this.y - cy > o.y + q[1] * o.k || Math.hypot(this.x - o.x, this.s - o.s) > q[0] * o.k + 1) continue;
      if (o.m === 'pine' || o.m === 'oak') this.scrape(o.m); else return this.crash({ k: o.m }); // you brush through trees
    }
  }
  /** Wander off or turn back for too long and you are put back on the course. */
  course(dt) {
    const away = Math.abs(this.x) > LOST_X || this.y > LOST_Y || (this.d[2] < -.25 && this.steps === 0 && this.gate === 0);
    this.lost = away ? this.lost + dt : Math.max(0, this.lost - dt * 3);
    if (this.lost < LOST_TIME && Math.abs(this.x) < LOST_X * 2) return;
    this.lost = 0; this.endHold(); this.bank(); this.resetSpotter();
    this.x = clamp(this.x, -15, 15); this.y = 18; this.s = Math.max(this.s, 60);
    basis(0, 0, 0, this.B); this.d = [0, 0, 1]; this.w = 0; this.v = this.L.speed; this.inv = 2; this.grounded = false;
    this.fx('reset');
  }

  crash(o) {
    if (this.inv > 0 && o.k !== 'ground' && o.k !== 'water') return;
    const hurt = this.inv <= 0;
    if (hurt) this.hull--;
    this.inv = 2.8; this.rec = 1.2;
    const lost = Math.round(this.base) * this.mult;
    this.dropChain(); this.resetSpotter(); this.grounded = false; this.rolling = false;
    this.v *= .6; this.cp = this.cy = this.cr = 0; this.skim = 0;
    if (hurt) this.fx('crash', { lost, k: o.k });
    if (this.hull <= 0) { this.phase = 'dead'; this.dt0 = 0; this.vy = Math.max(6, this.d[1] * this.v); this.spin = this.x < 0 ? 7 : -7; }
  }
  fall(dt) {
    this.dt0 += dt; this.vy -= 26 * dt; this.v *= Math.exp(-dt * .9);
    this.x += this.d[0] * this.v * dt; this.s += this.d[2] * this.v * dt; this.y += this.vy * dt;
    rollBy(this.B, this.spin * dt); pitchBy(this.B, -this.B[4] * dt * .8); square(this.B);
    const g = this.floor() + 1.6;
    if (this.y < g) {
      this.y = g;
      if (this.vy < -7) { this.fx('boom'); this.vy *= -.35; this.spin *= .5; } else { this.vy = 0; this.spin *= Math.exp(-dt * 6); this.v *= Math.exp(-dt * 2); }
    }
  }
}
const T = new Float64Array(9);

/** Medal lines scale with how many rings the course has. */
export function medals(L) {
  const k = L.rings.length, gold = Math.round(100 * k * k * 1.3 * (1 - L.d * .55) / 500) * 500;
  return [Math.round(gold * .22 / 100) * 100, Math.round(gold * .5 / 100) * 100, gold];
}
