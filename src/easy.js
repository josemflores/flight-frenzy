// Easy mode: the plane flies itself and you point it. Steering slides it around the course and it
// always comes back to level; tricks are one button each; it cannot hit the ground or leave the course.
// Scoring, rings, obstacles and crashes are the same as in normal mode.
import { BOUND_X, MIN_Y, MAX_Y, clamp, lerp, smooth } from './level.js';
import { basis } from './attitude.js';
import { Flight, TRICK_PTS } from './sim.js';

const TAU = Math.PI * 2, HALF = Math.PI / 2, LOOP_R = 13, LIFT = 95, CLIMBED = 190;

export class EasyFlight extends Flight {
  constructor(...a) {
    super(...a);
    this.easy = true;
    // The same plane table, read as "how fast it slides about" instead of turn rates.
    const p = this.p; this.hnd = 8 + p.yr * 17; this.agi = .6 + p.pr * 2.5; this.spinRate = Math.min(16, p.rr * 2.9);
    this.settle();
  }
  settle() { this.vx = this.vy = 0; this.ra = 0; this.rm = 0; this.rd = 0; this.rn = 0; this.rq = 0; this.held0 = 0; this.loop = null; }
  /** Where the camera looks: loops swing around this point instead of dragging the view with them. */
  get cs() { return this.loop ? this.loop.s : this.s; }

  taxi(dt) { // take-off is automatic
    const { L, d } = this;
    this.v = Math.min(L.speed, this.v + Math.min(24, 8 + this.t * 14) * dt * L.speed / 50);
    this.s += this.v * dt; this.y = 1.75; d[0] = d[1] = 0; d[2] = 1;
    if (this.s > LIFT) { this.grounded = this.rolling = false; this.lift = true; this.fx('airborne'); }
  }
  touch() {}   // cannot get that low
  course() {}  // cannot leave

  fly(dt, inp) {
    if (this.resync) { this.resync = 0; this.vx = this.d[0] * this.v; this.vy = this.d[1] * this.v; } // back from a crash
    const { L, B, d } = this, live = this.phase === 'fly' && !this.lift, k = 1 - Math.exp(-dt * this.agi);
    this.v += (L.speed * (this.boosting ? 1.45 : 1) - this.v) * (1 - Math.exp(-dt * (this.boosting ? 4 : 2)));
    if (live) this.stunts(dt, inp);

    const auth = 1 - .3 * Math.abs(Math.sin(this.ra));
    this.vx += (clamp(inp.yaw || 0, -1, 1) * this.hnd * auth - this.vx) * k;
    this.vy += ((live ? clamp(inp.pitch || 0, -1, 1) : 0) * this.hnd * .82 * auth - this.vy) * k;
    this.x += this.vx * dt;
    if (Math.abs(this.x) > BOUND_X) { this.x = clamp(this.x, -BOUND_X, BOUND_X); this.vx *= .5; }

    let pitch;
    if (this.loop) pitch = this.flyLoop(dt);
    else {
      this.s += this.v * dt;
      if (this.lift) {
        const c = smooth(LIFT, CLIMBED, this.s);
        this.y += (lerp(1.75, 15, c) - this.y) * (1 - Math.exp(-dt * 5)); this.vy = 13 * Math.sin(c * Math.PI);
        if (this.s > CLIMBED + 10) { this.lift = false; this.vy = 0; }
      } else {
        this.y += this.vy * dt;
        if (this.y < MIN_Y) { this.y = MIN_Y; this.vy = Math.max(0, this.vy); }
        if (this.y > MAX_Y) { this.y = MAX_Y; this.vy = Math.min(0, this.vy); }
      }
      pitch = clamp(this.vy / 45, -.6, .6);
    }
    basis(this.vx / 62, pitch, clamp(this.vx / this.hnd, -1.2, 1.2) * .78 * Math.cos(this.ra) + this.ra, B);
    if (this.loop) { d[0] = B[6]; d[1] = B[7]; d[2] = B[8]; }
    else { const l = Math.hypot(this.vx, this.vy, this.v); d[0] = this.vx / l; d[1] = this.vy / l; d[2] = this.v / l; }
  }

