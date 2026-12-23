// Everything you hear is synthesised: engine, effects and a small chiptune sequencer.
let ac, master, music, sfxBus, noise, eng, next = 0, step = 0, playing = false, mode = 0;

export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  try { ac = new C({ latencyHint: 'interactive' }); } catch { return; }
  master = ac.createDynamicsCompressor(); master.connect(ac.destination);
  music = gain(.5, master); sfxBus = gain(.9, master);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setMode(mode);
  next = ac.currentTime + .1;
}
const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };

/** 0 = everything, 1 = effects only, 2 = silent. */
export function setMode(m) {
  mode = m;
  if (!ac) return;
  music.gain.value = m === 0 ? .5 : 0; sfxBus.gain.value = m === 2 ? 0 : .9;
}
export function suspend(on) { if (ac) (on ? ac.suspend() : ac.resume()).catch(() => {}); }

function tone(f, t, len, vol, type = 'square', to = sfxBus, f2 = 0) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len);
  o.connect(g).connect(to); o.start(t); o.stop(t + len + .02);
}
function hiss(t, len, vol, freq, type = 'lowpass', to = sfxBus, f2 = 0) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
  s.connect(f).connect(g).connect(to); s.start(t, Math.random() * .5); s.stop(t + len + .02);
}

const PENTA = [0, 2, 4, 7, 9], hz = n => 440 * 2 ** ((n - 69) / 12);
export function sfx(name, a = 0) {
  if (!ac || mode === 2) return;
  const t = ac.currentTime;
  switch (name) {
    case 'ring': { // climbs a pentatonic scale as the chain grows
      const i = Math.min(a, 14), n = 74 + PENTA[i % 5] + 12 * Math.floor(i / 5);
      tone(hz(n), t, .16, .13); tone(hz(n + 7), t + .06, .3, .11, 'triangle'); break;
    }
    case 'perfect': tone(hz(93), t + .1, .3, .08, 'triangle'); tone(hz(98), t + .16, .35, .07, 'triangle'); break;
    case 'trick': [0, 4, 7, 12].forEach((n, i) => tone(hz(69 + n), t + i * .05, .16, .1)); break;
    case 'bank': [0, 7, 12].forEach((n, i) => tone(hz(81 + n), t + i * .04, .22, .06, 'triangle')); break;
    case 'miss': tone(220, t, .22, .1, 'sawtooth', sfxBus, 110); break;
    case 'whoosh': hiss(t, .45, .22, 500, 'bandpass', sfxBus, 2600); break;
    case 'loop': hiss(t, 1.1, .2, 300, 'bandpass', sfxBus, 1800); break;
    case 'crash': hiss(t, .7, .6, 1800, 'lowpass', sfxBus, 120); tone(150, t, .4, .3, 'square', sfxBus, 40); break;
    case 'scrape': hiss(t, .22, .3, 2400, 'bandpass', sfxBus, 500); break;
    case 'boom': hiss(t, 1.3, .8, 1200, 'lowpass', sfxBus, 50); tone(90, t, .9, .4, 'triangle', sfxBus, 28); break;
    case 'move': tone(660, t, .05, .06); break;
    case 'ok': tone(660, t, .07, .08); tone(990, t + .06, .12, .08); break;
    case 'no': tone(160, t, .16, .1); break;
    case 'buy': [0, 4, 7, 12, 16, 19].forEach((n, i) => tone(hz(72 + n), t + i * .07, .22, .09)); break;
    case 'win': [0, 0, 0, 5, 9, 7, 9, 12].forEach((n, i) => tone(hz(69 + n), t + i * .11, .24, .11)); break;
    case 'over': [7, 4, 0, -5].forEach((n, i) => tone(hz(62 + n), t + i * .2, .34, .11, 'triangle')); break;
    case 'zone': [0, 5, 10, 15].forEach((n, i) => tone(hz(76 + n), t + i * .06, .14, .08)); break;
  }
}

/** Engine note follows speed; load bends it during climbs and loops. */
export function engine(on, v = 0, boost = false, jet = false) {
  if (!ac) return;
  if (on && !eng) {
    eng = { o: ac.createOscillator(), o2: ac.createOscillator(), f: ac.createBiquadFilter(), g: gain(0, sfxBus), w: ac.createBufferSource(), wf: ac.createBiquadFilter(), wg: null };
    eng.o.type = 'sawtooth'; eng.o2.type = 'square'; eng.f.type = 'lowpass'; eng.f.Q.value = 3; eng.wf.type = 'bandpass';
    eng.wg = gain(0, sfxBus); eng.w.buffer = noise; eng.w.loop = true;
    eng.o.connect(eng.f); eng.o2.connect(eng.f); eng.f.connect(eng.g); eng.w.connect(eng.wf).connect(eng.wg);
    eng.o.start(); eng.o2.start(); eng.w.start();
  }
  if (!eng) return;
  const t = ac.currentTime, f = (jet ? 90 : 42) + v * .62 + (boost ? 18 : 0);
  eng.o.frequency.setTargetAtTime(f, t, .08); eng.o2.frequency.setTargetAtTime(f * .503, t, .08);
  eng.f.frequency.setTargetAtTime(260 + v * 5 + (boost ? 500 : 0), t, .1);
  eng.g.gain.setTargetAtTime(on ? (boost ? .1 : .07) : 0, t, .12);
  eng.wf.frequency.setTargetAtTime(400 + v * 9, t, .1); eng.wg.gain.setTargetAtTime(on ? (jet ? .09 : .03) + v * .0004 : 0, t, .15);
}

// ---- music: 8 bars, 16 steps each. '.' rests, digits/letters index the D major scale from D4.
const LEAD = '4...6...4.3.2...|3...1.3...8.....|2..4...2.1.0....|0.2.5...4.3.....|4...6..7.6.4....|3.1...3...6.....|5...7.6.5.4.3...|3.......1.2.3...';
const BASS = [38, 45, 47, 43, 38, 45, 43, 45], CHORD = [[0, 4, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]];
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, -5], bars = LEAD.split('|');
export function setMusic(on) { if (on && !playing && ac) { next = ac.currentTime + .1; } playing = on; }
export function tick() {
  if (!ac || !playing || mode || ac.state !== 'running') return;
  if (next < ac.currentTime - .3) next = ac.currentTime + .05;
  while (next < ac.currentTime + .18) {
    const S = 60 / 138 / 4, bar = (step >> 4) & 7, i = step & 15, pass = (step >> 7) & 3, t = next;
    if (i % 4 === 0 || i % 4 === 3) tone(hz(BASS[bar] + (i % 8 === 7 ? 12 : 0)), t, S * 1.7, .17, 'triangle', music);
    const c = CHORD[bar];
    if (pass !== 0 || i % 2 === 0) tone(hz(BASS[bar] + 24 + c[i % 3] + (i % 6 > 2 ? 12 : 0)), t, S * 1.2, .028, 'square', music);
    if (pass !== 1) {
      const n = bars[bar][i];
      if (n && n !== '.') { const f = hz(74 + SCALE[+n]); tone(f, t, S * 4.5, .07, 'square', music); tone(f * 1.005, t, S * 4.5, .04, 'sawtooth', music); }
    }
    if (i % 8 === 0) tone(130, t, .13, .3, 'sine', music, 42);
    if (i % 8 === 4) hiss(t, .11, .12, 1800, 'highpass', music);
    if (i % 2 === 0) hiss(t, .03, .045, 7000, 'highpass', music);
    next += S; step++;
  }
}
