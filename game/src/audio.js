// Tiny WebAudio synth: no audio files, every sound is an oscillator blip.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, dur, type = 'sine', gain = 0.06, when = 0) {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  step() { this.tone(180 + Math.random() * 40, 0.05, 'triangle', 0.015); }
  bump() { this.tone(90, 0.09, 'square', 0.03); }
  gem() { this.tone(880, 0.12, 'sine', 0.05); this.tone(1320, 0.16, 'sine', 0.04, 0.07); }
  key() { this.tone(660, 0.12, 'triangle', 0.06); this.tone(990, 0.2, 'triangle', 0.06, 0.09); }
  door() { this.tone(140, 0.3, 'sawtooth', 0.04); this.tone(220, 0.3, 'sawtooth', 0.03, 0.1); }
  caught() { this.tone(320, 0.25, 'square', 0.05); this.tone(160, 0.35, 'square', 0.05, 0.12); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.06, i * 0.11)); }
}
