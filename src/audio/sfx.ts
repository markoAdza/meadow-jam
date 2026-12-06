/**
 * Synthesized sound effects (Web Audio). No sample files: everything is tuned here.
 * Rules (ui-sound-design): one AudioContext, never ramp gain to 0 (use 0.001),
 * capture `now` once per sound, exponential envelopes, gains well under 0.8.
 */

// C-major pentatonic from C5 upwards: rising pitch = rising reward.
const PENTA = [523.25, 587.33, 659.26, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093, 2349.32, 2637.02];

type Wave = OscillatorType;

interface ToneOpts {
  freq: number;
  type?: Wave;
  at?: number;
  attack?: number;
  decay?: number;
  gain?: number;
  glideTo?: number;
  glideTime?: number;
  detune?: number;
  reverb?: number;
}

class Sfx {
  ctx: AudioContext | null = null;
  enabled = true;
  private out!: GainNode;
  private dry!: GainNode;
  private wet!: GainNode;
  private noiseBuf: AudioBuffer | null = null;

  /** Must be called from a user gesture (first tap). Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      try {
        // Mix with her own music (Spotify etc.) and respect the silent switch on iOS.
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = 'ambient';
      } catch {
        /* not supported */
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.build(this.ctx);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  suspend(): void {
    if (this.ctx?.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** Destination for other audio (music) that should share the master chain. */
  get output(): AudioNode | null {
    return this.ctx ? this.out : null;
  }

  private build(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);

    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(comp);

    this.dry = ctx.createGain();
    this.dry.connect(this.out);

    // Small, warm room so chimes feel soft rather than clinical.
    const convolver = ctx.createConvolver();
    convolver.buffer = this.impulse(ctx, 1.3, 2.8);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.5;
    this.wet.connect(convolver);
    convolver.connect(this.out);

    const len = Math.floor(ctx.sampleRate * 0.5);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  private ready(): AudioContext | null {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(ctx: AudioContext, o: ToneOpts): void {
    const t = o.at ?? ctx.currentTime;
    const attack = o.attack ?? 0.004;
    const decay = o.decay ?? 0.2;
    const peak = o.gain ?? 0.2;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t);
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);
    if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo, t + (o.glideTime ?? decay * 0.6));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + attack + decay);
    osc.connect(g);
    g.connect(this.dry);
    if (o.reverb) {
      const send = ctx.createGain();
      send.gain.value = o.reverb;
      g.connect(send);
      send.connect(this.wet);
    }
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  private noise(ctx: AudioContext, at: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1, sweepTo?: number): void {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.01, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.dry);
    src.start(at);
    src.stop(at + dur + 0.02);
  }

  /** Soft marimba-like note: sine body + quick 4th-harmonic "mallet" + reverb tail. */
  private mallet(ctx: AudioContext, freq: number, at: number, gain: number, decay = 0.9): void {
    this.tone(ctx, { freq, at, attack: 0.003, decay, gain, reverb: 0.35 });
    this.tone(ctx, { freq: freq * 4, at, attack: 0.002, decay: 0.09, gain: gain * 0.22 });
    this.tone(ctx, { freq: freq * 2.01, at, attack: 0.002, decay: decay * 0.4, gain: gain * 0.12 });
  }

  // ───────────── the palette of game sounds ─────────────

  /** UI tap. */
  tap(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 720, glideTo: 520, glideTime: 0.04, at: now, attack: 0.002, decay: 0.06, gain: 0.08 });
  }

  toggle(on: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const [a, b] = on ? [PENTA[5], PENTA[7]] : [PENTA[7], PENTA[5]];
    this.tone(ctx, { freq: a, at: now, attack: 0.002, decay: 0.07, gain: 0.07 });
    this.tone(ctx, { freq: b, at: now + 0.06, attack: 0.002, decay: 0.09, gain: 0.07 });
  }

  /** A parent sets off: a soft rising boop and a little roll of cart wheels. */
  exit(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 420, glideTo: 640, glideTime: 0.09, at: now, attack: 0.003, decay: 0.1, gain: 0.13 });
    this.noise(ctx, now + 0.02, 0.22, 0.035, 'bandpass', 700, 1.2, 1400);
  }

  /** Blocked: a woody bonk, then a swish as it turns around. */
  bump(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 210, glideTo: 130, glideTime: 0.07, at: now, attack: 0.002, decay: 0.12, gain: 0.26 });
    this.tone(ctx, { freq: 520, type: 'triangle', at: now, attack: 0.001, decay: 0.04, gain: 0.05 });
    this.noise(ctx, now + 0.16, 0.14, 0.04, 'bandpass', 900, 0.9, 2600);
  }

  /** A sleepy parent ignores the tap. */
  sleepy(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 300, glideTo: 240, glideTime: 0.25, at: now, attack: 0.02, decay: 0.3, gain: 0.08 });
  }

  /** Ice cracks: a few glassy tinkles. */
  crack(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [2637, 3136, 2349].forEach((f, k) => this.tone(ctx, { freq: f, at: now + k * 0.035, attack: 0.001, decay: 0.12, gain: 0.04, reverb: 0.3 }));
    this.noise(ctx, now, 0.08, 0.05, 'highpass', 5000, 0.8);
  }

  /** A baby hops into a seat; fuller carts pop a little higher. */
  hop(seat: number, delay = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const f = PENTA[Math.min(PENTA.length - 1, 2 + seat)];
    this.tone(ctx, { freq: f * 0.5, glideTo: f * 0.75, glideTime: 0.05, at, attack: 0.002, decay: 0.07, gain: 0.09 });
  }

  /** A family heads home: a mallet chime that climbs with the chain. */
  home(combo: number, delay = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const start = Math.min(Math.max(combo - 1, 0), 6);
    this.mallet(ctx, PENTA[start], at, 0.17);
    this.mallet(ctx, PENTA[start + 2], at + 0.08, 0.14);
    if (combo >= 3) this.shimmer(ctx, at + 0.16, 0.4);
  }

  /** A tiny call per family, for taps on the home meadow. */
  chirp(species: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const calls: [number, number, OscillatorType][] = [
      [620, 480, 'sawtooth'], // duck
      [1300, 1700, 'sine'], // bunny
      [700, 980, 'triangle'], // cat
      [900, 1200, 'triangle'], // fox
      [260, 340, 'square'], // frog
      [180, 150, 'triangle'], // bear
      [1500, 1300, 'sine'], // hedgehog
      [2100, 2600, 'sine'], // mouse
    ];
    const [a, b, type] = calls[species] ?? calls[0];
    const gain = type === 'sawtooth' || type === 'square' ? 0.035 : 0.09;
    this.tone(ctx, { freq: a, glideTo: b, glideTime: 0.08, type, at: now, attack: 0.005, decay: 0.12, gain });
    this.tone(ctx, { freq: a * 1.05, glideTo: b * 1.05, glideTime: 0.06, type, at: now + 0.12, attack: 0.005, decay: 0.09, gain: gain * 0.8 });
  }

  private shimmer(ctx: AudioContext, at: number, dur: number): void {
    this.noise(ctx, at, dur, 0.022, 'highpass', 6500, 0.7);
  }

  /** Level won: a sparkling arpeggio. */
  win(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 2, 4, 5, 7, 9].forEach((n, k) => this.mallet(ctx, PENTA[n], now + 0.1 + k * 0.07, 0.13, 0.8));
    this.shimmer(ctx, now + 0.2, 0.9);
  }

  /** Stuck or out of taps: three soft falling notes. */
  stuck(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [3, 2, 0].forEach((n, k) => this.mallet(ctx, PENTA[n] / 2, now + k * 0.17, 0.15, 1.1));
  }

  /** Daily goal finished, achievement ready. */
  goal(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.mallet(ctx, PENTA[7], now, 0.13, 0.8);
    this.mallet(ctx, PENTA[9], now + 0.09, 0.13, 0.9);
  }

  /** A note was found. */
  found(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 2, 3, 5].forEach((n, k) => this.mallet(ctx, PENTA[n], now + k * 0.1, 0.13, 1.0));
  }

  /** Acorns collected or spent. */
  coins(n = 3): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let k = 0; k < n; k++) this.tone(ctx, { freq: PENTA[6 + (k % 3)], at: now + k * 0.05, attack: 0.002, decay: 0.08, gain: 0.06 });
  }

  undo(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 1100, glideTo: 620, glideTime: 0.1, at: now, attack: 0.003, decay: 0.12, gain: 0.08 });
  }

  /** Shuffle and extra spot: a soft airy whoosh. */
  whoosh(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.noise(ctx, now, 0.28, 0.07, 'bandpass', 500, 0.9, 2400);
  }

  /** Lift out: a rising bubble. */
  lift(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.tone(ctx, { freq: 500, glideTo: 1400, glideTime: 0.2, at: now, attack: 0.01, decay: 0.24, gain: 0.08, reverb: 0.2 });
  }
}

export const sfx = new Sfx();
