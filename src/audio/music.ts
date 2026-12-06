import { sfx } from './sfx';

/**
 * Optional background music from public/audio/music.mp3.
 * Routed through Web Audio so the volume works on iOS (HTMLAudio volume is read-only there).
 */
class Music {
  available = false;
  private el: HTMLAudioElement | null = null;
  private gain: GainNode | null = null;
  private wanted = false;
  private readonly level = 0.32;

  async init(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const type = res.headers.get('content-type') ?? '';
      this.available = res.ok && !type.includes('text/html');
    } catch {
      this.available = false;
    }
    if (this.available) {
      this.el = new Audio(url);
      this.el.loop = true;
      this.el.preload = 'auto';
      this.el.setAttribute('playsinline', '');
    }
    return this.available;
  }

  /** Needs sfx.unlock() to have run in a user gesture first. */
  private connect(): boolean {
    if (this.gain) return true;
    const ctx = sfx.ctx;
    if (!ctx || !this.el || !sfx.output) return false;
    const src = ctx.createMediaElementSource(this.el);
    this.gain = ctx.createGain();
    this.gain.gain.value = 0.001;
    src.connect(this.gain);
    this.gain.connect(sfx.output);
    return true;
  }

  play(): void {
    this.wanted = true;
    if (!this.available || !this.el || !this.connect() || !this.gain || !sfx.ctx) return;
    const now = sfx.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(Math.max(this.gain.gain.value, 0.001), now);
    this.gain.gain.exponentialRampToValueAtTime(this.level, now + 1.6);
    void this.el.play().catch(() => {});
  }

  stop(): void {
    this.wanted = false;
    this.fadeOut();
  }

  /** Pause for backgrounding without forgetting that music is wanted. */
  pauseForHidden(): void {
    this.fadeOut(0.1);
  }

  resumeIfWanted(): void {
    if (this.wanted) this.play();
  }

  private fadeOut(seconds = 0.5): void {
    if (!this.el || !this.gain || !sfx.ctx) {
      this.el?.pause();
      return;
    }
    const now = sfx.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(Math.max(this.gain.gain.value, 0.001), now);
    this.gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    const el = this.el;
    window.setTimeout(() => {
      if (!this.wanted || document.hidden) el.pause();
    }, seconds * 1000 + 50);
  }
}

export const music = new Music();
