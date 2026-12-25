// Fogbell Post Road — tiny WebAudio soundscape: waves, gulls, bells.
// Everything is synthesized; no audio files, no network.

let ctx = null;
let master = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startWaves();
  } catch { ctx = null; }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function startWaves() {
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 520;
  const gain = ctx.createGain(); gain.gain.value = 0.16;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain); lfoGain.connect(gain.gain);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(); lfo.start();
}

function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  pickup() { tone(880, 0.18, 'triangle', 0.22); tone(1318, 0.26, 'triangle', 0.18, 0.09); },
  board() { tone(392, 0.22, 'triangle', 0.18); tone(523, 0.3, 'triangle', 0.16, 0.1); },
  splash() { tone(300, 0.3, 'sine', 0.1, 0, 140); },
  denied() { tone(196, 0.24, 'square', 0.07); },
  bell(step = 0) {
    const base = [523.25, 587.33, 659.25][step % 3];
    [1, 2.02, 2.94, 4.2].forEach((mult, i) => {
      tone(base * mult, 2.6 - i * 0.45, 'sine', 0.24 / (i + 1));
    });
    tone(base / 2, 3.2, 'sine', 0.12);
  },
  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.9, 'triangle', 0.2, i * 0.16));
    [0, 1, 2].forEach(i => setTimeout(() => sfx.bell(i), 500 + i * 420));
  },
  gull() { tone(1450, 0.32, 'sine', 0.045, 0, 980); },
};
