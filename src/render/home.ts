/**
 * The home meadow on the home screen: decorations she earns or buys, and the families she has
 * brought home wandering about. Tap a family and it hops; tap an empty decor spot to shop for it.
 */
import { HONEY, INK, themeLook, type ThemeLook } from '../config/theme';
import { DECOR } from '../game/cosmetics';
import { clamp01, easeOutCubic } from './ease';
import { drawHead } from './sprites';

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
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class HomeView {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private look: ThemeLook = themeLook('spring');
  private owned = new Set<string>();
  private hat: string | null = null;
  private fam: Wanderer[] = [];
  private bg: HTMLCanvasElement | null = null;
  private running = false;
  private visible = false;
  private last = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: HomeHooks,
  ) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (e) => this.onPointer(e));
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  set(theme: string, owned: string[], hat: string | null, rescued: number[]): void {
    this.look = themeLook(theme);
    this.owned = new Set(owned);
    this.hat = hat;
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
      if (Math.hypot(x - fx, y - (fy - this.unit() * 0.2)) < this.unit() * 0.55) {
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

    // Windmill blades turn slowly.
    if (this.owned.has('windmill')) {
      const d = DECOR.find((x) => x.id === 'windmill')!;
      this.blades(d.x * this.W, d.y * this.H - u * 0.55, u * 0.55, reduced() ? 0.3 : t * 0.6);
    }

    for (const f of this.fam) {
      const x = f.x * this.W;
      const y = f.y * this.H;
      const walk = f.wait > 0 ? 0 : Math.abs(Math.sin(f.phase)) * u * 0.06;
      const hk = clamp01((t - f.hopAt) / 0.45);
      const hop = hk < 1 ? Math.sin(hk * Math.PI) * u * 0.35 : 0;
      // Shadow.
      ctx.fillStyle = 'rgba(46,58,75,0.12)';
      ctx.beginPath();
      ctx.ellipse(x, y + u * 0.02, u * 0.3, u * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
      // Babies trail behind.
      for (let b = 0; b < f.babies; b++) {
        const bx = x - (f.face === 1 ? 1 : -1) * u * (0.42 + b * 0.3);
        const bw = f.wait > 0 ? 0 : Math.abs(Math.sin(f.phase + 1.3 * (b + 1))) * u * 0.05;
        drawHead(ctx, f.species, bx, y - u * 0.12 - bw, u * 0.15, { baby: true, look: f.face }, this.dpr);
      }
      drawHead(ctx, f.species, x, y - u * 0.24 - walk - hop, u * 0.26, { look: f.face, hat: this.hat }, this.dpr);
      if (hk < 1 && hk > 0) {
        ctx.globalAlpha = 1 - hk;
        ctx.fillStyle = '#E96E87';
        const hy = y - u * 0.75 - easeOutCubic(hk) * u * 0.3;
        heart(ctx, x, hy, u * 0.09);
        ctx.globalAlpha = 1;
      }
    }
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
    sky.addColorStop(0, L.dark ? '#1B2438' : L === themeLook('autumn') ? '#F6E4C6' : L === themeLook('blossom') ? '#FBE9EE' : '#E6F0EC');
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
    g.fillStyle = L.pad;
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
    for (const d of DECOR) {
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

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.4, x, y - s * 0.4);
  ctx.bezierCurveTo(x + s * 0.6, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
  ctx.fill();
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
  }
  g.restore();
}
