// The score. It is written note by note while you play, so it never loops and there is nothing to download.
// Three levels: calm, tense and fighting. A level always changes on a beat, so the music builds instead of jumping.
import type { FactionId } from '../sim/data.ts';

export type Heat = 0 | 1 | 2;
const BPM = 92, STEP = 60 / BPM / 4, BAR = 16;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Bass note, then the voices of the pad. Everything sits in A minor, the key of the hum under a match. */
const CHORDS: Record<string, [number, number[]]> = { a: [45, [52, 59, 60, 64]], f: [41, [53, 57, 60, 64]], d: [38, [50, 57, 60, 65]], e: [40, [52, 59, 62, 65]], g: [43, [50, 55, 59, 64]], c: [48, [52, 55, 60, 62]] };
/** Each letter lasts two bars. The next phrase is drawn when one ends. */
const PHRASES = ['afde', 'agfe', 'adfe', 'acge', 'afce'];
/** Notes the lead may use over each chord. */
const LEAD = [69, 71, 72, 74, 76, 79, 81];
const KICK = [1, 0, 0, 0.5, 0, 0, 0.9, 0, 0.45, 0, 1, 0, 0, 0.6, 0, 0], RUN = [0, 0, 12, 0, 7, 0, 10, 0, 0, 0, 12, 0, 7, 3, 5, 7], STAB = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/** How loud the pad is at each level, and how far it opens. */
const PAD = [0.5, 0.42, 0.4], OPEN = [880, 1250, 2300];

export class Score {
  private c: BaseAudioContext; private bus: GainNode; private wet: DelayNode; private noise: AudioBuffer; private rnd: () => number;
  private layer: Record<'pad' | 'lead' | 'pulse' | 'drum' | 'stab', GainNode>; private dark: BiquadFilterNode;
  private next: number; private step = 0; private phrase = 'aafe'; private at = 0; private low = 0; private gone = false;
  /** What is playing now, and what the match asks for. */
  level: Heat = 0; want: Heat = 0; voice: FactionId;

  constructor(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer, voice: FactionId, rnd: () => number = Math.random) {
    this.c = c; this.noise = noise; this.voice = voice; this.rnd = rnd; this.next = c.currentTime + 0.12;
    const squash = c.createDynamicsCompressor(); squash.threshold.value = -12; squash.ratio.value = 3; squash.attack.value = 0.006; squash.release.value = 0.18;
    this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.gain.setTargetAtTime(0.5, c.currentTime, 0.8); this.bus.connect(squash).connect(out);
    const g = (v: number) => { const n = c.createGain(); n.gain.value = v; n.connect(this.bus); return n; };
    this.layer = { pad: g(0), lead: g(2.1), pulse: g(0), drum: g(0), stab: g(0) };
    // The pad is dull while it is calm and opens up as things get hot.
    this.dark = c.createBiquadFilter(); this.dark.type = 'lowpass'; this.dark.frequency.value = 880; this.dark.Q.value = 0.5; this.layer.pad.disconnect(); this.layer.pad.connect(this.dark); this.dark.connect(this.bus); this.layer.pad.gain.value = PAD[0];
    // A dotted echo gives the few calm notes some room.
    this.wet = c.createDelay(1); this.wet.delayTime.value = STEP * 3; const back = c.createGain(), tone = c.createBiquadFilter(), send = c.createGain(); back.gain.value = 0.46; tone.type = 'lowpass'; tone.frequency.value = 1900; send.gain.value = 0.5; this.layer.lead.connect(send).connect(this.wet); this.wet.connect(tone).connect(back).connect(this.wet); tone.connect(this.bus);
  }
  /** Writes everything that starts before `until`. Call it often, a little ahead of time. */
  plan(until: number) {
    if (this.gone) return;
    // After a long stall, pick up from now instead of rushing through what was missed.
    if (this.next < this.c.currentTime) this.next = this.c.currentTime + 0.05;
    while (this.next < until) { this.write(this.next); this.next += STEP; this.step = (this.step + 1) % (BAR * 8); }
  }
  end(fade = 0.5) { if (this.gone) return; this.gone = true; const t = this.c.currentTime; this.bus.gain.cancelScheduledValues(t); this.bus.gain.setTargetAtTime(0, t, fade); setTimeout(() => this.bus.disconnect(), fade * 8000); }

