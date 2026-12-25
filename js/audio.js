// أصوات لطيفة باستخدام WebAudio API بدون ملفات خارجية
let ctx = null;
let muted = false;

export function setMuted(val) {
  muted = !!val;
}

export function isMuted() {
  return muted;
}

function getCtx() {
  if (muted) return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playPick() {
  tone(520, 0.08, "sine", 0.06);
}

export function playSnap() {
  tone(587.33, 0.12, "triangle", 0.09, 0);
  tone(880.0, 0.18, "sine", 0.08, 0.07);
}

export function playDropFree() {
  tone(659.25, 0.11, "sine", 0.07, 0);
}

export function playSoftMiss() {
  tone(320, 0.1, "sine", 0.04, 0);
}

export function playWaveDone() {
  [523.25, 659.25, 783.99].forEach((f, i) => tone(f, 0.18, "triangle", 0.08, i * 0.08));
}

export function playRoomDone() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.28, "triangle", 0.09, i * 0.1));
}
