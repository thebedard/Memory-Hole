// Every sound in Memory Hole is synthesized here with WebAudio: no files to load.

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.6, sfx: 0.85 };
    this.loops = {};
    this.musicTimer = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol.master;
    this.master.connect(c.destination);
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.connect(this.master);
    this.music = c.createGain();
    this.music.gain.value = this.vol.music;
    this.music.connect(this.comp);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.vol.sfx;
    this.sfx.connect(this.comp);
    this.amb = c.createGain();
    this.amb.gain.value = 1;
    this.amb.connect(this.sfx);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Brown-ish noise for HVAC and rain body.
    this.brown = c.createBuffer(1, len, c.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    if (c.state === 'suspended') c.resume();
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    this.setVolumes({});
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  src(buf = this.noise, loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = loop;
    return s;
  }

  env(gainNode, t, a, peak, d, sustain = 0) {
    const g = gainNode.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    g.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }

  tone({ freq = 440, type = 'sine', dur = 0.2, gain = 0.2, attack = 0.005, to = null, dest = null, when = 0, detune = 0 }) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    this.env(g, t, attack, gain, dur);
    o.connect(g).connect(dest || this.sfx);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  burst({ dur = 0.06, gain = 0.2, type = 'bandpass', freq = 1200, q = 1, when = 0, attack = 0.002, dest = null, buf = null, rate = 1 }) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const s = this.src(buf || this.noise);
    s.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, attack, gain, dur);
    s.connect(f).connect(g).connect(dest || this.sfx);
    s.start(t, Math.random() * 1.5);
    s.stop(t + attack + dur + 0.05);
  }

  // ---------- UI ----------
  click() { this.tone({ freq: 1800, type: 'square', dur: 0.02, gain: 0.03 }); this.burst({ dur: 0.015, gain: 0.05, freq: 3000, q: 2 }); }
  key() { this.burst({ dur: 0.025, gain: 0.08 + Math.random() * 0.04, freq: 2200 + Math.random() * 1500, q: 3 }); this.burst({ dur: 0.03, gain: 0.05, freq: 400, q: 1, type: 'lowpass' }); }
  chime() {
    this.tone({ freq: 880, dur: 0.7, gain: 0.08, type: 'sine' });
    this.tone({ freq: 1318.5, dur: 0.9, gain: 0.05, type: 'sine', when: 0.09 });
  }
  submit() {
    this.tone({ freq: 660, dur: 0.25, gain: 0.07 });
    this.tone({ freq: 990, dur: 0.4, gain: 0.06, when: 0.08 });
    this.tone({ freq: 1320, dur: 0.5, gain: 0.04, when: 0.16 });
  }
  error() { this.tone({ freq: 140, type: 'sawtooth', dur: 0.25, gain: 0.06 }); this.tone({ freq: 110, type: 'sawtooth', dur: 0.3, gain: 0.05, when: 0.12 }); }
  stamp() { this.burst({ dur: 0.12, gain: 0.35, freq: 180, type: 'lowpass', q: 0.7 }); this.burst({ dur: 0.05, gain: 0.15, freq: 2500, q: 1 }); }
  redact() { this.burst({ dur: 0.25, gain: 0.08, freq: 3500, q: 0.6, type: 'highpass', attack: 0.04 }); }
  notify() { this.tone({ freq: 1046.5, dur: 0.12, gain: 0.05 }); this.tone({ freq: 1568, dur: 0.25, gain: 0.04, when: 0.1 }); }

  // ---------- Night SFX ----------
  step(kind, surface) {
    if (!this.ctx) return;
    const g = kind === 'run' ? 0.16 : kind === 'sneak' ? 0.03 : 0.07;
    const f = surface === 'grass' ? 500 : surface === 'hedge' ? 900 : 1100;
    this.burst({ dur: kind === 'run' ? 0.07 : 0.05, gain: g, freq: f + Math.random() * 300, q: 1.2 });
    if (surface !== 'grass' && surface !== 'hedge') this.burst({ dur: 0.05, gain: g * 0.45, freq: 4200, q: 0.8, type: 'highpass', when: 0.01 }); // wet slap
    if (surface === 'hedge') this.burst({ dur: 0.2, gain: g * 0.9, freq: 3000, q: 0.5, type: 'highpass' });
  }

  shutter() {
    this.burst({ dur: 0.02, gain: 0.3, freq: 3000, q: 1 });
    this.burst({ dur: 0.05, gain: 0.25, freq: 1500, q: 2, when: 0.06 });
    this.tone({ freq: 70, type: 'sine', dur: 0.4, gain: 0.25, when: 0.02 });
    this.tone({ freq: 1760, type: 'square', dur: 0.08, gain: 0.04, when: 0.14 });
    this.tone({ freq: 1320, type: 'square', dur: 0.12, gain: 0.04, when: 0.24 });
  }

  phoneFlash() {
    this.burst({ dur: 0.02, gain: 0.25, freq: 4000, q: 1 });
    this.burst({ dur: 0.04, gain: 0.18, freq: 2000, q: 2, when: 0.05 });
  }

  doorbellChime() {
    this.tone({ freq: 659, dur: 0.5, gain: 0.05, when: 0 });
    this.tone({ freq: 523, dur: 0.7, gain: 0.05, when: 0.3 });
  }

  coo() {
    if (!this.ctx) return;
    for (let i = 0; i < 3; i++) {
      this.tone({ freq: 430 - i * 20, to: 300 - i * 15, type: 'sine', dur: 0.22, gain: 0.05, when: i * 0.28, attack: 0.04 });
      this.tone({ freq: 860 - i * 40, to: 600, type: 'triangle', dur: 0.2, gain: 0.012, when: i * 0.28, attack: 0.04 });
    }
  }

  radio() {
    this.burst({ dur: 0.18, gain: 0.08, freq: 1800, q: 4 });
    this.tone({ freq: 1200, type: 'square', dur: 0.05, gain: 0.03, when: 0.2 });
    this.burst({ dur: 0.1, gain: 0.05, freq: 2400, q: 6, when: 0.28 });
  }

  alert() {
    this.tone({ freq: 880, type: 'square', dur: 0.1, gain: 0.05 });
    this.tone({ freq: 1175, type: 'square', dur: 0.14, gain: 0.05, when: 0.12 });
  }

  caughtHit() {
    this.burst({ dur: 0.5, gain: 0.4, freq: 120, type: 'lowpass', q: 0.5 });
    this.tone({ freq: 55, dur: 1.2, gain: 0.3, type: 'sine' });
  }

  pickup() {
    this.tone({ freq: 523, dur: 0.2, gain: 0.06, type: 'triangle' });
    this.tone({ freq: 784, dur: 0.3, gain: 0.05, type: 'triangle', when: 0.08 });
  }

  ping() {
    this.tone({ freq: 2093, dur: 0.06, gain: 0.03 });
    this.tone({ freq: 2637, dur: 0.12, gain: 0.025, when: 0.07 });
  }

  audioFlag() {
    this.tone({ freq: 300, to: 900, type: 'sine', dur: 0.4, gain: 0.05 });
  }

  // ---------- Loops ----------
  startLoop(name, build) {
    if (!this.ctx || this.loops[name]) return;
    this.loops[name] = build(this.ctx);
  }

  stopLoop(name, fade = 0.6) {
    const l = this.loops[name];
    if (!l) return;
    delete this.loops[name];
    const t = this.ctx.currentTime;
    l.out.gain.cancelScheduledValues(t);
    l.out.gain.setValueAtTime(l.out.gain.value, t);
    l.out.gain.linearRampToValueAtTime(0.0001, t + fade);
    setTimeout(() => { try { l.stop(); } catch { /* already stopped */ } }, fade * 1000 + 100);
  }

  stopAllLoops(fade = 0.6) {
    for (const k of Object.keys(this.loops)) this.stopLoop(k, fade);
    this.stopMusic(fade);
  }

  rain(level = 1) {
    this.startLoop('rain', (c) => {
      const out = c.createGain();
      out.gain.value = 0.0001;
      out.gain.linearRampToValueAtTime(0.32 * level, c.currentTime + 2);
      const s1 = this.src(this.noise, true);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 800;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
      const g1 = c.createGain(); g1.gain.value = 0.22;
      s1.connect(hp).connect(lp).connect(g1).connect(out);
      const s2 = this.src(this.brown, true);
      const g2 = c.createGain(); g2.gain.value = 0.5;
      s2.connect(g2).connect(out);
      out.connect(this.amb);
      s1.start(); s2.start();
      return { out, stop: () => { s1.stop(); s2.stop(); } };
    });
  }

  cityHum() {
    this.startLoop('hum', (c) => {
      const out = c.createGain();
      out.gain.value = 0.0001;
      out.gain.linearRampToValueAtTime(0.5, c.currentTime + 3);
      const o1 = c.createOscillator(); o1.frequency.value = 60; o1.type = 'sine';
      const o2 = c.createOscillator(); o2.frequency.value = 120.4; o2.type = 'sine';
      const g1 = c.createGain(); g1.gain.value = 0.05;
      const g2 = c.createGain(); g2.gain.value = 0.02;
      o1.connect(g1).connect(out); o2.connect(g2).connect(out);
      // Distant traffic swell.
      const s = this.src(this.brown, true);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      const g3 = c.createGain(); g3.gain.value = 0.25;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.05;
      const lg = c.createGain(); lg.gain.value = 0.15;
      lfo.connect(lg).connect(g3.gain);
      s.connect(lp).connect(g3).connect(out);
      out.connect(this.amb);
      o1.start(); o2.start(); s.start(); lfo.start();
      return { out, stop: () => { o1.stop(); o2.stop(); s.stop(); lfo.stop(); } };
    });
  }

  // Proximity loops whose gain the night scene drives every frame.
  buzz() {
    this.startLoop('buzz', (c) => {
      const out = c.createGain(); out.gain.value = 0;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 360; bp.Q.value = 6;
      o.connect(bp).connect(out);
      out.connect(this.sfx);
      o.start();
      return { out, stop: () => o.stop() };
    });
    this.startLoop('whine', (c) => {
      const out = c.createGain(); out.gain.value = 0;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 1900;
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 1913;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 3;
      o.connect(bp); o2.connect(bp); bp.connect(out);
      out.connect(this.sfx);
      o.start(); o2.start();
      return { out, stop: () => { o.stop(); o2.stop(); } };
    });
    this.startLoop('detect', (c) => {
      const out = c.createGain(); out.gain.value = 0;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 300;
      const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 301.5;
      o.connect(out); o2.connect(out);
      out.connect(this.sfx);
      o.start(); o2.start();
      return { out, stop: () => { o.stop(); o2.stop(); }, osc: [o, o2] };
    });
  }

  setLoopGain(name, v, tc = 0.08) {
    const l = this.loops[name];
    if (!l || !this.ctx) return;
    l.out.gain.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  setDetect(level) {
    const l = this.loops.detect;
    if (!l) return;
    const t = this.ctx.currentTime;
    l.out.gain.setTargetAtTime(level > 0.02 ? 0.02 + level * 0.06 : 0, t, 0.06);
    l.osc[0].frequency.setTargetAtTime(280 + level * 520, t, 0.05);
    l.osc[1].frequency.setTargetAtTime(282 + level * 525, t, 0.05);
  }

  officeAmbience() {
    this.startLoop('office', (c) => {
      const out = c.createGain();
      out.gain.value = 0.0001;
      out.gain.linearRampToValueAtTime(0.4, c.currentTime + 1.5);
      const s = this.src(this.brown, true);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      const g = c.createGain(); g.gain.value = 0.35;
      s.connect(lp).connect(g).connect(out);
      const o = c.createOscillator(); o.frequency.value = 120; o.type = 'sine';
      const og = c.createGain(); og.gain.value = 0.012;
      o.connect(og).connect(out);
      out.connect(this.amb);
      s.start(); o.start();
      return { out, stop: () => { s.stop(); o.stop(); } };
    });
  }

  // ---------- Music ----------
  stopMusic(fade = 0.8) {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.musicBus && this.ctx) {
      const bus = this.musicBus;
      const t = this.ctx.currentTime;
      bus.gain.setTargetAtTime(0.0001, t, fade / 3);
      setTimeout(() => bus.disconnect(), fade * 1000 + 200);
    }
    this.musicBus = null;
    this.musicName = null;
  }

  playMusic(name) {
    if (!this.ctx || this.musicName === name) return;
    this.stopMusic(0.6);
    this.musicName = name;
    const c = this.ctx;
    const bus = c.createGain();
    bus.gain.value = 0.0001;
    bus.gain.setTargetAtTime(1, c.currentTime, 0.8);
    bus.connect(this.music);
    this.musicBus = bus;
    const song = SONGS[name];
    if (!song) return;
    let step = 0;
    let next = c.currentTime + 0.1;
    const spb = 60 / song.bpm / 2; // eighth notes
    const tick = () => {
      while (next < c.currentTime + 0.25) {
        song.play(this, bus, step, next, spb);
        step++;
        next += spb;
      }
    };
    tick();
    this.musicTimer = setInterval(tick, 60);
  }

  voice(bus, freq, t, dur, { type = 'triangle', gain = 0.05, attack = 0.02, release = 0.3, cutoff = 2000, detune = 0 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setTargetAtTime(gain * 0.6, t + attack, dur * 0.4);
    g.gain.setTargetAtTime(0.0001, t + dur, release / 3);
    o.connect(f).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + release + 0.1);
  }

  kick(bus, t, gain = 0.25) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.35);
  }
}

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Bland hold music for the Department, and a low night bed.
const SONGS = {
  hold: {
    bpm: 84,
    play(a, bus, step, t, spb) {
      const bar = Math.floor(step / 8) % 4;
      const beat = step % 8;
      const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]];
      const ch = chords[bar];
      if (beat === 0) {
        for (const n of ch) a.voice(bus, midi(n), t, spb * 7, { type: 'sine', gain: 0.018, attack: 0.08, release: 0.6, cutoff: 1800 });
        a.voice(bus, midi(ch[0] - 24), t, spb * 3.5, { type: 'triangle', gain: 0.05, cutoff: 500 });
      }
      if (beat === 4) a.voice(bus, midi(ch[0] - 17), t, spb * 3.5, { type: 'triangle', gain: 0.04, cutoff: 500 });
      const mel = [[76, null, 74, 72, null, 71, 72, null], [72, null, 71, 69, null, 67, 69, null], [74, null, 72, 69, 72, 74, 77, null], [74, null, 71, 67, null, 65, 67, null]];
      const n = mel[bar][beat];
      if (n) a.voice(bus, midi(n), t, spb * 1.6, { type: 'triangle', gain: 0.03, attack: 0.01, release: 0.4, cutoff: 2600 });
      if (beat % 2 === 1) a.voice(bus, midi(ch[1] + 12), t, spb * 0.5, { type: 'sine', gain: 0.008, release: 0.1, cutoff: 3000 });
    },
  },
  night: {
    bpm: 60,
    play(a, bus, step, t, spb) {
      const bar = Math.floor(step / 16) % 4;
      const roots = [38, 38, 41, 36];
      if (step % 16 === 0) {
        const r = roots[bar];
        a.voice(bus, midi(r), t, spb * 15, { type: 'sawtooth', gain: 0.028, attack: 2, release: 3, cutoff: 260 });
        a.voice(bus, midi(r + 7), t, spb * 15, { type: 'sawtooth', gain: 0.016, attack: 2.5, release: 3, cutoff: 320, detune: 7 });
        a.voice(bus, midi(r + 12 + (bar === 2 ? 3 : 3)), t + spb * 4, spb * 10, { type: 'sine', gain: 0.012, attack: 2, release: 3, cutoff: 1200 });
      }
      if (step % 16 === 10 && bar % 2 === 1) a.voice(bus, midi(roots[bar] + 26), t, spb * 2, { type: 'sine', gain: 0.01, attack: 0.3, release: 2, cutoff: 3000 });
    },
  },
  chase: {
    bpm: 132,
    play(a, bus, step, t, spb) {
      if (step % 2 === 0) a.kick(bus, t, 0.18);
      const bar = Math.floor(step / 8) % 2;
      const notes = bar ? [38, 38, 41, 38, 44, 38, 41, 43] : [38, 38, 41, 38, 36, 38, 41, 40];
      a.voice(bus, midi(notes[step % 8]), t, spb * 0.8, { type: 'sawtooth', gain: 0.03, attack: 0.005, release: 0.08, cutoff: 700 });
      if (step % 8 === 4) a.burst({ dur: 0.08, gain: 0.06, freq: 6000, type: 'highpass', dest: bus });
    },
  },
  interview: {
    bpm: 50,
    play(a, bus, step, t, spb) {
      if (step % 16 === 0) a.voice(bus, midi(33), t, spb * 15, { type: 'sine', gain: 0.05, attack: 3, release: 4, cutoff: 400 });
      if (step % 16 === 8) a.voice(bus, midi(57 + (Math.floor(step / 16) % 2 ? 1 : 0)), t, spb * 6, { type: 'sine', gain: 0.008, attack: 1.5, release: 3, cutoff: 2000 });
    },
  },
};

export const audio = new AudioEngine();