  private shift(t: number) {
    const s = this.step % BAR; if (s % 8) return;
    // It heats up within half a bar, and cools down only after two quiet bars.
    if (this.want > this.level) { if (this.want === 2) this.crash(t); this.set(this.want, t); this.low = 0; }
    else if (this.want < this.level) { if (s === 0 && ++this.low > 2) { this.set((this.level - 1) as Heat, t); this.low = 0; } } else this.low = 0;
  }
  private set(v: Heat, t: number) {
    this.level = v; const to = (p: AudioParam, x: number, k = 0.25) => p.setTargetAtTime(x, t, k), L = this.layer;
    to(L.pulse.gain, [0, 2.7, 3.2][v], v ? 0.2 : 0.9); to(L.drum.gain, [0, 0.9, 1.5][v], v ? 0.05 : 0.8); to(L.stab.gain, v > 1 ? 4.6 : 0, v > 1 ? 0.05 : 0.7); to(L.pad.gain, PAD[v]); to(L.lead.gain, [2.1, 2, 2.6][v]); to(this.dark.frequency, OPEN[v], 0.8);
  }
  private write(t: number) {
    this.shift(t);
    if (this.step === 0 && this.at++) this.phrase = PHRASES[Math.floor(this.rnd() * PHRASES.length)];
    const s = this.step % BAR, bar = Math.floor(this.step / BAR), [bass, voices] = CHORDS[this.phrase[bar >> 1]], lv = this.level, r = this.rnd;
    if (s === 0 && bar % 2 === 0) for (const n of voices) this.pad(t, n, BAR * 2 * STEP);
    if (s === 0 && bar % 2 === 0) this.sub(t, bass, BAR * 2 * STEP);
    // The lead: a few notes over calm ground, a quicker figure high above a fight.
    if (lv < 2) { if (s % 4 === 0 && r() < (s === 0 ? 0.42 : 0.2)) this.sing(t, this.note(voices), 0.105); }
    else if (s % 2 === 0 && bar % 4 > 1 && r() < 0.62) this.sing(t, this.note(voices), 0.06);
    if (lv && s % 2 === 0) this.pluck(t, bass + (lv > 1 ? RUN[s] : s === 14 ? 7 : 0), lv > 1 ? 0.17 : s % 8 ? 0.1 : 0.15);
    if (lv > 1 && s % 2 && r() < 0.8) this.pluck(t, bass + RUN[s], 0.1);
    if (lv === 1) { if (s === 0 || s === 10) this.drum(t, s ? 0.55 : 0.9); if (s % 8 === 4) this.hat(t, 0.1); }
    if (lv > 1) {
      if (KICK[s]) this.drum(t, KICK[s]); if (s % 8 === 4) this.snare(t, 0.5); if (s % 2 === 0) this.hat(t, s % 4 ? 0.2 : 0.11);
      if (bar % 4 === 3 && s > 11) this.snare(t, 0.1 + (s - 11) * 0.05);
      if (STAB[s] && bar % 2 === 0) for (const n of voices.slice(0, 3)) this.brass(t, n, s ? 0.2 : 0.42);
    }
  }
  /** A note near the last one, taken from the chord more often than not. */
  private last = 72;
  private note(voices: number[]) {
    const pool = this.rnd() < 0.65 ? voices.map(v => v + 12) : LEAD, near = pool.filter(n => n !== this.last && Math.abs(n - this.last) < 8), from = near.length ? near : pool;
    return (this.last = from[Math.floor(this.rnd() * from.length)]);
  }

  // ---------------------------------------------------------------- instruments

