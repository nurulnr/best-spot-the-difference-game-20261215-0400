// Tiny WebAudio voice: soft wooden clicks, a warm chime for a find,
// a low thud for a miss. No audio files, everything is synthesised.

let context = null;
let muted = false;

function ensureContext() {
  if (!context) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor) context = new AudioCtor();
  }
  if (context && context.state === "suspended") context.resume();
  return context;
}

function tone(freq, when, length, type, gainPeak, slideTo) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + when;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export function soundFound(combo) {
  const base = 660 + Math.min(combo, 8) * 45;
  tone(base, 0, 0.22, "sine", 0.16);
  tone(base * 1.5, 0.06, 0.3, "sine", 0.12);
}

export function soundMiss() {
  tone(150, 0, 0.18, "triangle", 0.14, 95);
}

export function soundHint() {
  tone(1180, 0, 0.16, "sine", 0.08, 1560);
}

export function soundClick() {
  tone(880, 0, 0.07, "triangle", 0.07);
}

export function soundWin() {
  [523, 659, 784, 1046].forEach((freq, i) => tone(freq, i * 0.11, 0.4, "sine", 0.14));
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
