import { GAME_CONFIG } from '../config';

const MUTE_KEY = `${GAME_CONFIG.storageKeyPrefix}muted`;

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    try {
      localStorage.setItem(MUTE_KEY, value ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playClick();
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playClick(): void {
    this.tone(540, 720, 0.06, 'sine', 0.12);
  }

  playStep(): void {
    this.tone(300, 380, 0.055, 'triangle', 0.08);
  }

  playPush(): void {
    this.tone(240, 360, 0.09, 'sine', 0.14);
  }

  playBlocked(): void {
    this.tone(150, 100, 0.08, 'triangle', 0.1);
  }

  playSlice(): void {
    this.tone(720, 1320, 0.09, 'triangle', 0.15);
    this.tone(520, 310, 0.08, 'sine', 0.12, 0.03);
  }

  playMerge(): void {
    this.tone(280, 440, 0.1, 'sine', 0.15);
    this.tone(440, 660, 0.12, 'sine', 0.15, 0.06);
  }

  playWarp(): void {
    this.tone(523.25, 659.25, 0.11, 'sine', 0.15, 0);
    this.tone(659.25, 783.99, 0.11, 'sine', 0.15, 0.06);
    this.tone(783.99, 1046.5, 0.18, 'triangle', 0.15, 0.12);
  }

  playFall(): void {
    this.tone(420, 140, 0.28, 'sine', 0.15, 0);
    this.tone(260, 95, 0.24, 'triangle', 0.12, 0.08);
  }

  playClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.01, 0.24, 'triangle', 0.16, idx * 0.08);
    });
  }
}

export const sound = new SoundManager();
