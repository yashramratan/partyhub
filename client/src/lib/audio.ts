class SoundFX {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration = 0.1,
    type: OscillatorType = "sine",
    gainVal = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Ignore audio errors
    }
  }

  tap(): void {
    this.tone(540, 0.045, "triangle", 0.05, 0);
  }

  wheelTick(): void {
    this.tone(860, 0.025, "triangle", 0.045, 0);
  }

  bombTick(urgency = 0): void {
    const freq = 580 + Math.min(1, Math.max(0, urgency)) * 520;
    this.tone(freq, 0.045, "square", 0.04, 0);
  }

  explosion(): void {
    this.tone(110, 0.35, "sawtooth", 0.14, 0);
    this.tone(72, 0.42, "sawtooth", 0.12, 0.06);
  }

  guessed(): void {
    this.tone(587.33, 0.09, "triangle", 0.1, 0);
    this.tone(880, 0.14, "triangle", 0.12, 0.06);
  }

  skipped(): void {
    this.tone(320, 0.11, "sine", 0.08, 0);
    this.tone(240, 0.12, "sine", 0.07, 0.05);
  }

  tick(): void {
    this.tone(720, 0.05, "sine", 0.05, 0);
  }

  wrong(): void {
    this.tone(320, 0.11, "sine", 0.08, 0);
    this.tone(240, 0.14, "sine", 0.08, 0.06);
  }

  buzzer(): void {
    this.tone(220, 0.2, "sawtooth", 0.1, 0);
    this.tone(175, 0.28, "sawtooth", 0.1, 0.14);
  }

  victory(): void {
    this.tone(523.25, 0.12, "triangle", 0.1, 0);
    this.tone(659.25, 0.12, "triangle", 0.1, 0.1);
    this.tone(783.99, 0.14, "triangle", 0.1, 0.2);
    this.tone(1046.5, 0.28, "triangle", 0.12, 0.32);
  }
}

export const sfx = new SoundFX();
