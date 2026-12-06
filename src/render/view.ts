/**
 * The play board, on one canvas:
 *   baby line on a winding path (top) → waiting spots → the meadow clearing with the jam (bottom).
 *
 * The rules (game.ts) resolve instantly; this view replays their events on a timeline, so she can
 * keep tapping while families are still walking. Talks to the app only through ViewHooks.
 */
import { BERRY, FONT_DISPLAY, HONEY, INK, SPECIES_LOOK, themeLook, type ThemeLook } from '../config/theme';
import type { ActionResult, Game } from '../game/game';
import { DX, DY, headOf, type Dir, type ParentDef } from '../game/grid';
import { clamp01, easeInOutCubic, easeOut, easeOutBack, easeOutCubic, lerp } from './ease';
import { drawHead } from './sprites';

export interface ViewHooks {
  onTapParent(pid: number): void;
  onTapEmpty(): void;
  /** A baby landed in a cart seat (for the hop sound). */
  onLand(seat: number): void;
  /** A full family set off home. */
  onHome(combo: number): void;
}

interface Pt {
  x: number;
  y: number;
}

interface ParentVis {
  pid: number;
  mode: 'jam' | 'out' | 'parked' | 'gone';
  dir: Dir;
  /** Turn animation: head slides from the old end to the new one. */
  turnAt: number;
  turnFrom: Dir;
  bumpAt: number;
  bumpDist: number;
  crackAt: number;
  sleepyAt: number;
  /** Leaving the meadow. */
  slideT0: number;
  slideT1: number;
  slideDist: number;
  lifted: boolean;
  hopT0: number;
  hopT1: number;
  spot: number;
  /** Babies that have landed in the cart. */
  load: number;
  leaveAt: number;
  leaveCombo: number;
  homeFired: boolean;
  burst: boolean;
}

interface BabyHop {
  q: number;
  species: number;
  pid: number;
  spot: number;
  seat: number;
  t0: number;
  t1: number;
  from: Pt | null;
}

interface FloatText {
  text: string;
  x: number;
  y: number;
  t0: number;
  dur: number;
  color: string;
  size: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  life: number;
  color: string;
  heart: boolean;
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => performance.now() / 1000;

const HOP = 0.34;
const BOARD = 0.26;
const BOARD_GAP = 0.085;

export class BoardView {
  private ctx: CanvasRenderingContext2D;
  private game: Game | null = null;
  private dpr = 1;
  private W = 0;
  private H = 0;
  private look: ThemeLook = themeLook('spring');
  private hat: string | null = null;

  // Layout (CSS px).
  private cell = 40;
  private gx = 0;
  private gy = 0;
  private babyR = 12;
  private babyStep = 28;
  private perRow = 10;
  private rowY: number[] = [];
  private rowX0 = 0;
  private spotW = 60;
  private spotY = 0;
  private spotX0 = 0;
  private spotGap = 6;

