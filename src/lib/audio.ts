let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    sharedCtx = new AudioCtor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => undefined);
  }
  return sharedCtx;
}

function playTone(frequency: number, durationSec: number, volume = 0.08, delaySec = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playScanBeep() {
  playTone(1046, 0.09, 0.09, 0);
}

export function playUnknownBeep() {
  playTone(320, 0.14, 0.08, 0);
}

export function playAlertChime(severity: 'critical' | 'warning') {
  if (severity === 'critical') {
    playTone(580, 0.12, 0.09, 0);
    playTone(440, 0.18, 0.09, 0.14);
  } else {
    playTone(660, 0.11, 0.07, 0);
    playTone(784, 0.12, 0.07, 0.12);
  }
}
