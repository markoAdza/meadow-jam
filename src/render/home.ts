/**
 * The home meadow on the home screen: decorations she earns or buys, and the families she has
 * brought home wandering about, each dressed in its own look and wearing its name.
 * Tap a family and it hops; tap an empty decor spot to shop for it.
 */
import { HONEY, INK, themeLook, type ThemeLook } from '../config/theme';
import { DECOR } from '../game/cosmetics';
import { emptyLook, type FamilyLook } from '../game/profile';
import { clamp01, easeOutCubic } from './ease';
import { paintNameTag, paintTrailBit } from './outfits';
import { drawCritter } from './sprites';

export interface HomeHooks {
  onTapDecor(id: string, owned: boolean): void;
  onTapFamily(species: number): void;
}

interface Wanderer {
  species: number;
  babies: number;
  x: number;
  y: number;
  tx: number;
  speed: number;
  wait: number;
  face: 1 | 3;
  hopAt: number;
  phase: number;
  /** Name-pill opacity: names fade out where they would overlap a nearer family's. */
  nameA: number;
  /** Where the name pill is centered, kept on screen. */
  nameX: number;
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class HomeView {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private look: ThemeLook = themeLook('spring');
  private owned = new Set<string>();
  private looks: FamilyLook[] = [];
  private fam: Wanderer[] = [];
  private bg: HTMLCanvasElement | null = null;
  private running = false;
  private visible = false;
  private last = 0;
  private lastNames = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: HomeHooks,
  ) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (e) => this.onPointer(e));
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  set(theme: string, owned: string[], looks: FamilyLook[], rescued: number[]): void {
    this.look = themeLook(theme);
    this.owned = new Set(owned);
    this.looks = looks;
    this.bg = null;
    // Up to 8 families, shared out by how many babies of each kind she brought home.
    const total = rescued.reduce((a, n) => a + (n ?? 0), 0);
    // Before any family is home, a duck and a bunny wait to meet her.
    const want: number[] = total > 0 ? [] : [0, 1];
    if (total > 0) {
      const slots = Math.min(8, 1 + Math.floor(total / 12));
      const order = rescued.map((n, i) => [n ?? 0, i]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]);
      for (const [, i] of order) if (want.length < slots) want.push(i);
      let k = 0;
      while (want.length < slots && order.length) want.push(order[k++ % order.length][1]);
    }
    const keep = this.fam.filter((f) => want.includes(f.species));
    this.fam = want.map((sp, i) => {
      const prev = keep.find((f) => f.species === sp);
      if (prev) keep.splice(keep.indexOf(prev), 1);
      return (
        prev ?? {
          species: sp,
          babies: 1 + (i % 3),
          x: 0.1 + Math.random() * 0.8,
          y: 0.62 + ((i * 0.37) % 1) * 0.28,
          tx: Math.random(),
          speed: 0.035 + Math.random() * 0.03,
          wait: Math.random() * 3,
          face: 1,
          hopAt: -9,
          phase: Math.random() * 6,
          nameA: 0,
          nameX: 0,
        }
      );
    });
    this.fam.sort((a, b) => a.y - b.y);
    this.kick();
  }

  show(on: boolean): void {
    this.visible = on;
    if (on) {
      this.resize();
      this.kick();
    }
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.W = r.width;
    this.H = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.bg = null;
    this.kick();
  }

  private kick(): void {
    if (this.running || !this.visible) return;
    this.running = true;
    this.last = performance.now() / 1000;
    requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - this.last);
    this.last = t;
    this.step(dt, t);
    this.draw(t);
    if (this.visible && !document.hidden && !reduced()) requestAnimationFrame(this.frame);
    else this.running = false;
  };

  private step(dt: number, t: number): void {
    for (const f of this.fam) {
      if (f.wait > 0) {
        f.wait -= dt;
        continue;
      }
      const d = f.tx - f.x;
      if (Math.abs(d) < 0.01) {
        f.wait = 1.5 + Math.random() * 4;
        f.tx = 0.08 + Math.random() * 0.84;
        continue;
      }
      f.face = d > 0 ? 1 : 3;
      f.x += Math.sign(d) * Math.min(Math.abs(d), f.speed * dt);
      f.phase += dt * 9;
    }
    void t;
  }

  private onPointer(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    // Families first (they're on top).
    for (const f of [...this.fam].reverse()) {
      const fx = f.x * this.W;
      const fy = f.y * this.H;
      if (Math.hypot(x - fx, y - (fy - this.unit() * 0.32)) < this.unit() * 0.55) {
        f.hopAt = performance.now() / 1000;
        this.hooks.onTapFamily(f.species);
        this.kick();
        return;
      }
    }
    for (const d of DECOR) {
      const dx = d.x * this.W;
      const dy = d.y * this.H;
      const visible = this.owned.has(d.id) || DECOR.filter((e) => !this.owned.has(e.id) && e.price !== null).slice(0, 2).includes(d);
      if (visible && Math.hypot(x - dx, y - dy) < this.unit() * 0.7) {
        this.hooks.onTapDecor(d.id, this.owned.has(d.id));
        return;
      }
    }
  }

  private unit(): number {
    return Math.min(this.W / 8, this.H / 4.6);
  }

  private draw(t: number): void {
    const ctx = this.ctx;
    if (this.W === 0) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.bg) this.bg = this.paintStatic();
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.drawImage(this.bg, 0, 0, this.W, this.H);
    const u = this.unit();

    const still = reduced();
    // Windmill blades turn slowly.
    if (this.owned.has('windmill')) {
      const d = DECOR.find((x) => x.id === 'windmill')!;
      this.blades(d.x * this.W, d.y * this.H - u * 0.55, u * 0.55, still ? 0.3 : t * 0.6);
    }
    // The kite and the balloon drift a little.
    for (const d of DECOR) {
      if (!d.sky || d.id === 'rainbow' || !this.owned.has(d.id)) continue;
      const k = d.id === 'kite' ? 1 : 0.5;
      const dx = still ? 0 : Math.sin(t * 0.7 * k + d.x * 9) * u * 0.08;
      const dy = still ? 0 : Math.sin(t * 0.9 * k + d.x * 5) * u * 0.05;
      ctx.save();
      if (d.id === 'kite') {
        ctx.translate(d.x * this.W + dx, d.y * this.H + dy);
        ctx.rotate(still ? 0 : Math.sin(t * 1.1) * 0.08);
        paintDecor(ctx, d.id, 0, 0, u);
      } else paintDecor(ctx, d.id, d.x * this.W + dx, d.y * this.H + dy, u);
      ctx.restore();
    }

    this.placeNames(u, still);
    for (const f of this.fam) {
      const x = f.x * this.W;
      const y = f.y * this.H;
      const look = this.looks[f.species] ?? emptyLook();
      const walking = f.wait <= 0 && !still;
      const hk = clamp01((t - f.hopAt) / 0.45);
      const hop = hk < 1 ? Math.sin(hk * Math.PI) * u * 0.35 : 0;
      const r = u * 0.2;
      // Babies trail behind, in the family's neckwear.
      for (let b = f.babies - 1; b >= 0; b--) {
        const bx = x - (f.face === 1 ? 1 : -1) * u * (0.4 + b * 0.27);
        drawCritter(
          ctx,
          f.species,
          bx,
          y,
          r * 0.62,
          { baby: true, heading: f.face, look: f.face, neck: look.neck, blink: !still && this.blinking(t, f.phase + b + 1) },
          this.dpr,
          walking ? f.phase + 1.3 * (b + 1) : null,
          walking || still ? undefined : this.breath(t, f.phase + b + 1, 0.03),
        );
      }
      drawCritter(
        ctx,
        f.species,
        x,
        y - hop,
        r,
        { heading: f.face, look: f.face, hat: look.hat, neck: look.neck, face: look.face, blink: !still && this.blinking(t, f.phase) },
        this.dpr,
        walking ? f.phase : null,
        walking || still ? undefined : this.breath(t, f.phase, 0.022),
      );
      // Its name, when it wears a tag and has one.
      if (look.tag && look.name && f.nameA > 0.01) {
        ctx.save();
        ctx.globalAlpha = f.nameA;
        paintNameTag(ctx, look.tag, f.nameX, y - hop - r * 4.1, this.namePx(u), look.name);
        ctx.restore();
      }
      // A tap puffs up a little of the family's trail.
      if (hk < 1 && hk > 0) {
        ctx.save();
        ctx.globalAlpha = 1 - hk;
        const hy = y - r * 3.6 - easeOutCubic(hk) * u * 0.3;
        paintTrailBit(ctx, look.trail ?? 'hearts', x, hy, u * 0.09, 0);
        paintTrailBit(ctx, look.trail ?? 'hearts', x - u * 0.16, hy + u * 0.12, u * 0.06, -0.4);
        paintTrailBit(ctx, look.trail ?? 'hearts', x + u * 0.16, hy + u * 0.1, u * 0.06, 0.4);
        ctx.restore();
      }
    }
  }

  private namePx(u: number): number {
    return Math.max(9, Math.round(u * 0.15));
  }

  /** Nearer families keep their names; a name that would overlap one fades out until they part. */
  private placeNames(u: number, still: boolean): void {
    const ctx = this.ctx;
    const px = this.namePx(u);
    ctx.font = `800 ${px}px Nunito, sans-serif`;
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const dt = Math.min(0.05, Math.max(0, performance.now() / 1000 - this.lastNames));
    this.lastNames = performance.now() / 1000;
    for (const f of [...this.fam].sort((a, b) => b.y - a.y)) {
      const look = this.looks[f.species] ?? emptyLook();
      let want = 0;
      if (look.tag && look.name) {
        const w = ctx.measureText(look.name).width + px * 2.3;
        const cx = Math.max(w / 2 + 4, Math.min(this.W - w / 2 - 4, f.x * this.W));
        f.nameX = cx;
        const cy = f.y * this.H - u * 0.2 * 4.1;
        const box = { x0: cx - w / 2 - 2, x1: cx + w / 2 + 2, y0: cy - px, y1: cy + px };
        if (!placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) {
          placed.push(box);
          want = 1;
        }
      }
      f.nameA = still ? want : f.nameA + (want - f.nameA) * Math.min(1, dt * 6);
    }
  }

  private breath(t: number, ph: number, amp: number): { sx: number; sy: number } {
    const s = Math.sin(t * 2.1 + ph);
    return { sx: 1 - s * amp * 0.6, sy: 1 + s * amp };
  }

  private blinking(t: number, ph: number): boolean {
    const period = 3.2 + (ph % 1) * 2.8;
    return (t + ph * 7) % period < 0.13;
  }

  // ───────── static scene ─────────

  private paintStatic(): HTMLCanvasElement {
    const L = this.look;
    const c = document.createElement('canvas');
    c.width = Math.round(this.W * this.dpr);
    c.height = Math.round(this.H * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    const W = this.W;
    const H = this.H;
    const sky = g.createLinearGradient(0, 0, 0, H * 0.5);
    sky.addColorStop(0, L.sky);
    sky.addColorStop(1, L.bgTop);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    if (this.owned.has('rainbow')) this.rainbow(g, W * 0.5, H * 0.5, Math.min(W * 0.42, H * 0.46));

    // Hills.
    g.fillStyle = L.bgBottom;
    g.beginPath();
    g.moveTo(0, H * 0.42);
    g.bezierCurveTo(W * 0.25, H * 0.26, W * 0.45, H * 0.4, W * 0.62, H * 0.33);
    g.bezierCurveTo(W * 0.8, H * 0.26, W * 0.92, H * 0.34, W, H * 0.3);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    g.fillStyle = L.hill ?? L.pad;
    g.beginPath();
    g.moveTo(0, H * 0.5);
    g.bezierCurveTo(W * 0.3, H * 0.42, W * 0.6, H * 0.52, W, H * 0.44);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    // Soft ground fading into the page.
    const fade = g.createLinearGradient(0, H * 0.75, 0, H);
    fade.addColorStop(0, L.dark ? 'rgba(30,42,62,0)' : 'rgba(244,239,216,0)');
    fade.addColorStop(1, L.dark ? 'rgba(30,42,62,0.9)' : 'rgba(244,239,216,1)');
    g.fillStyle = fade;
    g.fillRect(0, H * 0.75, W, H * 0.25);

    const u = this.unit();
    // Only the next two things to buy get a hint spot, so a new meadow isn't cluttered.
    const hints = new Set(
      DECOR.filter((d) => !this.owned.has(d.id) && d.price !== null)
        .slice(0, 2)
        .map((d) => d.id),
    );
    // Back to front, so nearer things overlap farther ones.
    for (const d of [...DECOR].sort((a, b) => a.y - b.y)) {
      const x = d.x * W;
      const y = d.y * H;
      if (!this.owned.has(d.id)) {
        if (!hints.has(d.id)) continue;
        g.strokeStyle = L.dark ? 'rgba(234,230,214,0.35)' : 'rgba(46,58,75,0.22)';
        g.lineWidth = 1.5;
        g.setLineDash([3, 4]);
        g.beginPath();
        g.arc(x, y - u * 0.15, u * 0.28, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = g.strokeStyle;
        g.font = `700 ${Math.round(u * 0.3)}px Nunito, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('+', x, y - u * 0.14);
        continue;
      }
      // The kite and the balloon are drawn live, so they can drift.
      if (d.sky && d.id !== 'rainbow') continue;
      paintDecor(g, d.id, x, y, u);
    }
    return c;
  }

  private rainbow(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const cols = ['#F3A6BC', '#F6CF4E', '#8CC46E', '#86A9D8', '#A994D8'];
    g.save();
    g.globalAlpha = 0.55;
    g.lineWidth = r * 0.07;
    cols.forEach((c, i) => {
      g.strokeStyle = c;
      g.beginPath();
      g.arc(x, y, r - i * r * 0.07, Math.PI, 0);
      g.stroke();
    });
    g.restore();
  }

  private blades(x: number, y: number, r: number, a: number): void {
    paintBlades(this.ctx, x, y, r, a);
  }
}

/** Windmill sails around (x, y), turned by `a` radians. Also drawn small beside the play board. */
export function paintBlades(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1, Math.min(1.5, r * 0.08));
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath();
    g.roundRect(-r * 0.09, -r, r * 0.18, r * 0.82, r * 0.05);
    g.fillStyle = '#FBF8EC';
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, r * 0.1, 0, Math.PI * 2);
  g.fillStyle = '#9C6B47';
  g.fill();
  g.stroke();
  g.restore();
}

/** Draws one decoration standing on (x, y). `u` is the scene unit. Also used for shop previews. */
export function paintDecor(g: CanvasRenderingContext2D, id: string, x: number, y: number, u: number): void {
  g.save();
  g.lineWidth = Math.max(1.5, u * 0.035);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const fill = (c: string) => {
    g.fillStyle = c;
    g.fill();
    g.stroke();
  };
  switch (id) {
    case 'flowers': {
      const cols = ['#F3A6BC', '#F6CF4E', '#A994D8', '#FFFFFF', '#EC8A4B'];
      for (let i = 0; i < 5; i++) {
        const fx = x + (i - 2) * u * 0.18;
        const fy = y - u * (0.25 + (i % 2) * 0.12);
        g.beginPath();
        g.moveTo(fx, y);
        g.lineTo(fx, fy);
        g.strokeStyle = '#5E9A48';
        g.stroke();
        g.strokeStyle = INK;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          g.beginPath();
          g.arc(fx + Math.cos(a) * u * 0.06, fy + Math.sin(a) * u * 0.06, u * 0.05, 0, Math.PI * 2);
          g.fillStyle = cols[i];
          g.fill();
        }
        g.beginPath();
        g.arc(fx, fy, u * 0.035, 0, Math.PI * 2);
        g.fillStyle = HONEY;
        g.fill();
      }
      break;
    }
    case 'mushrooms':
      for (const [dx, s] of [
        [-0.25, 0.8],
        [0, 1],
        [0.24, 0.7],
      ]) {
        const mx = x + dx * u;
        g.beginPath();
        g.roundRect(mx - u * 0.05 * s, y - u * 0.22 * s, u * 0.1 * s, u * 0.22 * s, u * 0.03);
        fill('#FBF8EC');
        g.beginPath();
        g.ellipse(mx, y - u * 0.22 * s, u * 0.16 * s, u * 0.12 * s, 0, Math.PI, 0);
        g.closePath();
        fill('#D9506E');
        g.fillStyle = '#FFFFFF';
        g.beginPath();
        g.arc(mx - u * 0.05 * s, y - u * 0.27 * s, u * 0.025 * s, 0, Math.PI * 2);
        g.arc(mx + u * 0.06 * s, y - u * 0.25 * s, u * 0.02 * s, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'fence':
      g.beginPath();
      g.rect(x - u * 1.6, y - u * 0.22, u * 3.2, u * 0.06);
      fill('#F4EAD2');
      for (let i = 0; i < 9; i++) {
        const px = x - u * 1.5 + i * u * 0.375;
        g.beginPath();
        g.moveTo(px - u * 0.06, y);
        g.lineTo(px - u * 0.06, y - u * 0.36);
        g.lineTo(px, y - u * 0.44);
        g.lineTo(px + u * 0.06, y - u * 0.36);
        g.lineTo(px + u * 0.06, y);
        g.closePath();
        fill('#FBF8EC');
      }
      break;
    case 'bench':
      g.beginPath();
      g.roundRect(x - u * 0.4, y - u * 0.42, u * 0.8, u * 0.12, u * 0.04);
      fill('#C98B5B');
      g.beginPath();
      g.roundRect(x - u * 0.42, y - u * 0.24, u * 0.84, u * 0.1, u * 0.04);
      fill('#D9A06E');
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + s * u * 0.32, y - u * 0.14);
        g.lineTo(x + s * u * 0.32, y);
        g.stroke();
      }
      break;
    case 'pond':
      g.beginPath();
      g.ellipse(x, y - u * 0.1, u * 0.7, u * 0.24, 0, 0, Math.PI * 2);
      fill('#8EC3D9');
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath();
      g.ellipse(x - u * 0.25, y - u * 0.16, u * 0.18, u * 0.04, 0, 0, Math.PI * 2);
      g.fill();
      for (const [dx, dy] of [
        [0.25, -0.05],
        [-0.1, 0.0],
      ]) {
        g.beginPath();
        g.ellipse(x + dx * u, y + dy * u - u * 0.08, u * 0.1, u * 0.05, 0, 0.3, Math.PI * 2 - 0.3);
        g.lineTo(x + dx * u, y + dy * u - u * 0.08);
        fill('#7FA36B');
      }
      break;
    case 'beehive':
      for (let i = 0; i < 4; i++) {
        const w = u * (0.34 - i * 0.06);
        g.beginPath();
        g.ellipse(x, y - u * (0.1 + i * 0.12), w, u * 0.09, 0, 0, Math.PI * 2);
        fill(i % 2 ? '#F2C45A' : '#E9AE3A');
      }
      g.beginPath();
      g.arc(x, y - u * 0.08, u * 0.05, Math.PI, 0);
      g.closePath();
      fill(INK);
      break;
    case 'swing': {
      g.beginPath();
      g.roundRect(x - u * 0.08, y - u * 0.9, u * 0.16, u * 0.9, u * 0.04);
      fill('#9C6B47');
      g.beginPath();
      g.arc(x, y - u * 1.05, u * 0.48, 0, Math.PI * 2);
      g.arc(x - u * 0.35, y - u * 0.9, u * 0.3, 0, Math.PI * 2);
      g.arc(x + u * 0.38, y - u * 0.88, u * 0.32, 0, Math.PI * 2);
      fill('#8CC46E');
      g.beginPath();
      g.moveTo(x + u * 0.3, y - u * 0.82);
      g.lineTo(x + u * 0.3, y - u * 0.3);
      g.moveTo(x + u * 0.56, y - u * 0.8);
      g.lineTo(x + u * 0.56, y - u * 0.3);
      g.stroke();
      g.beginPath();
      g.roundRect(x + u * 0.24, y - u * 0.32, u * 0.38, u * 0.07, u * 0.03);
      fill('#D9A06E');
      break;
    }
    case 'lanterns': {
      g.beginPath();
      g.moveTo(x - u * 0.9, y - u * 0.5);
      g.quadraticCurveTo(x, y - u * 0.25, x + u * 0.9, y - u * 0.5);
      g.stroke();
      const cols = ['#F3A6BC', '#F6CF4E', '#86A9D8', '#EC8A4B'];
      for (let i = 0; i < 4; i++) {
        const k = (i + 0.5) / 4;
        const lx = x - u * 0.9 + k * u * 1.8;
        const ly = y - u * 0.5 + Math.sin(k * Math.PI) * u * 0.13;
        g.beginPath();
        g.ellipse(lx, ly + u * 0.1, u * 0.08, u * 0.1, 0, 0, Math.PI * 2);
        fill(cols[i]);
      }
      break;
    }
    case 'bridge':
      g.beginPath();
      g.moveTo(x - u * 0.6, y);
      g.quadraticCurveTo(x, y - u * 0.5, x + u * 0.6, y);
      g.lineTo(x + u * 0.5, y);
      g.quadraticCurveTo(x, y - u * 0.36, x - u * 0.5, y);
      g.closePath();
      fill('#C98B5B');
      g.beginPath();
      g.moveTo(x - u * 0.5, y - u * 0.2);
      g.quadraticCurveTo(x, y - u * 0.62, x + u * 0.5, y - u * 0.2);
      g.stroke();
      break;
    case 'windmill':
      g.beginPath();
      g.moveTo(x - u * 0.22, y);
      g.lineTo(x - u * 0.13, y - u * 0.55);
      g.lineTo(x + u * 0.13, y - u * 0.55);
      g.lineTo(x + u * 0.22, y);
      g.closePath();
      fill('#F4EAD2');
      g.beginPath();
      g.roundRect(x - u * 0.05, y - u * 0.18, u * 0.1, u * 0.18, u * 0.04);
      fill('#9C6B47');
      break;
    case 'cottage':
      g.beginPath();
      g.rect(x - u * 0.42, y - u * 0.5, u * 0.84, u * 0.5);
      fill('#FBF1DA');
      g.beginPath();
      g.moveTo(x - u * 0.55, y - u * 0.46);
      g.lineTo(x, y - u * 0.9);
      g.lineTo(x + u * 0.55, y - u * 0.46);
      g.closePath();
      fill('#C9546C');
      g.beginPath();
      g.rect(x + u * 0.2, y - u * 0.88, u * 0.1, u * 0.2);
      fill('#9C6B47');
      g.beginPath();
      g.roundRect(x - u * 0.1, y - u * 0.28, u * 0.2, u * 0.28, [u * 0.1, u * 0.1, 0, 0]);
      fill('#9C6B47');
      g.beginPath();
      g.rect(x - u * 0.34, y - u * 0.38, u * 0.16, u * 0.14);
      fill('#F6CF4E');
      break;
    case 'sunflowers':
      for (const [dx, tall, s] of [
        [-0.22, 0.6, 0.85],
        [0.02, 0.8, 1],
        [0.24, 0.52, 0.8],
      ]) {
        const fx = x + dx * u;
        const fy = y - tall * u;
        g.strokeStyle = '#5E9A48';
        g.lineWidth = Math.max(1.5, u * 0.045);
        g.beginPath();
        g.moveTo(fx, y);
        g.lineTo(fx, fy);
        g.stroke();
        g.fillStyle = '#7FA36B';
        g.beginPath();
        g.ellipse(fx + u * 0.07, y - tall * u * 0.42, u * 0.08, u * 0.035, -0.5, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = Math.max(1.5, u * 0.035);
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const px = fx + Math.cos(a) * u * 0.1 * s;
          const py = fy + Math.sin(a) * u * 0.1 * s;
          g.moveTo(px + Math.cos(a) * u * 0.06 * s, py + Math.sin(a) * u * 0.06 * s);
          g.ellipse(px, py, u * 0.06 * s, u * 0.032 * s, a, 0, Math.PI * 2);
        }
        fill('#F6CF4E');
        g.beginPath();
        g.arc(fx, fy, u * 0.075 * s, 0, Math.PI * 2);
        fill('#9C6B47');
      }
      break;
    case 'picnic': {
      const cloth = () => {
        g.beginPath();
        g.moveTo(x - u * 0.62, y);
        g.lineTo(x - u * 0.42, y - u * 0.3);
        g.lineTo(x + u * 0.62, y - u * 0.3);
        g.lineTo(x + u * 0.42, y);
        g.closePath();
      };
      cloth();
      g.fillStyle = '#FBF8EC';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = 'rgba(201, 84, 108, 0.5)';
      for (let i = -5; i <= 5; i++) {
        g.beginPath();
        const bx = x + i * u * 0.15;
        g.moveTo(bx - u * 0.04, y);
        g.lineTo(bx - u * 0.04 + u * 0.2, y - u * 0.3);
        g.lineTo(bx + u * 0.04 + u * 0.2, y - u * 0.3);
        g.lineTo(bx + u * 0.04, y);
        g.fill();
      }
      for (const fy of [0.07, 0.19]) g.fillRect(x - u * 0.7, y - u * (fy + 0.035), u * 1.4, u * 0.07);
      g.restore();
      cloth();
      g.stroke();
      // A basket and an apple.
      g.beginPath();
      g.arc(x + u * 0.2, y - u * 0.34, u * 0.11, Math.PI, 0);
      g.stroke();
      g.beginPath();
      g.roundRect(x + u * 0.05, y - u * 0.36, u * 0.3, u * 0.18, u * 0.04);
      fill('#D9A06E');
      g.beginPath();
      g.arc(x - u * 0.18, y - u * 0.15, u * 0.055, 0, Math.PI * 2);
      fill('#D9506E');
      break;
    }
    case 'birdhouse':
      g.beginPath();
      g.roundRect(x - u * 0.04, y - u * 0.62, u * 0.08, u * 0.62, u * 0.02);
      fill('#9C6B47');
      g.beginPath();
      g.roundRect(x - u * 0.17, y - u * 0.9, u * 0.34, u * 0.3, u * 0.03);
      fill('#86A9D8');
      g.beginPath();
      g.moveTo(x - u * 0.24, y - u * 0.86);
      g.lineTo(x, y - u * 1.08);
      g.lineTo(x + u * 0.24, y - u * 0.86);
      g.closePath();
      fill('#C9546C');
      g.beginPath();
      g.arc(x, y - u * 0.77, u * 0.055, 0, Math.PI * 2);
      fill(INK);
      g.beginPath();
      g.moveTo(x - u * 0.07, y - u * 0.66);
      g.lineTo(x + u * 0.07, y - u * 0.66);
      g.stroke();
      break;
    case 'pumpkins':
      for (const [dx, s] of [
        [-0.28, 0.8],
        [0.02, 1],
        [0.3, 0.7],
      ]) {
        const px = x + dx * u;
        const r = u * 0.18 * s;
        g.beginPath();
        g.ellipse(px, y - r * 0.85, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
        fill('#EC8A4B');
        g.beginPath();
        g.ellipse(px, y - r * 0.85, r * 0.45, r * 0.85, 0, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#5E9A48';
        g.lineWidth = Math.max(2, u * 0.05);
        g.beginPath();
        g.moveTo(px, y - r * 1.65);
        g.quadraticCurveTo(px + r * 0.1, y - r * 2.05, px + r * 0.32, y - r * 2.1);
        g.stroke();
        g.strokeStyle = INK;
        g.lineWidth = Math.max(1.5, u * 0.035);
      }
      break;
    case 'well': {
      for (const s of [-1, 1]) {
        g.beginPath();
        g.roundRect(x + s * u * 0.26 - u * 0.035, y - u * 0.78, u * 0.07, u * 0.6, u * 0.02);
        fill('#9C6B47');
      }
      g.beginPath();
      g.moveTo(x - u * 0.4, y - u * 0.72);
      g.lineTo(x, y - u * 0.98);
      g.lineTo(x + u * 0.4, y - u * 0.72);
      g.closePath();
      fill('#C9546C');
      g.beginPath();
      g.moveTo(x, y - u * 0.74);
      g.lineTo(x, y - u * 0.5);
      g.stroke();
      g.beginPath();
      g.moveTo(x - u * 0.07, y - u * 0.5);
      g.lineTo(x + u * 0.07, y - u * 0.5);
      g.lineTo(x + u * 0.055, y - u * 0.38);
      g.lineTo(x - u * 0.055, y - u * 0.38);
      g.closePath();
      fill('#D9A06E');
      g.beginPath();
      g.roundRect(x - u * 0.34, y - u * 0.3, u * 0.68, u * 0.3, u * 0.06);
      fill('#C9C4B6');
      g.strokeStyle = 'rgba(46, 58, 75, 0.35)';
      g.beginPath();
      g.moveTo(x - u * 0.34, y - u * 0.15);
      g.lineTo(x + u * 0.34, y - u * 0.15);
      for (const sx of [-0.15, 0.1]) {
        g.moveTo(x + sx * u, y - u * 0.29);
        g.lineTo(x + sx * u, y - u * 0.15);
      }
      for (const sx of [-0.02, 0.22]) {
        g.moveTo(x + sx * u, y - u * 0.15);
        g.lineTo(x + sx * u, y - u * 0.01);
      }
      g.stroke();
      g.strokeStyle = INK;
      g.beginPath();
      g.ellipse(x, y - u * 0.3, u * 0.36, u * 0.06, 0, 0, Math.PI * 2);
      fill('#B5AFA0');
      break;
    }
    case 'scarecrow': {
      g.beginPath();
      g.roundRect(x - u * 0.035, y - u * 0.8, u * 0.07, u * 0.8, u * 0.02);
      fill('#9C6B47');
      g.strokeStyle = '#E2BE5E';
      g.lineWidth = Math.max(1.5, u * 0.03);
      g.beginPath();
      for (const s of [-1, 1])
        for (let k = -1; k <= 1; k++) {
          g.moveTo(x + s * u * 0.4, y - u * 0.63);
          g.lineTo(x + s * u * 0.5, y - u * 0.63 + k * u * 0.05);
        }
      g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = Math.max(1.5, u * 0.035);
      g.beginPath();
      g.roundRect(x - u * 0.42, y - u * 0.68, u * 0.84, u * 0.1, u * 0.04);
      fill('#86A9D8');
      g.beginPath();
      g.roundRect(x - u * 0.17, y - u * 0.7, u * 0.34, u * 0.38, u * 0.06);
      fill('#86A9D8');
      g.beginPath();
      g.rect(x - u * 0.1, y - u * 0.52, u * 0.1, u * 0.1);
      fill('#F3A6BC');
      g.beginPath();
      g.arc(x, y - u * 0.84, u * 0.14, 0, Math.PI * 2);
      fill('#E7CFB4');
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x - u * 0.05, y - u * 0.86, u * 0.018, 0, Math.PI * 2);
      g.arc(x + u * 0.05, y - u * 0.86, u * 0.018, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(x, y - u * 0.83, u * 0.05, 0.2 * Math.PI, 0.8 * Math.PI);
      g.stroke();
      g.beginPath();
      g.roundRect(x - u * 0.12, y - u * 1.1, u * 0.24, u * 0.16, [u * 0.07, u * 0.07, 0, 0]);
      fill('#E9C46A');
      g.beginPath();
      g.ellipse(x, y - u * 0.95, u * 0.25, u * 0.05, 0, 0, Math.PI * 2);
      fill('#E9C46A');
      break;
    }
    // Sky things are centered on (x, y) rather than standing on it.
    case 'kite': {
      g.beginPath();
      g.moveTo(x, y + u * 0.3);
      g.bezierCurveTo(x - u * 0.12, y + u * 0.5, x + u * 0.12, y + u * 0.62, x - u * 0.02, y + u * 0.82);
      g.stroke();
      for (const [k, col] of [
        [0.48, '#F6CF4E'],
        [0.66, '#86A9D8'],
      ] as [number, string][]) {
        const bx = x + Math.sin(k * 9) * u * 0.05;
        const by = y + k * u;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx - u * 0.07, by - u * 0.04);
        g.lineTo(bx - u * 0.07, by + u * 0.04);
        g.closePath();
        g.moveTo(bx, by);
        g.lineTo(bx + u * 0.07, by - u * 0.04);
        g.lineTo(bx + u * 0.07, by + u * 0.04);
        g.closePath();
        fill(col);
      }
      g.beginPath();
      g.moveTo(x, y - u * 0.32);
      g.lineTo(x + u * 0.22, y);
      g.lineTo(x, y + u * 0.3);
      g.lineTo(x - u * 0.22, y);
      g.closePath();
      fill('#F3A6BC');
      g.beginPath();
      g.moveTo(x, y - u * 0.32);
      g.lineTo(x, y + u * 0.3);
      g.moveTo(x - u * 0.22, y);
      g.lineTo(x + u * 0.22, y);
      g.stroke();
      break;
    }
    case 'balloon': {
      const envelope = () => {
        g.beginPath();
        g.moveTo(x, y + u * 0.16);
        g.bezierCurveTo(x - u * 0.44, y - u * 0.06, x - u * 0.4, y - u * 0.62, x, y - u * 0.62);
        g.bezierCurveTo(x + u * 0.4, y - u * 0.62, x + u * 0.44, y - u * 0.06, x, y + u * 0.16);
        g.closePath();
      };
      g.beginPath();
      g.moveTo(x - u * 0.13, y + u * 0.08);
      g.lineTo(x - u * 0.08, y + u * 0.3);
      g.moveTo(x + u * 0.13, y + u * 0.08);
      g.lineTo(x + u * 0.08, y + u * 0.3);
      g.stroke();
      envelope();
      g.fillStyle = '#F6CF4E';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#C9546C';
      g.beginPath();
      g.ellipse(x, y - u * 0.22, u * 0.12, u * 0.46, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#86A9D8';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(x + s * u * 0.33, y - u * 0.22, u * 0.07, u * 0.46, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      envelope();
      g.stroke();
      g.beginPath();
      g.roundRect(x - u * 0.1, y + u * 0.28, u * 0.2, u * 0.14, u * 0.03);
      fill('#C98B5B');
      break;
    }
  }
  g.restore();
}
