/** Son entièrement synthétisé : aucun fichier audio. */
export class Sound {
  constructor() {
    this.muted = false;
  }

  start() {
    if (this.ctx) return this.ctx.resume();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return undefined;
    const c = this.ctx = new Ctx();
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp).connect(c.destination);
    const len = c.sampleRate * 3.2;
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    this.reverb = c.createConvolver();
    this.reverb.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    this.reverb.connect(wet).connect(this.master);

    this.filter = c.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 320;
    const g = c.createGain();
    g.gain.value = 0.11;
    this.filter.connect(g);
    g.connect(this.master);
    g.connect(this.reverb);
    this.drone = [36.7, 55.1, 73.4, 110.4].map((f, i) => {
      const o = c.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.connect(this.filter);
      o.start();
      return { o, f };
    });
    return undefined;
  }

  toggle() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  /** Le bourdon descend quand le temps ralentit. */
  setRate(rate) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const d of this.drone) d.o.frequency.setTargetAtTime(d.f * (0.7 + 0.3 * rate), t, 0.4);
    this.filter.frequency.setTargetAtTime(150 + rate * 260, t, 0.4);
  }

  tone(freq, { dur = 2, gain = 0.2, type = 'sine', delay = 0, slide = 1, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    g.connect(this.reverb);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  bell(note, active, volume = 1) {
    if (!active) return this.tone(note / 2, { dur: 0.35, gain: 0.08 * volume, type: 'triangle' });
    [[1, 0.24, 2.8], [2.01, 0.1, 1.9], [3.02, 0.05, 1.1], [5.4, 0.03, 0.5]]
      .forEach(([m, g, d]) => this.tone(note * m, { gain: g * volume, dur: d }));
    return undefined;
  }

  resonance(step) {
    const k = 2 ** ((step * 2) / 12);
    [146.8, 220, 349.2, 440, 587.3].forEach((f, i) => this.tone(f * k, { dur: 4.5, gain: 0.13, delay: i * 0.07, type: 'triangle' }));
  }

  jump() { this.tone(210, { dur: 0.22, gain: 0.05, slide: 1.7, type: 'triangle' }); }
  launch() {
    this.tone(70, { dur: 2.1, gain: 0.2, slide: 6, type: 'sawtooth', attack: 0.3 });
    this.tone(48, { dur: 1.2, gain: 0.35, slide: 0.6 });
  }
  land() { this.tone(82, { dur: 0.35, gain: 0.3, slide: 0.45 }); }
  record(on) { this.tone(on ? 660 : 880, { dur: 0.25, gain: 0.08 }); if (!on) this.tone(1320, { dur: 0.3, gain: 0.06, delay: 0.09 }); }
  paradox() {
    [311, 329, 466].forEach((f) => this.tone(f, { dur: 1.6, gain: 0.09, slide: 0.35, type: 'sawtooth' }));
  }
  wrong() { this.tone(155, { dur: 0.6, gain: 0.09, slide: 0.8, type: 'square' }); }
  hurt() { this.tone(120, { dur: 0.9, gain: 0.3, slide: 0.25, type: 'sawtooth' }); }
}
