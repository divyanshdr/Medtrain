// Lightweight offline Web Audio API sound effects (zero external files)

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playCorrectSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 523.25, 0, 0.14, 'triangle', 0.08); // C5
  playTone(ctx, 659.25, 0.075, 0.18, 'triangle', 0.09); // E5
  playTone(ctx, 783.99, 0.14, 0.24, 'sine', 0.07); // G5
}

export function playWrongSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 240, 0, 0.14, 'sine', 0.09, 195);
  playTone(ctx, 185, 0.09, 0.2, 'triangle', 0.06, 155);
}

export function playTapSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 440, 0, 0.045, 'sine', 0.04, 340);
}

export function playFlagSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 587.33, 0, 0.09, 'sine', 0.055, 740);
}

export function playNavigateSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 320, 0, 0.04, 'sine', 0.028, 400);
}

export function playFinishSound(enabled: boolean, accuracyPct: number) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (accuracyPct >= 70) {
    // Celebratory warm major-9th arpeggio
    playTone(ctx, 523.25, 0, 0.22, 'triangle', 0.07); // C5
    playTone(ctx, 659.25, 0.08, 0.24, 'triangle', 0.07); // E5
    playTone(ctx, 783.99, 0.16, 0.28, 'triangle', 0.075); // G5
    playTone(ctx, 1046.5, 0.24, 0.42, 'sine', 0.085); // C6
  } else {
    // Encouraging calm completion chime
    playTone(ctx, 392.0, 0, 0.2, 'sine', 0.065); // G4
    playTone(ctx, 493.88, 0.1, 0.24, 'sine', 0.065); // B4
    playTone(ctx, 587.33, 0.2, 0.34, 'triangle', 0.06); // D5
  }
}