  // Roll states (rm): 0 level, 1 rolling into a hold, 2 holding, 3 returning, 4 committed to a full turn.
  // A tap does a full barrel roll; holding stops on edge (knife edge) or, with `inv`, upside down.
  stunts(dt, inp) {
    const w = this.spinRate, r = inp.roll || 0, held = Math.abs(r) > .5 ? Math.sign(r) : inp.inv ? 2 : 0;
    if (this.rm === 0 && held) { this.rm = 1; this.rd = held === 2 ? 1 : held; this.rk = held; this.rheld = 0; this.rn = 0; }
    else if (this.rm === 4 && held && held !== 2 && !this.held0 && held === this.rd) this.rq = 1; // tapped again: one more
    this.held0 = held;
    const goal = this.rk === 2 ? Math.PI : HALF;
    if (this.rm === 1) {
      this.rheld += dt; this.ra += this.rd * Math.min(w * dt, Math.max(0, goal - Math.abs(this.ra)));
      if (held !== this.rk) this.rm = this.rk === 2 ? 3 : 4;
      else if (Math.abs(this.ra) >= goal - .001 && this.rheld > .21) this.rm = 2;
    } else if (this.rm === 2) {
      if (held !== this.rk) this.rm = 3;
    } else if (this.rm === 3) {
      this.ra -= Math.sign(this.ra) * Math.min(w * .7 * dt, Math.abs(this.ra));
      if (Math.abs(this.ra) < .001) { this.ra = 0; this.rm = 0; }
    } else if (this.rm === 4) {
      this.ra += this.rd * w * dt;
      if (Math.abs(this.ra) >= TAU) {
        const n = ++this.rn;
        if (this.loop) this.loop.rolls++;
        if (this.rq && n < 3) { this.ra -= this.rd * TAU; this.rq = 0; }
        else {
          this.ra = 0; this.rm = 0; this.rq = 0;
          if (n === 1) this.add('roll', 'BARREL ROLL', TRICK_PTS.roll);
          else if (n === 2) this.add('dbl', 'DOUBLE ROLL', TRICK_PTS.dbl);
          else this.add('tpl', 'TRIPLE ROLL', TRICK_PTS.tpl); // three at most, then it has to be started again
        }
      }
    }
    if (inp.loop && !this.loop) {
      const dir = inp.pitch < -.5 && this.y > LOOP_R * 2 + 5 ? -1 : 1;
      this.loop = { a: 0, d: dir, y: this.y, s: this.s, rolls: 0, T: clamp(1.62 - this.agi * .06, .95, 1.32) * 50 / Math.max(50, this.v * .8) };
      this.fx('loop');
    }
  }
  flyLoop(dt) {
    const o = this.loop;
    o.a += dt / o.T * TAU; o.y = clamp(o.y + this.vy * dt * .35, MIN_Y, MAX_Y); o.s += this.v * dt * .5;
    const a = Math.min(o.a, TAU);
    this.y = o.y + o.d * LOOP_R * (1 - Math.cos(a)); this.s = o.s + LOOP_R * Math.sin(a);
    if (o.a < TAU) return o.d * a;
    this.loop = null; this.s = o.s;
    if (o.rolls) this.add('cork', 'CORKSCREW LOOP', TRICK_PTS.cork);
    else if (o.d < 0) this.add('outside', 'OUTSIDE LOOP', TRICK_PTS.outside);
    else this.add('loop', 'LOOP', TRICK_PTS.loop);
    return 0;
  }

  /** Nothing to recognise here, the buttons say what is going on. Held poses still drip points. */
  spot(dt) {
    if (this.grounded || this.lift) return;
    this.P = this.rm === 0 || this.rm === 2 ? 0 : 9; this.Q = this.loop ? 9 : 0;
    this.holds(dt, this.cosBank, this.loop ? 1 : this.B[7]);
    this.busy = !!this.loop || (this.rm !== 0 && this.fresh(this.rm === 2 ? 'hold' : 'spin'));
    this.busyT = this.busy ? this.busyT + dt : 0;
    this.prog = this.loop ? ['LOOP', Math.min(1, this.loop.a / TAU)] : this.rm === 4 ? ['ROLL', Math.min(1, Math.abs(this.ra) / TAU)] : null;
  }
  scrape(k) { this.vx *= -.4; super.scrape(k); }
  crash(o) { super.crash(o); this.settle(); this.resync = 1; if (this.phase === 'dead') this.vy = 9; }
}
