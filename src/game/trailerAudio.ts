class TrailerSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastBeatIdx = -1;

  constructor() {
    try {
      this.muted = localStorage.getItem('vorax_muted') === 'true';
    } catch {
      // ignore
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem('vorax_muted', String(m));
    } catch {
      // ignore
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  public resetTimeline(): void {
    this.lastBeatIdx = -1;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && !this.noiseBuffer) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.8);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  // Triggered every 0.5s beat during trailer playback for epic building score & scene SFX
  public updateTimelineAudio(timeSec: number, isPlaying: boolean): void {
    if (!isPlaying || this.muted) return;
    const beatIdx = Math.floor(timeSec * 2); // 120 BPM half-second pulses
    if (beatIdx === this.lastBeatIdx) return;
    this.lastBeatIdx = beatIdx;

    const ctx = this.ensureContext();
    if (!ctx) return;

    // Epic Cinematic Bass Pulse + Rising Harmony across 6 scenes
    if (timeSec < 5) {
      // Scene 1: Futuristic Lobby subtle synth drone pulse
      if (beatIdx % 2 === 0) this.playSynthNote(55, 0.45, 'sine', 0.11);
      if (Math.abs(timeSec - 4.2) < 0.3) this.playUiConfirm();
    } else if (timeSec < 10) {
      // Scene 2: Airplane engine rumble + heroic horn chord build
      const root = beatIdx % 4 === 0 ? 73.42 : 65.41;
      this.playSynthNote(root, 0.52, 'sawtooth', 0.08, 380);
      if (beatIdx % 2 === 0) this.playWindBurst(0.45, 220, 0.06);
    } else if (timeSec < 14) {
      // Scene 3: Parachute wind rush + soaring synth chord
      this.playWindBurst(0.55, 680, 0.09);
      if (beatIdx % 2 === 0) this.playSynthNote(146.83, 0.55, 'triangle', 0.08, 900);
    } else if (timeSec < 20) {
      // Scene 4: Fast loot pickups & tactical percussion
      this.playSynthNote(110, 0.25, 'triangle', 0.09, 650);
      this.playPickupTick(beatIdx);
    } else if (timeSec < 28) {
      // Scene 5: Intense Battle percussion, gunfire bursts, explosions
      this.playSynthNote(beatIdx % 2 === 0 ? 55 : 65.41, 0.35, 'sawtooth', 0.12, 460);
      if (beatIdx % 2 === 0) this.playGunBurst();
      if (beatIdx === 44 || beatIdx === 50 || beatIdx === 54) this.playExplosion();
    } else if (timeSec <= 30.2) {
      // Scene 6: Quiet battlefield -> heroic victory swell
      if (beatIdx === 56) {
        this.playVictoryChord();
      }
    }
  }

  private playSynthNote(
    freq: number,
    duration: number,
    type: OscillatorType,
    vol: number,
    cutoff = 1200
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playWindBurst(duration: number, centerFreq: number, vol: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private playUiConfirm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      gain.gain.setValueAtTime(0.14, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.26);
    });
  }

  private playPickupTick(idx: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 540 + (idx % 6) * 65;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private playGunBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.09;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.09);
    }
  }

  private playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(75, now + 0.65);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.72);
  }

  private playVictoryChord(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [220, 277.18, 329.63, 440].forEach((f) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 2.15);
    });
  }
}

export const trailerSound = new TrailerSoundEngine();
