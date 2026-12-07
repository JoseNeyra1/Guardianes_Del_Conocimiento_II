class SoundEffects {
  private ctx: AudioContext | null = null;

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak: number = 0.12
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  swordSlash(): void {
    this.tone(360, 110, 0.11, 'sawtooth', 0.09);
  }

  dash(): void {
    this.tone(220, 520, 0.09, 'sine', 0.1);
  }

  enemyHit(): void {
    this.tone(190, 75, 0.08, 'square', 0.09);
  }

  playerHurt(): void {
    this.tone(150, 55, 0.22, 'sawtooth', 0.15);
  }

  bushSpawn(): void {
    this.tone(280, 410, 0.12, 'triangle', 0.06);
  }

  puzzleStepOk(): void {
    this.tone(440, 660, 0.14, 'sine', 0.11);
  }

  puzzleSolved(): void {
    this.tone(523, 784, 0.18, 'triangle', 0.13);
    setTimeout(() => this.tone(659, 1046, 0.24, 'triangle', 0.13), 110);
  }

  puzzleFail(): void {
    this.tone(210, 95, 0.25, 'sawtooth', 0.13);
  }

  bossShot(): void {
    this.tone(310, 150, 0.09, 'triangle', 0.06);
  }

  bossShieldLock(): void {
    this.tone(240, 480, 0.3, 'sine', 0.14);
  }

  bossVulnerable(): void {
    this.tone(620, 260, 0.28, 'sawtooth', 0.15);
  }

  // ---------------- v0.6 ----------------
  wolfHowl(): void {
    this.tone(300, 620, 0.22, 'sine', 0.07);
  }

  crowCaw(): void {
    this.tone(900, 420, 0.1, 'square', 0.05);
  }

  pickup(): void {
    this.tone(880, 1320, 0.07, 'sine', 0.06);
  }

  levelUp(): void {
    this.tone(392, 784, 0.16, 'triangle', 0.13);
    setTimeout(() => this.tone(523, 1046, 0.2, 'triangle', 0.13), 120);
    setTimeout(() => this.tone(659, 1318, 0.28, 'triangle', 0.12), 240);
  }

  shieldBlock(): void {
    this.tone(700, 300, 0.08, 'square', 0.08);
  }

  shieldPerfect(): void {
    this.tone(1200, 600, 0.14, 'triangle', 0.13);
  }

  skillCast(): void {
    this.tone(260, 900, 0.16, 'sawtooth', 0.09);
  }

  skillCharge(): void {
    this.tone(200, 420, 0.1, 'sine', 0.05);
  }

  noMana(): void {
    this.tone(160, 120, 0.1, 'square', 0.06);
  }

  explosion(): void {
    this.tone(140, 40, 0.4, 'sawtooth', 0.18);
  }

  coin(): void {
    this.tone(1040, 1560, 0.08, 'square', 0.05);
  }

  /** v0.9.0: revólver del pistolero. */
  gunShot(): void {
    this.tone(980, 110, 0.07, 'square', 0.08);
  }

  reload(): void {
    this.tone(700, 520, 0.05, 'square', 0.05);
  }

  lasso(): void {
    this.tone(520, 180, 0.12, 'sine', 0.08);
  }

  ricochet(): void {
    this.tone(1700, 2600, 0.07, 'triangle', 0.07);
  }

  heal(): void {
    this.tone(440, 880, 0.24, 'sine', 0.1);
  }
}

export const sfx = new SoundEffects();