  private pv: ParentVis[] = [];
  private hops: BabyHop[] = [];
  private shown: number[] = [];
  private vfront = 0;
  private lastBoard = 0;
  private spotFreeAt: number[] = [];
  private landsAt = new Map<number, number>();
  private texts: FloatText[] = [];
  private bits: Bit[] = [];
  private bg: HTMLCanvasElement | null = null;
  private running = false;
  private liftMode = false;
  private hintPid: number | null = null;
  private seed = 1;
  private bottomInset = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: ViewHooks,
  ) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (e) => this.onPointer(e));
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  // ───────── public ─────────

  setGame(game: Game, theme: string, hat: string | null): void {
    this.game = game;
    this.look = themeLook(theme);
    this.hat = hat;
    this.seed = game.def.level * 7919;
    this.sync();
    this.resize();
  }

  setLiftMode(on: boolean): void {
    this.liftMode = on;
  }

  setHint(pid: number | null): void {
    this.hintPid = pid;
  }

  /** Keeps the bottom of the board clear (for the tutorial coach). */
  setBottomInset(px: number): void {
    if (px === this.bottomInset) return;
    this.bottomInset = px;
    this.bg = null;
    this.layout();
    this.kick();
  }

  /** Snap the visuals to the game state (load, undo, retry). */
  sync(): void {
    const g = this.game;
    if (!g) return;
    this.hops = [];
    this.texts = [];
    this.bits = [];
    this.landsAt.clear();
    this.lastBoard = 0;
    this.vfront = g.s.qi;
    this.shown = g.s.queue.map((_, q) => q - g.s.qi);
    this.spotFreeAt = g.s.spots.map(() => 0);
    this.pv = g.def.parents.map((p) => this.freshVis(p, g.s.dirs[p.id]));
    g.s.spots.forEach((x, i) => {
      if (!x) return;
      const v = this.pv[x.pid];
      v.mode = 'parked';
      v.spot = i;
      v.load = x.load;
    });
    for (const p of g.def.parents) if (!g.s.inJam[p.id] && this.pv[p.id].mode !== 'parked') this.pv[p.id].mode = 'gone';
    this.bg = null;
  }

  /** Replays the events of one action. */
  play(r: ActionResult): void {
    const g = this.game;
    if (!g) return;
    const t = now();
    const fast = reduced();
    for (const e of r.events) {
      const v = this.pv[e.pid];
      switch (e.kind) {
        case 'turn': {
          v.turnFrom = v.dir;
          v.dir = e.dir;
          v.bumpAt = t;
          v.bumpDist = Math.min(0.34, 0.12 + e.blocker.steps * 0.5);
          v.turnAt = t + 0.18;
          break;
        }
        case 'crack':
          v.crackAt = t;
          this.burst(this.parentCenter(e.pid), ['#FFFFFF', '#CFE6F5', '#A9D2EE'], 10, false);
          break;
        case 'sleepy':
          v.sleepyAt = t;
          break;
        case 'exit': {
          const p = g.def.parents[e.pid];
          v.dir = e.dir;
          v.mode = 'out';
          v.lifted = !!e.lifted;
          v.spot = e.spot;
          v.load = 0;
          const cells = e.lifted ? 0 : this.cellsToEdge(p, e.dir);
          const slide = fast || e.lifted ? 0 : Math.max(0.14, cells * 0.065);
          v.slideT0 = t;
          v.slideT1 = t + slide;
          v.slideDist = cells;
          v.hopT0 = Math.max(v.slideT1, this.spotFreeAt[e.spot] ?? 0);
          v.hopT1 = v.hopT0 + (fast ? 0.12 : HOP);
          this.landsAt.set(e.pid, v.hopT1);
          break;
        }
        case 'board': {
          const arrive = this.landsAt.get(e.pid) ?? t;
          const t0 = Math.max(t, arrive - 0.04, this.lastBoard + BOARD_GAP);
          this.lastBoard = t0;
          this.hops.push({ q: e.q, species: e.species, pid: e.pid, spot: e.spot, seat: e.load - 1, t0, t1: t0 + BOARD, from: null });
          this.landsAt.set(e.pid, Math.max(arrive, t0 + BOARD));
          break;
        }
        case 'depart': {
          const at = (this.landsAt.get(e.pid) ?? t) + 0.12;
          v.leaveAt = at;
          v.leaveCombo = r.combo;
          this.spotFreeAt[e.spot] = at + 0.3;
          break;
        }
      }
    }
    if (r.departed > 0 && r.combo >= 2) {
      const last = [...r.events].reverse().find((e) => e.kind === 'depart');
      if (last) {
        const at = this.pv[last.pid].leaveAt;
        const c = this.spotCenter(last.spot);
        this.texts.push({ text: `Family ×${r.combo}!`, x: c.x, y: c.y - this.spotW * 0.9, t0: at, dur: 1.1, color: HONEY, size: 22 });
      }
    }
    this.kick();
  }

  /** Spot count changed (extra spot) or theme/hat changed. */
  refresh(theme?: string, hat?: string | null): void {
    if (theme) this.look = themeLook(theme);
    if (hat !== undefined) this.hat = hat;
    if (this.game) while (this.spotFreeAt.length < this.game.s.spots.length) this.spotFreeAt.push(0);
    this.bg = null;
    this.layout();
    this.kick();
  }

  /** True while anything is still moving. */
  get busy(): boolean {
    const t = now();
    return this.hops.some((h) => h.t1 > t) || this.pv.some((v) => (v.mode === 'out' && v.hopT1 > t) || (v.leaveAt > 0 && v.leaveAt + 0.5 > t));
  }

  parentCenter(pid: number): Pt {
    const g = this.game!;
    const p = g.def.parents[pid];
    const v = this.pv[pid];
    if (v.mode === 'parked' || v.mode === 'out') return this.spotCenter(v.spot);
    const h = headOf(p, v.dir);
    return { x: this.gx + (h.x + 0.5) * this.cell, y: this.gy + (h.y + 0.5) * this.cell };
  }

  spotCenter(i: number): Pt {
    return { x: this.spotX0 + i * (this.spotW + this.spotGap) + this.spotW / 2, y: this.spotY + this.spotW * 0.55 };
  }

  floatText(text: string, at: Pt, color = INK, size = 20): void {
    this.texts.push({ text, x: at.x, y: at.y, t0: now(), dur: 1.0, color, size });
    this.kick();
  }

  celebrate(): void {
    const g = this.game;
    if (!g) return;
    for (let i = 0; i < 3; i++) {
      const c = { x: this.W * (0.25 + i * 0.25), y: this.gy + this.cell * g.def.h * 0.45 };
      this.burst(c, ['#F6CF4E', '#F3A6BC', '#86A9D8', '#8CC46E', '#FFFFFF'], 14, true);
    }
    this.kick();
  }

  // ───────── layout ─────────

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.W = rect.width;
    this.H = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.bg = null;
    this.layout();
    this.kick();
  }

  private layout(): void {
    const g = this.game;
    if (!g) return;
    const pad = 12;
    const W = this.W;
    const H = this.H;
    // Baby line: two rows on a winding path.
    this.perRow = W < 360 ? 10 : 11;
    this.babyStep = Math.min(34, (W - pad * 2 - 16) / this.perRow);
    this.babyR = this.babyStep * 0.4;
    const top = 8 + this.babyR * 1.2;
    this.rowY = [top + this.babyStep * 1.22, top];
    this.rowX0 = (W - this.babyStep * (this.perRow - 1)) / 2;

    // Waiting spots.
    const n = Math.max(g.s.spots.length, 5);
    this.spotGap = 6;
    this.spotW = Math.min(66, (W - pad * 2 - this.spotGap * 5) / 6);
    this.spotY = this.rowY[0] + this.babyR + 14;
    const rowW = n * this.spotW + (n - 1) * this.spotGap;
    this.spotX0 = (W - rowW) / 2;

    // The clearing.
    const gTop = this.spotY + this.spotW * 1.18 + 18;
    const availH = H - gTop - 10 - this.bottomInset;
    const availW = W - pad * 2 - 8;
    this.cell = Math.floor(Math.min(64, availW / g.def.w, availH / g.def.h));
    this.gx = Math.round((W - this.cell * g.def.w) / 2);
    this.gy = Math.round(gTop + Math.max(0, (availH - this.cell * g.def.h) / 2) * 0.4);
  }

  private slotPos(i: number): Pt {
    // Snake: front of the line at the lower-left, turning up at the right.
    const row = Math.floor(i / this.perRow);
    const k = i % this.perRow;
    const r = Math.min(row, 1);
    const x = r === 0 ? this.rowX0 + k * this.babyStep : this.rowX0 + (this.perRow - 1 - k) * this.babyStep;
    return { x, y: this.rowY[r] };
  }

  private slotPosF(f: number): Pt {
    const i = Math.floor(f);
    const a = this.slotPos(Math.max(0, i));
    const b = this.slotPos(Math.max(0, i + 1));
    const t = f - i;
    if (f < 0) {
      const p0 = this.slotPos(0);
      return { x: p0.x + f * this.babyStep, y: p0.y };
    }
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  }

  private seatPos(spot: number, seat: number, len: number): Pt {
    const c = this.spotCenter(spot);
    const sw = this.spotW;
    const step = Math.min(sw * 0.22, (sw * 0.86) / len);
    const x0 = c.x - (step * (len - 1)) / 2;
    return { x: x0 + seat * step, y: c.y + sw * 0.32 };
  }

  private cellsToEdge(p: ParentDef, dir: Dir): number {
    const g = this.game!;
    const h = headOf(p, dir);
    const toEdge = dir === 0 ? h.y + 1 : dir === 1 ? g.def.w - h.x : dir === 2 ? g.def.h - h.y : h.x + 1;
    return toEdge + p.len * 0.35;
  }

  private freshVis(p: ParentDef, dir: Dir): ParentVis {
    return {
      pid: p.id,
      mode: 'jam',
      dir,
      turnAt: -9,
      turnFrom: dir,
      bumpAt: -9,
      bumpDist: 0,
      crackAt: -9,
      sleepyAt: -9,
      slideT0: 0,
      slideT1: 0,
      slideDist: 0,
      lifted: false,
      hopT0: 0,
      hopT1: 0,
      spot: -1,
      load: 0,
      leaveAt: 0,
      leaveCombo: 0,
      homeFired: false,
      burst: false,
    };
  }

  // ───────── input ─────────

  private onPointer(e: PointerEvent): void {
    const g = this.game;
    if (!g) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const cx = (x - this.gx) / this.cell;
    const cy = (y - this.gy) / this.cell;
    const occ = g.occupancy();
    const pick = (fx: number, fy: number) => {
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      if (!occ.inside(ix, iy)) return -1;
      return occ.get(ix, iy);
    };
    let pid = pick(cx, cy);
    // Forgiving: a near miss on a gap still finds the closest parent.
    if (pid < 0) {
      for (const [dx, dy] of [
        [0.3, 0],
        [-0.3, 0],
        [0, 0.3],
        [0, -0.3],
      ]) {
        const q = pick(cx + dx, cy + dy);
        if (q >= 0) {
          pid = q;
          break;
        }
      }
    }
    if (pid >= 0) this.hooks.onTapParent(pid);
    else this.hooks.onTapEmpty();
  }

  // ───────── frame loop ─────────

  kick(): void {
    if (this.running) return;
    this.running = true;
    requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    const t = now();
    this.draw(t);
    const animating =
      this.busy ||
      this.texts.some((x) => x.t0 + x.dur > t) ||
      this.bits.length > 0 ||
      this.liftMode ||
      this.hintPid !== null ||
      this.look.dark ||
      this.pv.some((v) => t - v.turnAt < 0.5 || t - v.bumpAt < 0.5 || t - v.crackAt < 0.5 || t - v.sleepyAt < 0.8) ||
      this.shown.some((s, q) => q >= this.vfront && Math.abs(s - (q - this.vfront)) > 0.01) ||
      this.pv.some((v) => v.mode === 'jam' && this.game && this.game.asleep(v.pid));
    if (animating && !document.hidden) requestAnimationFrame(this.frame);
    else this.running = false;
  };

  private draw(t: number): void {
    const g = this.game;
    const ctx = this.ctx;
    if (!g || this.W === 0) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.bg) this.bg = this.paintBackground();
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.drawImage(this.bg, 0, 0, this.W, this.H);

    if (this.look.dark) this.drawFireflies(t);

    // Advance the visual front of the line as hops begin.
    for (const h of this.hops) if (h.t0 <= t && h.q >= this.vfront) this.vfront = h.q + 1;

    this.drawJam(t, g);
    this.drawSpots(t, g);
    this.drawQueue(t, g);
    this.drawHops(t, g);
    this.drawLeaving(t, g);
    this.drawBits(t);
    this.drawTexts(t);

    // Housekeeping.
    this.hops = this.hops.filter((h) => {
      if (h.t1 > t) return true;
      const v = this.pv[h.pid];
      v.load = Math.max(v.load, h.seat + 1);
      this.hooks.onLand(h.seat);
      return false;
    });
    for (const v of this.pv) {
      if (v.leaveAt > 0 && t >= v.leaveAt && !v.homeFired) {
        v.homeFired = true;
        this.hooks.onHome(v.leaveCombo);
      }
      if (v.mode === 'out' && t >= v.hopT1) v.mode = 'parked';
      if (v.leaveAt > 0 && t >= v.leaveAt + 0.5 && v.mode !== 'gone') {
        v.mode = 'gone';
      }
    }
    this.texts = this.texts.filter((x) => x.t0 + x.dur > t);
  }

  // ───────── background ─────────

  private paintBackground(): HTMLCanvasElement {
    const g = this.game!;
    const L = this.look;
    const c = document.createElement('canvas');
    c.width = Math.round(this.W * this.dpr);
    c.height = Math.round(this.H * this.dpr);
    const b = c.getContext('2d')!;
    b.scale(this.dpr, this.dpr);
    const grad = b.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, L.bgTop);
    grad.addColorStop(1, L.bgBottom);
    b.fillStyle = grad;
    b.fillRect(0, 0, this.W, this.H);

    let s = this.seed;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };

    // Grass tufts and little flowers scattered around.
    for (let i = 0; i < 46; i++) {
      const x = rnd() * this.W;
      const y = this.spotY + this.spotW * 1.25 + rnd() * (this.H - this.spotY - this.spotW * 1.25);
      const inGrid = x > this.gx - 6 && x < this.gx + this.cell * g.def.w + 6 && y > this.gy - 6 && y < this.gy + this.cell * g.def.h + 6;
      if (inGrid) continue;
      if (rnd() < 0.62) {
        b.strokeStyle = L.grass;
        b.lineWidth = 2;
        b.lineCap = 'round';
        b.beginPath();
        for (const dx of [-4, 0, 4]) {
          b.moveTo(x + dx * 0.6, y);
          b.quadraticCurveTo(x + dx, y - 5, x + dx * 1.4, y - 9 - rnd() * 3);
        }
        b.stroke();
      } else {
        const col = L.bits[Math.floor(rnd() * L.bits.length)];
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          b.fillStyle = col;
          b.beginPath();
          b.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.4, 0, Math.PI * 2);
          b.fill();
        }
        b.fillStyle = HONEY;
        b.beginPath();
        b.arc(x, y, 1.7, 0, Math.PI * 2);
        b.fill();
      }
    }

    // The path the babies wait on: two lanes joined by a turn on the right.
    b.lineCap = 'round';
    b.lineJoin = 'round';
    const pathPts = this.pathPoints();
    const lane = this.babyStep * 0.98;
    for (const [w, col] of [
      [lane + 4, L.pathEdge],
      [lane, L.path],
    ] as [number, string][]) {
      b.strokeStyle = col;
      b.lineWidth = w;
      b.beginPath();
      pathPts.forEach((p, i) => (i === 0 ? b.moveTo(p.x, p.y) : b.lineTo(p.x, p.y)));
      b.stroke();
    }

    // Waiting spots: little lily pads.
    const n = g.s.spots.length;
    for (let i = 0; i < n; i++) {
      const c0 = this.spotCenter(i);
      const w = this.spotW;
      b.fillStyle = L.padEdge;
      b.beginPath();
      b.roundRect(c0.x - w / 2, c0.y - w * 0.55 + 3, w, w * 1.1, w * 0.26);
      b.fill();
      b.fillStyle = L.pad;
      b.beginPath();
      b.roundRect(c0.x - w / 2, c0.y - w * 0.55, w, w * 1.1, w * 0.26);
      b.fill();
      if (g.extraSpot && i === n - 1) {
        b.strokeStyle = HONEY;
        b.lineWidth = 2;
        b.setLineDash([4, 4]);
        b.stroke();
        b.setLineDash([]);
      }
    }

    // The clearing.
    const gw = this.cell * g.def.w;
    const gh = this.cell * g.def.h;
    const r = this.cell * 0.4;
    b.fillStyle = L.groundEdge;
    b.beginPath();
    b.roundRect(this.gx - 7, this.gy - 7 + 3, gw + 14, gh + 14, r);
    b.fill();
    b.fillStyle = L.ground;
    b.beginPath();
    b.roundRect(this.gx - 7, this.gy - 7, gw + 14, gh + 14, r);
    b.fill();
    b.fillStyle = L.groundDot;
    for (let y = 0; y < g.def.h; y++)
      for (let x = 0; x < g.def.w; x++) {
        b.beginPath();
        b.arc(this.gx + (x + 0.5) * this.cell, this.gy + (y + 0.5) * this.cell, Math.max(1.5, this.cell * 0.05), 0, Math.PI * 2);
        b.fill();
      }

    // Rocks.
    for (const rk of g.def.rocks) {
      const cx = this.gx + (rk.x + 0.5) * this.cell;
      const cy = this.gy + (rk.y + 0.5) * this.cell;
      const rr = this.cell * 0.38;
      b.fillStyle = 'rgba(0,0,0,0.12)';
      b.beginPath();
      b.ellipse(cx, cy + rr * 0.55, rr * 1.05, rr * 0.4, 0, 0, Math.PI * 2);
      b.fill();
      b.fillStyle = L.rock;
      b.strokeStyle = INK;
      b.lineWidth = 2;
      b.beginPath();
      b.moveTo(cx - rr, cy + rr * 0.45);
      b.quadraticCurveTo(cx - rr * 1.05, cy - rr * 0.5, cx - rr * 0.2, cy - rr * 0.75);
      b.quadraticCurveTo(cx + rr * 0.9, cy - rr * 0.85, cx + rr, cy + rr * 0.45);
      b.closePath();
      b.fill();
      b.stroke();
      b.strokeStyle = 'rgba(255,255,255,0.45)';
      b.beginPath();
      b.moveTo(cx - rr * 0.5, cy - rr * 0.3);
      b.quadraticCurveTo(cx - rr * 0.2, cy - rr * 0.55, cx + rr * 0.2, cy - rr * 0.5);
      b.stroke();
    }
    return c;
  }

  private pathPoints(): Pt[] {
    const ext = this.babyStep * 0.7;
    const a = this.slotPos(0);
    const b = this.slotPos(this.perRow - 1);
    const c = this.slotPos(this.perRow);
    const d = this.slotPos(this.perRow * 2 - 1);
    const turn = (c.y - b.y) / 2;
    const pts: Pt[] = [{ x: a.x - ext, y: a.y }, b];
    // Round the turn with a few points.
    for (let k = 1; k < 8; k++) {
      const ang = Math.PI / 2 - (k / 8) * Math.PI;
      pts.push({ x: b.x + Math.cos(ang) * Math.abs(turn) * 0.9, y: (b.y + c.y) / 2 - Math.sin(ang) * turn });
    }
    pts.push(c, { x: d.x - ext, y: d.y });
    return pts;
  }

  private drawFireflies(t: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < 9; i++) {
      const x = (Math.sin(t * 0.3 + i * 2.1) * 0.45 + 0.5) * this.W;
      const y = (Math.cos(t * 0.23 + i * 1.3) * 0.4 + 0.55) * this.H;
      const a = 0.35 + 0.35 * Math.sin(t * 2 + i);
      ctx.fillStyle = `rgba(249, 226, 122, ${a})`;
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ───────── the jam ─────────

  private drawJam(t: number, g: Game): void {
    const ctx = this.ctx;
    const occ = g.occupancy();
    for (const p of g.def.parents) {
      const v = this.pv[p.id];
      if (v.mode !== 'jam' && !(v.mode === 'out' && t < v.slideT1 + 0.001 && !v.lifted)) continue;
      let ox = 0;
      let oy = 0;
      let alpha = 1;
      if (v.mode === 'out') {
        const k = easeInOutCubic(clamp01((t - v.slideT0) / Math.max(0.001, v.slideT1 - v.slideT0)));
        ox = DX[v.dir] * v.slideDist * k * this.cell;
        oy = DY[v.dir] * v.slideDist * k * this.cell;
        alpha = 1 - clamp01((k - 0.7) / 0.3);
      }
      const bt = t - v.bumpAt;
      if (bt >= 0 && bt < 0.22) {
        const k = Math.sin((bt / 0.22) * Math.PI) * v.bumpDist * this.cell;
        ox += DX[v.turnFrom] * k;
        oy += DY[v.turnFrom] * k;
      }
      const sleepy = v.mode === 'jam' && g.asleep(p.id);
      const st = t - v.sleepyAt;
      if (st >= 0 && st < 0.4) ox += Math.sin(st * 40) * 2 * (1 - st / 0.4);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ox, oy);
      this.drawParentInJam(t, g, p, v, occ, sleepy);
      ctx.restore();
    }
  }

  private drawParentInJam(t: number, g: Game, p: ParentDef, v: ParentVis, occ: ReturnType<Game['occupancy']>, sleepy: boolean): void {
    const ctx = this.ctx;
    const c = this.cell;
    const hidden = v.mode === 'jam' && !g.revealed(p.id, occ);
    const look = SPECIES_LOOK[p.species];
    const x0 = this.gx + p.x * c;
    const y0 = this.gy + p.y * c;
    const w = p.axis === 'h' ? p.len * c : c;
    const h = p.axis === 'v' ? p.len * c : c;
    const inset = c * 0.1;

    // Head position slides along the cart when turning.
    const tt = clamp01((t - v.turnAt) / 0.22);
    const turning = tt < 1;
    const headNew = headOf(p, v.dir);
    const headOld = headOf(p, v.turnFrom);
    const k = turning ? easeOut(tt) : 1;
    const hx = this.gx + (lerp(headOld.x, headNew.x, k) + 0.5) * c;
    const hy = this.gy + (lerp(headOld.y, headNew.y, k) + 0.5) * c;
    const dir = turning && tt < 0.5 ? v.turnFrom : v.dir;

    // Shadow + cart.
    ctx.fillStyle = 'rgba(46, 58, 75, 0.13)';
    ctx.beginPath();
    ctx.roundRect(x0 + inset, y0 + inset + 3, w - inset * 2, h - inset * 2, c * 0.26);
    ctx.fill();
    ctx.fillStyle = hidden ? '#E6DFC8' : look.light;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.6, c * 0.045);
    ctx.beginPath();
    ctx.roundRect(x0 + inset, y0 + inset, w - inset * 2, h - inset * 2, c * 0.26);
    ctx.fill();
    ctx.stroke();

    // Seats on the cart cells (not under the head).
    ctx.fillStyle = hidden ? '#CFC6AA' : look.body;
    for (let i = 0; i < p.len; i++) {
      const cx = p.axis === 'h' ? p.x + i : p.x;
      const cy = p.axis === 'v' ? p.y + i : p.y;
      if (cx === headNew.x && cy === headNew.y && !turning) continue;
      ctx.globalAlpha = (ctx.globalAlpha || 1) * 0.55;
      ctx.beginPath();
      ctx.arc(this.gx + (cx + 0.5) * c, this.gy + (cy + 0.5) * c, c * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = ctx.globalAlpha / 0.55;
    }

    // Lift mode / hint highlight.
    if ((this.liftMode && v.mode === 'jam') || this.hintPid === p.id) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5);
      ctx.strokeStyle = this.hintPid === p.id ? HONEY : BERRY;
      ctx.lineWidth = 2.5 + pulse * 1.5;
      ctx.beginPath();
      ctx.roundRect(x0 + inset - 3, y0 + inset - 3, w - inset * 2 + 6, h - inset * 2 + 6, c * 0.3);
      ctx.stroke();
    }

    // Direction chevron at the front edge.
    const ex = hx + DX[dir] * c * 0.44;
    const ey = hy + DY[dir] * c * 0.44;
    ctx.fillStyle = this.look.ink;
    ctx.beginPath();
    const s = c * 0.12;
    const px = -DY[dir];
    const py = DX[dir];
    ctx.moveTo(ex + DX[dir] * s, ey + DY[dir] * s);
    ctx.lineTo(ex + px * s * 1.1, ey + py * s * 1.1);
    ctx.lineTo(ex - px * s * 1.1, ey - py * s * 1.1);
    ctx.closePath();
    ctx.fill();

    const r = c * 0.33;
    drawHead(ctx, p.species, hx, hy, r, { look: dir, hat: this.hat, sleeping: sleepy, hidden }, this.dpr);

    // Sleepy bubble with how many families must go home first.
    if (sleepy) {
      const left = g.sleepLeft(p.id);
      const bx = hx + r * 0.9;
      const by = hy - r * 1.2 + Math.sin(t * 2) * 1.5;
      ctx.fillStyle = '#FBF8EC';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx - 2, by - 10, 30, 19, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `700 12px ${FONT_DISPLAY}, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`zz ${left}`, bx + 3, by);
    }

    // Ice.
    if (g.s.iced[p.id] && v.mode === 'jam') {
      ctx.fillStyle = 'rgba(190, 225, 245, 0.55)';
      ctx.strokeStyle = 'rgba(120, 170, 205, 0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x0 + inset * 0.6, y0 + inset * 0.6, w - inset * 1.2, h - inset * 1.2, c * 0.22);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(x0 + c * 0.25, y0 + c * 0.35);
      ctx.lineTo(x0 + c * 0.42, y0 + c * 0.2);
      ctx.moveTo(x0 + c * 0.25, y0 + c * 0.55);
      ctx.lineTo(x0 + c * 0.6, y0 + c * 0.22);
      ctx.stroke();
    }
  }

  // ───────── spots ─────────

  private drawSpots(t: number, g: Game): void {
    for (const v of this.pv) {
      if (v.mode === 'gone' || v.spot < 0) continue;
      const p = g.def.parents[v.pid];
      if (v.mode === 'out') {
        if (t < v.hopT0) {
          if (!v.lifted) continue;
        }
        // Hop from the meadow edge (or straight up when lifted) to the pad.
        const to = this.spotCenter(v.spot);
        const from = this.exitPoint(p, v);
        const k = easeOutCubic(clamp01((t - v.hopT0) / Math.max(0.001, v.hopT1 - v.hopT0)));
        if (t < v.hopT0) continue;
        const x = lerp(from.x, to.x, k);
        const y = lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * this.spotW * 0.8;
        const sc = lerp(0.9, 1, k);
        this.drawParked(p, x, y, v.load, sc, 1);
        continue;
      }
      if (v.mode === 'parked' && !(v.leaveAt > 0 && t >= v.leaveAt)) {
        const c = this.spotCenter(v.spot);
        // A tiny settle when a baby lands.
        this.drawParked(p, c.x, c.y, v.load, 1, 1);
      }
    }
  }

  private exitPoint(p: ParentDef, v: ParentVis): Pt {
    const h = headOf(p, v.dir);
    if (v.lifted) return { x: this.gx + (h.x + 0.5) * this.cell, y: this.gy + (h.y + 0.5) * this.cell };
    const g = this.game!;
    const cx = this.gx + (h.x + 0.5 + DX[v.dir] * (v.slideDist - p.len * 0.35)) * this.cell;
    const cy = this.gy + (h.y + 0.5 + DY[v.dir] * (v.slideDist - p.len * 0.35)) * this.cell;
    return {
      x: Math.max(8, Math.min(this.W - 8, cx)),
      y: Math.max(this.gy - this.cell * 0.5, Math.min(this.gy + this.cell * (g.def.h + 0.5), cy)),
    };
  }

  /** A parent sitting on a pad: head on top, a cart with seats below. */
  private drawParked(p: ParentDef, x: number, y: number, load: number, scale: number, alpha: number): void {
    const ctx = this.ctx;
    const sw = this.spotW * scale;
    const look = SPECIES_LOOK[p.species];
    ctx.save();
    ctx.globalAlpha *= alpha;
    // Cart.
    const cw = sw * 0.9;
    const ch = sw * 0.34;
    const cy = y + sw * 0.32;
    ctx.fillStyle = look.light;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2, cy - ch / 2, cw, ch, ch * 0.45);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < p.len; i++) {
      const s = this.seatPos(0, i, p.len);
      const sx = x + (s.x - this.spotCenter(0).x) * scale;
      if (i < load) drawHead(ctx, p.species, sx, cy + 1, sw * 0.12, { baby: true }, this.dpr);
      else {
        ctx.fillStyle = look.body;
        ctx.globalAlpha *= 0.5;
        ctx.beginPath();
        ctx.arc(sx, cy, sw * 0.07, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha /= 0.5;
      }
    }
    drawHead(ctx, p.species, x, y - sw * 0.12, sw * 0.27, { hat: this.hat, look: 2 }, this.dpr);
    ctx.restore();
  }

  /** Families walking home: a happy hop up and away. */
  private drawLeaving(t: number, g: Game): void {
    for (const v of this.pv) {
      if (!(v.leaveAt > 0 && t >= v.leaveAt && t < v.leaveAt + 0.5)) continue;
      const p = g.def.parents[v.pid];
      const c = this.spotCenter(v.spot);
      const k = clamp01((t - v.leaveAt) / 0.5);
      if (!v.burst) {
        v.burst = true;
        this.burst({ x: c.x, y: c.y }, [SPECIES_LOOK[p.species].body, '#FFFFFF', BERRY], 7, true);
      }
      const y = c.y - easeOutCubic(k) * this.spotW * 1.1;
      const x = c.x + Math.sin(k * Math.PI * 2) * 3;
      this.drawParked(p, x, y, p.len, lerp(1, 0.92, k), 1 - clamp01((k - 0.35) / 0.65));
    }
  }

  // ───────── the baby line ─────────

  private drawQueue(t: number, g: Game): void {
    const ctx = this.ctx;
    const q0 = this.vfront;
    const max = this.perRow * 2 - 1;
    const total = g.s.queue.length;
    for (let q = Math.min(total - 1, q0 + max - 1); q >= q0; q--) {
      const target = q - q0;
      const cur = this.shown[q] ?? target;
      const next = cur + (target - cur) * 0.22;
      this.shown[q] = Math.abs(next - target) < 0.01 ? target : next;
      const pos = this.slotPosF(this.shown[q]);
      const bob = Math.sin(t * 2.2 + q * 0.9) * (q === q0 ? 1.2 : 0.6);
      if (!g.babyVisible(q)) this.drawBush(pos.x, pos.y + 1, this.babyR);
      else drawHead(ctx, g.s.queue[q], pos.x, pos.y + bob, this.babyR, { baby: true, look: 3 }, this.dpr);
    }
    const more = total - (q0 + max);
    if (more > 0) {
      const p = this.slotPos(max);
      ctx.fillStyle = this.look.ink;
      ctx.font = `700 ${Math.round(this.babyR * 1.05)}px ${FONT_DISPLAY}, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${more}`, p.x, p.y + 1);
    }
  }

  private drawBush(x: number, y: number, r: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#7FA36B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x - r * 0.45, y + r * 0.1, r * 0.6, 0, Math.PI * 2);
    ctx.arc(x + r * 0.45, y + r * 0.1, r * 0.6, 0, Math.PI * 2);
    ctx.arc(x, y - r * 0.3, r * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#98BC80';
    ctx.beginPath();
    ctx.arc(x - r * 0.1, y - r * 0.45, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHops(t: number, g: Game): void {
    for (const h of this.hops) {
      if (t < h.t0) continue;
      if (!h.from) h.from = this.slotPos(0);
      const p = g.def.parents[h.pid];
      const to = this.seatPos(h.spot, h.seat, p.len);
      const k = easeOutCubic(clamp01((t - h.t0) / (h.t1 - h.t0)));
      const x = lerp(h.from.x, to.x, k);
      const y = lerp(h.from.y, to.y, k) - Math.sin(k * Math.PI) * this.babyStep * 0.9;
      const r = lerp(this.babyR, this.spotW * 0.12, k);
      drawHead(this.ctx, h.species, x, y, r, { baby: true }, this.dpr);
    }
  }

  // ───────── bits & text ─────────

  private burst(at: Pt, colors: string[], n: number, hearts: boolean): void {
    if (reduced()) return;
    const t = now();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 60 + Math.random() * 70;
      this.bits.push({
        x: at.x,
        y: at.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 50,
        t0: t,
        life: 0.6 + Math.random() * 0.3,
        color: colors[i % colors.length],
        heart: hearts && i % 3 === 0,
      });
    }
  }

  private drawBits(t: number): void {
    const ctx = this.ctx;
    this.bits = this.bits.filter((b) => t - b.t0 < b.life);
    for (const b of this.bits) {
      const k = (t - b.t0) / b.life;
      const dt = t - b.t0;
      const x = b.x + b.vx * dt;
      const y = b.y + b.vy * dt + 140 * dt * dt;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = b.color;
      if (b.heart) {
        const s = 4.5;
        ctx.beginPath();
        ctx.moveTo(x, y + s * 0.9);
        ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.4, x, y - s * 0.4);
        ctx.bezierCurveTo(x + s * 0.6, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 2.6 * (1 - k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawTexts(t: number): void {
    const ctx = this.ctx;
    for (const x of this.texts) {
      if (t < x.t0) continue;
      const k = (t - x.t0) / x.dur;
      const rise = easeOutCubic(Math.min(1, k * 1.4)) * 26;
      const sc = reduced() ? 1 : easeOutBack(Math.min(1, k * 4), 1.6) * 0.1 + 0.9;
      ctx.save();
      ctx.globalAlpha = 1 - clamp01((k - 0.65) / 0.35);
      // Keep the words on screen.
      ctx.font = `700 ${x.size}px ${FONT_DISPLAY}, sans-serif`;
      const half = ctx.measureText(x.text).width / 2 + 8;
      ctx.translate(Math.max(half, Math.min(this.W - half, x.x)), x.y - rise);
      ctx.scale(sc, sc);
      ctx.font = `700 ${x.size}px ${FONT_DISPLAY}, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#FBF8EC';
      ctx.strokeText(x.text, 0, 0);
      ctx.fillStyle = x.color;
      ctx.fillText(x.text, 0, 0);
      ctx.restore();
    }
  }
}
