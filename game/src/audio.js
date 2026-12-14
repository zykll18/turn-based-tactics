// Tiny synthesized sound effects — no audio files, everything is an
// oscillator envelope. Created lazily on the first user gesture.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export const isMuted = () => muted;

function tone(freq, dur, type = 'triangle', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch { /* audio is decoration; never break the game for it */ }
}

export const sfx = {
  select: () => tone(660, 0.07, 'sine', 0.06),
  step: () => tone(220, 0.06, 'sine', 0.045, 180),
  hit: () => { tone(180, 0.16, 'sawtooth', 0.1, 70); tone(90, 0.2, 'square', 0.06, 50); },
  crit: () => { tone(880, 0.12, 'square', 0.08, 1400); tone(160, 0.22, 'sawtooth', 0.11, 60, 0.03); },
  heal: () => { tone(523, 0.18, 'sine', 0.08); tone(784, 0.24, 'sine', 0.08, null, 0.1); },
  death: () => tone(320, 0.45, 'triangle', 0.1, 60),
  turn: () => tone(440, 0.1, 'sine', 0.05),
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, null, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.1, null, i * 0.16)),
};
