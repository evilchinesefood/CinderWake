/** All sound is synthesized, so there are no audio files to download. */
type Name = 'tap' | 'order' | 'deny' | 'trained' | 'built' | 'alert' | 'shot' | 'blast' | 'death' | 'win' | 'lose' | 'upgrade';
let ctx: AudioContext | null = null, master: GainNode, noise: AudioBuffer, drone: GainNode | null = null;
let on = true;
const last: Partial<Record<Name, number>> = {};
const GAP: Partial<Record<Name, number>> = { shot: 0.07, death: 0.09, blast: 0.12, trained: 0.3, alert: 6 };

/** Phones only allow sound after a touch, so call this from a tap. */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
export function setSound(v: boolean) { on = v; if (ctx) master.gain.setTargetAtTime(v ? 0.5 : 0, ctx.currentTime, 0.05); }
export function suspend(v: boolean) { if (ctx) void (v ? ctx.suspend() : ctx.resume()).catch(() => {}); }

function tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = 'sine', at = 0) {
  const t = ctx!.currentTime + at, o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
}
function hiss(freq: number, len: number, vol: number) {
  const t = ctx!.currentTime, s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len);
}
export function play(n: Name, vol = 1) {
  if (!ctx || !on || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (now - (last[n] ?? -99) < (GAP[n] ?? 0.03)) return;
  last[n] = now;
  switch (n) {
    case 'tap': tone(520, 700, 0.05, 0.12, 'triangle'); break;
    case 'order': tone(300, 420, 0.07, 0.14, 'triangle'); break;
    case 'deny': tone(170, 120, 0.14, 0.16, 'square'); break;
    case 'trained': tone(440, 440, 0.09, 0.09, 'triangle'); tone(660, 660, 0.12, 0.09, 'triangle', 0.07); break;
    case 'built': tone(220, 330, 0.18, 0.14, 'triangle'); tone(495, 495, 0.25, 0.1, 'sine', 0.13); break;
    case 'upgrade': [330, 415, 554].forEach((f, i) => tone(f, f, 0.3, 0.1, 'triangle', i * 0.1)); break;
    case 'alert': tone(620, 420, 0.2, 0.16, 'sawtooth'); tone(620, 420, 0.2, 0.16, 'sawtooth', 0.26); break;
    case 'shot': tone(700 + Math.random() * 300, 160, 0.06, 0.05 * vol, 'sawtooth'); break;
    case 'blast': hiss(900, 0.4, 0.4 * vol); tone(90, 34, 0.35, 0.3 * vol); break;
    case 'death': hiss(1600, 0.16, 0.16 * vol); break;
    case 'win': [220, 277, 330, 440].forEach((f, i) => tone(f, f, 0.9, 0.13, 'triangle', i * 0.16)); break;
    case 'lose': [220, 196, 165, 110].forEach((f, i) => tone(f, f * 0.97, 0.9, 0.14, 'triangle', i * 0.22)); break;
  }
}
/** Low background hum during a match. */
export function ambience(v: boolean) {
  if (!ctx) return;
  if (v && !drone) {
    drone = ctx.createGain(); drone.gain.value = 0; drone.gain.setTargetAtTime(0.05, ctx.currentTime, 3);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170; f.connect(drone); drone.connect(master);
    for (const h of [55, 55.4, 82.1]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); }
  } else if (drone) drone.gain.setTargetAtTime(v ? 0.05 : 0, ctx.currentTime, 0.6);
}
