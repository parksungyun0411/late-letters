// 소리는 모두 WebAudio 로 그때그때 만든다.
let context = null;
let on = true;

export const setSound = (value) => { on = value; };

function audio() {
  if (!on) return null;
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return null;
  context ??= new Audio();
  if (context.state === 'suspended') context.resume().catch(() => {}); // 새로 고치거나 떠나면 거부된다
  return context;
}

function tone(ctx, pitch, at, length, volume, type = 'triangle') {
  const wave = ctx.createOscillator();
  const gain = ctx.createGain();
  wave.type = type;
  wave.frequency.value = pitch;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  wave.connect(gain).connect(ctx.destination);
  wave.start(at);
  wave.stop(at + length + 0.02);
}

function rustle(ctx, at, length, volume, low) {
  const size = Math.floor(ctx.sampleRate * length);
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 2;
  const noise = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  noise.buffer = buffer;
  filter.type = low ? 'lowpass' : 'bandpass';
  filter.frequency.value = low ? 500 : 2600;
  gain.gain.value = volume;
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(at);
}

const PITCH = [523.25, 659.25, 783.99]; // 깃발마다 다른 음

/** 배달 결과에 맞는 소리. */
export function playEvents(events) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  if (events[0].type === 'washed') {
    rustle(ctx, now, 0.5, 0.22, true);
    return;
  }
  rustle(ctx, now, 0.09, 0.12, false);
  const flag = events.find((e) => e.type === 'flag');
  if (flag) tone(ctx, PITCH[flag.after], now + 0.19, 0.32, 0.13);
  else tone(ctx, 196, now + 0.12, 0.1, 0.07);
  events.find((e) => e.type === 'write')?.letters.forEach((_, i) => rustle(ctx, now + 0.34 + i * 0.05, 0.05, 0.08, false));
}

export function playSettled(flag) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime + 0.4;
  [1, 1.25, 1.5, 2].forEach((step, i) => tone(ctx, (PITCH[flag] / 2) * step, now + i * 0.09, 0.7, 0.1));
}

export function playStuck() {
  const ctx = audio();
  if (!ctx) return;
  tone(ctx, 220, ctx.currentTime + 0.3, 0.25, 0.09);
  tone(ctx, 185, ctx.currentTime + 0.5, 0.4, 0.09);
}