  private osc(t: number, type: OscillatorType, f: number, len: number, to: AudioNode, bend = 0) {
    const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (bend) o.frequency.exponentialRampToValueAtTime(bend, t + len); o.connect(to); o.start(t); o.stop(t + len + 0.05); return o;
  }
  /** A volume shape: up over `a` seconds, then falling away. */
  private env(t: number, vol: number, a: number, len: number, to: AudioNode) {
    const g = this.c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(to); return g;
  }
  private grain(t: number, type: BiquadFilterType, f: number, q: number, len: number, to: AudioNode) {
    const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(to); s.start(t, this.rnd() * 1.5); s.stop(t + len);
  }
  private pad(t: number, n: number, len: number) {
    const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.052, t + 1.5); g.gain.setValueAtTime(0.052, t + len - 0.5); g.gain.linearRampToValueAtTime(0, t + len + 1.6); g.connect(this.layer.pad);
    for (const cents of [-7, 6]) { const o = this.osc(t, 'sawtooth', hz(n), len + 1.6, g); o.detune.value = cents; }
  }
  private sub(t: number, n: number, len: number) {
    const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.8); g.gain.setValueAtTime(0.09, t + len - 0.4); g.gain.linearRampToValueAtTime(0, t + len + 0.7); g.connect(this.layer.pad); this.osc(t, 'triangle', hz(n), len + 0.7, g);
  }
  /** Every faction has its own lead: struck steel, something wet, or glass. */
  private sing(t: number, n: number, vol: number) {
    const L = this.layer.lead, f = hz(n);
    if (this.voice === 'compact') { const g = this.env(t, vol, 0.004, 0.9, L), h = this.env(t, vol * 0.35, 0.002, 0.16, L); this.osc(t, 'triangle', f, 0.9, g); this.osc(t, 'square', f * 2.01, 0.16, h); }
    else if (this.voice === 'bloom') { const g = this.env(t, vol * 1.25, 0.05, 1.2, L), o = this.osc(t, 'sine', f * 1.06, 1.2, g), w = this.env(t, f * 0.012, 0.3, 1.2, o.frequency as unknown as AudioNode); o.frequency.exponentialRampToValueAtTime(f, t + 0.11); this.osc(t, 'sine', 5.2, 1.2, w); }
    else { const g = this.env(t, vol, 0.003, 1.9, L), h = this.env(t, vol * 0.4, 0.002, 0.7, L); this.osc(t, 'sine', f, 1.9, g); this.osc(t, 'sine', f * 2.76, 0.7, h); }
  }
  private pluck(t: number, n: number, vol: number) {
    const b = this.c.createBiquadFilter(), g = this.env(t, vol, 0.005, 0.24, this.layer.pulse); b.type = 'lowpass'; b.Q.value = 3; b.frequency.setValueAtTime(this.level > 1 ? 3400 : 2100, t); b.frequency.exponentialRampToValueAtTime(420, t + 0.2); b.connect(g); this.osc(t, 'sawtooth', hz(n), 0.24, b); this.osc(t, 'square', hz(n + 12), 0.24, b);
  }
  private drum(t: number, k: number) {
    const L = this.layer.drum; this.osc(t, 'sine', 170, 0.34, this.env(t, 0.42 * k, 0.003, 0.34, L), 46); this.osc(t, 'triangle', 420, 0.12, this.env(t, 0.34 * k, 0.002, 0.12, L), 150); this.grain(t, 'lowpass', 900, 0.7, 0.05, this.env(t, 0.2 * k, 0.001, 0.05, L));
  }
  private snare(t: number, vol: number) { const L = this.layer.drum; this.grain(t, 'bandpass', 1750, 0.8, 0.2, this.env(t, vol, 0.002, 0.2, L)); this.osc(t, 'triangle', 210, 0.12, this.env(t, vol * 0.6, 0.002, 0.12, L), 130); }
  private hat(t: number, vol: number) { this.grain(t, 'highpass', 6800, 0.7, 0.045, this.env(t, vol, 0.001, 0.045, this.layer.drum)); }
  private brass(t: number, n: number, len: number) {
    const b = this.c.createBiquadFilter(), g = this.env(t, 0.075, 0.02, len, this.layer.stab); b.type = 'lowpass'; b.Q.value = 1; b.frequency.setValueAtTime(420, t); b.frequency.linearRampToValueAtTime(2100, t + 0.06); b.frequency.exponentialRampToValueAtTime(420, t + len); b.connect(g); for (const c of [-9, 8]) this.osc(t, 'sawtooth', hz(n), len, b).detune.value = c;
  }
  private crash(t: number) { this.grain(t, 'highpass', 3200, 0.5, 1.5, this.env(t, 0.13, 0.004, 1.5, this.bus)); this.osc(t, 'sine', 110, 0.9, this.env(t, 0.42, 0.004, 0.9, this.bus), 34); }
}
