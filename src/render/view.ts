/**
 * The play board, on one canvas:
 *   baby line on a winding path (top) → waiting spots → the meadow clearing with the jam (bottom).
 *
 * The rules (game.ts) resolve instantly; this view replays their events on a timeline, so she can
 * keep tapping while families are still walking. Talks to the app only through ViewHooks.
 *
 * Every family wears its own look (hat, neckwear, face, cart style, name tag, trail). While the play
 * screen is showing, animals breathe and blink (`setActive`). With reduced motion there is no idle
 * motion, and the frame loop stops whenever nothing moves.
 */
import { BERRY, FONT_DISPLAY, HONEY, INK, PAPER_HI, SPECIES_LOOK, themeLook, type ThemeLook } from '../config/theme';
import { DECOR } from '../game/cosmetics';
import type { ActionResult, Game } from '../game/game';
import { DX, DY, headOf, type Dir, type ParentDef } from '../game/grid';
import { emptyLook, type FamilyLook } from '../game/profile';
import { clamp01, easeInOutCubic, easeOut, easeOutBack, easeOutCubic, lerp } from './ease';
import { paintBlades, paintDecor } from './home';
import { paintCartPattern, paintNameTag, paintTagCharm, paintTrailBit } from './outfits';
import { drawCritter, drawHead, type Squash } from './sprites';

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
  /** Idle phase, so animals don't breathe in step. */
  phase: number;
  bumpAt: number;
  bumpDist: number;
  /** Bumped into by someone else. */
  wiggleAt: number;
  crackAt: number;
  sleepyAt: number;
  tapAt: number;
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
  /** Last time a baby landed (the parent gives a happy bounce). */
  landAt: number;
  leaveAt: number;
  leaveCombo: number;
  homeFired: boolean;
  /** Walking home: -1 left, +1 right. */
  walkSide: number;
  trailNext: number;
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

/** One puff of a family's going-home trail. */
interface TrailBit {
  kind: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  t0: number;
  life: number;
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => performance.now() / 1000;
const NO_SQUASH: Squash = { sx: 1, sy: 1 };

const HOP = 0.34;
const BOARD = 0.26;
const BOARD_GAP = 0.085;
/** A family walking home, from stepping off the pad to off-screen. */
const WALK = 1.05;
/** Idle-only frames are drawn at about 30fps, to spare the battery. */
const IDLE_FRAME = 1 / 31;

/** How wide each decoration is, in its own units, when tucked beside the clearing. */
const DECOR_FOOT: Record<string, number> = {
  flowers: 1.0,
  mushrooms: 0.9,
  bench: 0.95,
  pond: 1.5,
  beehive: 0.8,
  swing: 1.2,
  lanterns: 1.9,
  bridge: 1.3,
  windmill: 1.2,
  cottage: 1.2,
  sunflowers: 0.9,
  picnic: 1.4,
  birdhouse: 0.6,
  well: 0.95,
  scarecrow: 1.0,
  pumpkins: 1.0,
};

export class BoardView {
  private ctx: CanvasRenderingContext2D;
  private game: Game | null = null;
  private dpr = 1;
  private W = 0;
  private H = 0;
  private look: ThemeLook = themeLook('spring');
  private looks: FamilyLook[] = [];
  private decor: string[] = [];
  private active = false;

  // Layout (CSS px).
  private cell = 40;
  private gx = 0;
  private gy = 0;
  private babyR = 10;
  private babyStep = 28;
  private perRow = 10;
  /** Ground line of each lane of the baby path: [front lane, back lane]. */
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
  private trail: TrailBit[] = [];
  private bg: HTMLCanvasElement | null = null;
  private carts = new Map<string, HTMLCanvasElement>();
  private running = false;
  /** Something besides idle breathing is moving: draw every frame. */
  private lively = true;
  private lastT = 0;
  private lastDraw = 0;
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

  setGame(game: Game, theme: string, looks: FamilyLook[], decor: string[]): void {
    this.game = game;
    this.look = themeLook(theme);
    this.looks = looks;
    this.decor = decor;
    this.seed = game.def.level * 7919;
    this.carts.clear();
    this.sync();
    this.resize();
  }

  /** The play screen is showing, so idle animation may run. */
  setActive(on: boolean): void {
    this.active = on;
    if (on) this.kick();
  }

  setLiftMode(on: boolean): void {
    this.liftMode = on;
    this.kick();
  }

  setHint(pid: number | null): void {
    this.hintPid = pid;
    this.kick();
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
    this.trail = [];
    this.landsAt.clear();
    this.lastBoard = 0;
    this.vfront = g.s.qi;
    this.shown = g.s.queue.map((_, q) => q - g.s.qi);
    this.spotFreeAt = g.s.spots.map(() => 0);
    this.pv = g.def.parents.map((p) => this.freshVis(p));
    g.s.spots.forEach((x, i) => {
      if (!x) return;
      const v = this.pv[x.pid];
      v.mode = 'parked';
      v.spot = i;
      v.load = x.load;
    });
    for (const p of g.def.parents) if (!g.s.inJam[p.id] && this.pv[p.id].mode !== 'parked') this.pv[p.id].mode = 'gone';
    this.bg = null;
    this.kick();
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
        case 'bump': {
          v.bumpAt = t;
          v.bumpDist = Math.min(0.34, 0.12 + e.blocker.steps * 0.5);
          // Whoever is in the way gets a little jostle as the bump arrives.
          if (e.blocker.what >= 0 && this.pv[e.blocker.what]) this.pv[e.blocker.what].wiggleAt = t + 0.1;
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
          v.tapAt = t;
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
          // Walk off toward the nearer edge; the middle spot alternates.
          const mid = (g.s.spots.length - 1) / 2;
          v.walkSide = e.spot < mid ? -1 : e.spot > mid ? 1 : e.pid % 2 ? 1 : -1;
          v.trailNext = at;
          // The family steps off the pad quickly, so the spot frees well before they're gone.
          this.spotFreeAt[e.spot] = at + 0.25;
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

  /** Spot count changed (extra spot), or the theme, looks or decor changed. */
  refresh(theme?: string, looks?: FamilyLook[], decor?: string[]): void {
    if (theme) this.look = themeLook(theme);
    if (looks) this.looks = looks;
    if (decor) this.decor = decor;
    if (this.game) while (this.spotFreeAt.length < this.game.s.spots.length) this.spotFreeAt.push(0);
    this.carts.clear();
    this.bg = null;
    this.layout();
    this.kick();
  }

  /** True while anything is still moving. */
  get busy(): boolean {
    const t = now();
    const walk = this.walkTime();
    return this.hops.some((h) => h.t1 > t) || this.pv.some((v) => (v.mode === 'out' && v.hopT1 > t) || (v.leaveAt > 0 && v.leaveAt + walk > t));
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
    this.carts.clear();
    this.layout();
    this.kick();
  }

  private layout(): void {
    const g = this.game;
    if (!g) return;
    const pad = 12;
    const W = this.W;
    const H = this.H;
    // Baby line: two lanes on a winding path. Babies stand on it, so the lanes are ground lines.
    this.perRow = W < 360 ? 10 : 11;
    this.babyStep = Math.min(34, (W - pad * 2 - 16) / this.perRow);
    this.babyR = this.babyStep * 0.34;
    const tall = this.babyR * 3.3; // feet to ear tips
    const back = 6 + tall;
    const front = back + Math.max(this.babyStep * 1.2, tall + 2);
    this.rowY = [front, back];
    this.rowX0 = (W - this.babyStep * (this.perRow - 1)) / 2;

    // Waiting spots.
    const n = Math.max(g.s.spots.length, 5);
    this.spotGap = 6;
    this.spotW = Math.min(66, (W - pad * 2 - this.spotGap * 5) / 6);
    this.spotY = front + 10;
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

  /** Ground point of line position `i`. Snake: front at the lower-left, turning up at the right. */
  private slotPos(i: number): Pt {
    const row = Math.floor(i / this.perRow);
    const k = i % this.perRow;
    const r = Math.min(row, 1);
    const x = r === 0 ? this.rowX0 + k * this.babyStep : this.rowX0 + (this.perRow - 1 - k) * this.babyStep;
    return { x, y: this.rowY[r] };
  }

  private slotPosF(f: number): Pt {
    if (f < 0) {
      const p0 = this.slotPos(0);
      return { x: p0.x + f * this.babyStep, y: p0.y };
    }
    const i = Math.floor(f);
    const a = this.slotPos(i);
    const b = this.slotPos(i + 1);
    const t = f - i;
    // Round the bend between the lanes.
    if (i === this.perRow - 1) {
      const turn = (a.y - b.y) / 2;
      const ang = Math.PI / 2 - t * Math.PI;
      return { x: a.x + Math.cos(ang) * Math.abs(turn) * 0.9, y: (a.y + b.y) / 2 + Math.sin(ang) * turn };
    }
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  }

  /** Babies face the front of the line: left on the front lane, right on the back lane. */
  private laneHeading(f: number): 1 | 3 {
    return f < this.perRow - 0.5 ? 3 : 1;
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

  private freshVis(p: ParentDef): ParentVis {
    return {
      pid: p.id,
      mode: 'jam',
      dir: p.dir,
      phase: (p.id * 2.399 + p.species * 0.7) % 6.283,
      bumpAt: -9,
      bumpDist: 0,
      wiggleAt: -9,
      crackAt: -9,
      sleepyAt: -9,
      tapAt: -9,
      slideT0: 0,
      slideT1: 0,
      slideDist: 0,
      lifted: false,
      hopT0: 0,
      hopT1: 0,
      spot: -1,
      load: 0,
      landAt: -9,
      leaveAt: 0,
      leaveCombo: 0,
      homeFired: false,
      walkSide: 1,
      trailNext: 0,
    };
  }

  private lookOf(species: number): FamilyLook {
    return this.looks[species] ?? emptyLook();
  }

  private walkTime(): number {
    return reduced() ? 0.45 : WALK;
  }

  // ───────── idle motion ─────────

  private idleOn(): boolean {
    return this.active && !reduced();
  }

  /** Slow breathing: a touch taller and thinner, then back. */
  private breath(t: number, ph: number, amp = 0.022): Squash {
    if (!this.idleOn()) return NO_SQUASH;
    const s = Math.sin(t * 2.1 + ph);
    return { sx: 1 - s * amp * 0.6, sy: 1 + s * amp };
  }

  /** A quick blink every few seconds, each animal at its own rhythm. */
  private blinking(t: number, ph: number): boolean {
    if (!this.idleOn()) return false;
    const period = 3.2 + (ph % 1) * 2.8;
    return (t + ph * 7) % period < 0.13;
  }

  /** Now and then, a small curious head tilt. */
  private tilt(t: number, ph: number): number {
    if (!this.idleOn()) return 0;
    const period = 6.5 + (ph % 1) * 5;
    const k = ((t + ph * 11) % period) / 0.8;
    return k < 1 ? Math.sin(k * Math.PI) * 0.09 * (ph % 2 > 1 ? 1 : -1) : 0;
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
    this.lively = true;
    if (this.running) return;
    this.running = true;
    this.lastT = now();
    requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    const t = now();
    const idle = this.idleOn();
    // When only breathing and blinking are left, every other frame is plenty.
    if (!this.lively && idle && t - this.lastDraw < IDLE_FRAME) {
      if (!document.hidden) requestAnimationFrame(this.frame);
      else this.running = false;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, t - this.lastT));
    this.lastT = t;
    this.lastDraw = t;
    this.draw(t, dt);
    this.lively =
      this.busy ||
      this.texts.some((x) => x.t0 + x.dur > t) ||
      this.bits.length > 0 ||
      this.trail.length > 0 ||
      this.liftMode ||
      this.hintPid !== null ||
      this.pv.some((v) => t - v.bumpAt < 0.5 || t - v.wiggleAt < 0.5 || t - v.crackAt < 0.5 || t - v.sleepyAt < 0.8 || t - v.landAt < 0.3) ||
      this.shown.some((s, q) => q >= this.vfront && q < this.vfront + this.perRow * 2 - 1 && Math.abs(s - (q - this.vfront)) > 0.01);
    // Fireflies and the sleepy bubbles' bob are idle motion too.
    if ((this.lively || idle) && !document.hidden) requestAnimationFrame(this.frame);
    else this.running = false;
  };

  private draw(t: number, dt: number): void {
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
    this.drawQueue(t, g, dt);
    this.drawHops(t, g);
    this.drawWalkers(t, g);
    this.drawTrail(t);
    this.drawBits(t);
    this.drawTexts(t);

    // Housekeeping.
    this.hops = this.hops.filter((h) => {
      if (h.t1 > t) return true;
      const v = this.pv[h.pid];
      v.load = Math.max(v.load, h.seat + 1);
      v.landAt = t;
      this.hooks.onLand(h.seat);
      return false;
    });
    const walk = this.walkTime();
    for (const v of this.pv) {
      if (v.leaveAt > 0 && t >= v.leaveAt && !v.homeFired) {
        v.homeFired = true;
        this.hooks.onHome(v.leaveCombo);
      }
      if (v.mode === 'out' && t >= v.hopT1) v.mode = 'parked';
      if (v.leaveAt > 0 && t >= v.leaveAt + walk && v.mode !== 'gone') v.mode = 'gone';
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

    // The path the babies wait on: two lanes under their feet, joined by a bend on the right.
    b.lineCap = 'round';
    b.lineJoin = 'round';
    const pathPts = this.pathPoints();
    const lane = this.babyStep * 0.62;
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

    this.paintBoardDecor(b, gw, gh);
    return c;
  }

  /** Her newest home decorations, tucked small into the margins beside the clearing. */
  private paintBoardDecor(b: CanvasRenderingContext2D, gw: number, gh: number): void {
    const items = this.decor.filter((id) => DECOR_FOOT[id] !== undefined && !DECOR.find((d) => d.id === id)?.sky).slice(-6);
    if (!items.length) return;
    const leftW = this.gx - 7 - 6;
    const rightX = this.gx + gw + 7;
    const rightW = this.W - rightX - 6;
    // Each slot: center x, ground y, room across, biggest unit it allows.
    const slots: [number, number, number, number][] = [];
    // Below the clearing first, when the meadow leaves a strip of grass there.
    const top = this.gy + gh + 7;
    const below = this.H - 10 - this.bottomInset - top;
    const ub = Math.min(40, (below - 12) / 1.3);
    if (ub >= 18) for (const f of [0.14, 0.86, 0.38, 0.62]) slots.push([this.W * f, top + 8 + ub * 1.2, this.W * 0.22, ub]);
    for (const f of [0.22, 0.56, 0.9]) {
      const y = this.gy + gh * f;
      slots.push([3 + leftW / 2, y, leftW, this.cell * 0.85], [rightX + 3 + rightW / 2, y, rightW, this.cell * 0.85]);
    }
    let k = 0;
    for (const id of items) {
      while (k < slots.length) {
        const [x, y, room, most] = slots[k++];
        const u = Math.min(room / DECOR_FOOT[id], most, 40);
        if (u < 20) continue;
        paintDecor(b, id, x, y, u);
        if (id === 'windmill') paintBlades(b, x, y - u * 0.55, u * 0.55, 0.4);
        break;
      }
    }
  }

  private pathPoints(): Pt[] {
    const ext = this.babyStep * 0.7;
    const a = this.slotPos(0);
    const pts: Pt[] = [{ x: a.x - ext, y: a.y }];
    for (let f = 0; f <= this.perRow * 2 - 1; f += 0.125) pts.push(this.slotPosF(f));
    const d = this.slotPos(this.perRow * 2 - 1);
    pts.push({ x: d.x - ext, y: d.y });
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
    const still = reduced();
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
        ox += DX[v.dir] * k;
        oy += DY[v.dir] * k;
      }
      const wt = t - v.wiggleAt;
      if (wt >= 0 && wt < 0.3 && !still) {
        const k = Math.sin(wt * 42) * 1.6 * (1 - wt / 0.3);
        ox += DY[v.dir] !== 0 ? k : 0;
        oy += DX[v.dir] !== 0 ? k : 0;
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

  /** The cart with its seats, style and tag, drawn once per size and look. */
  private cartSprite(p: ParentDef, hidden: boolean): HTMLCanvasElement {
    const look = this.lookOf(p.species);
    const style = hidden ? null : look.cart;
    const tag = hidden ? null : look.tag;
    const c = this.cell;
    const key = `${p.species}|${p.len}|${p.axis}|${p.dir}|${style ?? '-'}|${tag ?? '-'}|${c}|${this.dpr}|${hidden ? 1 : 0}`;
    const hit = this.carts.get(key);
    if (hit) return hit;
    if (this.carts.size > 200) this.carts.clear();
    const sl = SPECIES_LOOK[p.species];
    const w = p.axis === 'h' ? p.len * c : c;
    const h = p.axis === 'v' ? p.len * c : c;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * this.dpr);
    cv.height = Math.ceil((h + 4) * this.dpr);
    const b = cv.getContext('2d')!;
    b.scale(this.dpr, this.dpr);
    const inset = c * 0.1;
    const rad = c * 0.26;
    const bw = w - inset * 2;
    const bh = h - inset * 2;
    // Shadow, cart, pattern, outline.
    b.fillStyle = 'rgba(46, 58, 75, 0.13)';
    b.beginPath();
    b.roundRect(inset, inset + 3, bw, bh, rad);
    b.fill();
    b.fillStyle = hidden ? '#E6DFC8' : sl.light;
    b.beginPath();
    b.roundRect(inset, inset, bw, bh, rad);
    b.fill();
    paintCartPattern(b, style, inset, inset, bw, bh, rad, sl);
    b.strokeStyle = INK;
    b.lineWidth = Math.max(1.6, c * 0.045);
    b.beginPath();
    b.roundRect(inset, inset, bw, bh, rad);
    b.stroke();
    // Seats on the cart cells (not under the head).
    const head = headOf(p, p.dir);
    b.fillStyle = hidden ? '#CFC6AA' : sl.body;
    b.globalAlpha = 0.55;
    for (let i = 0; i < p.len; i++) {
      const cx = p.axis === 'h' ? i : 0;
      const cy = p.axis === 'v' ? i : 0;
      if (p.x + cx === head.x && p.y + cy === head.y) continue;
      b.beginPath();
      b.arc((cx + 0.5) * c, (cy + 0.5) * c, c * 0.17, 0, Math.PI * 2);
      b.fill();
    }
    b.globalAlpha = 1;
    // Name-tag charm hanging off the tail cell.
    if (tag) {
      const tail = headOf(p, ((p.dir + 2) % 4) as Dir);
      const tx = (tail.x - p.x + 0.5) * c;
      const ty = (tail.y - p.y) * c + inset;
      paintTagCharm(b, tag, tx + c * 0.2, ty, c * 0.32);
    }
    this.carts.set(key, cv);
    return cv;
  }

  private drawParentInJam(t: number, g: Game, p: ParentDef, v: ParentVis, occ: ReturnType<Game['occupancy']>, sleepy: boolean): void {
    const ctx = this.ctx;
    const c = this.cell;
    const hidden = v.mode === 'jam' && !g.revealed(p.id, occ);
    const look = this.lookOf(p.species);
    const x0 = this.gx + p.x * c;
    const y0 = this.gy + p.y * c;
    const w = p.axis === 'h' ? p.len * c : c;
    const h = p.axis === 'v' ? p.len * c : c;
    const inset = c * 0.1;
    const dir = v.dir;
    const head = headOf(p, dir);
    const hx = this.gx + (head.x + 0.5) * c;
    const hy = this.gy + (head.y + 0.5) * c;

    ctx.drawImage(this.cartSprite(p, hidden), x0, y0, w, h + 4);

    // Lift mode / hint highlight.
    if ((this.liftMode && v.mode === 'jam') || this.hintPid === p.id) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5);
      ctx.strokeStyle = this.hintPid === p.id ? HONEY : BERRY;
      ctx.lineWidth = 2.5 + pulse * 1.5;
      ctx.beginPath();
      ctx.roundRect(x0 + inset - 3, y0 + inset - 3, w - inset * 2 + 6, h - inset * 2 + 6, c * 0.3);
      ctx.stroke();
    }

    // Direction chevron at the front edge. Facing is for good now, so it reads clearly.
    const ex = hx + DX[dir] * c * 0.44;
    const ey = hy + DY[dir] * c * 0.44;
    const s = c * 0.14;
    const px = -DY[dir];
    const py = DX[dir];
    ctx.beginPath();
    ctx.moveTo(ex + DX[dir] * s, ey + DY[dir] * s);
    ctx.lineTo(ex + px * s * 1.15, ey + py * s * 1.15);
    ctx.lineTo(ex - px * s * 1.15, ey - py * s * 1.15);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.look.dark ? 'rgba(30,42,62,0.6)' : PAPER_HI;
    ctx.stroke();
    ctx.fillStyle = this.look.ink;
    ctx.fill();

    // Head: breathing, blinking, a curious tilt, a squash as it sets off, a jostle when bumped into.
    const r = c * 0.33;
    const sq: Squash = { ...this.breath(t, v.phase), rot: this.tilt(t, v.phase) };
    const still = reduced();
    const tk = t - v.tapAt;
    if (tk >= 0 && tk < 0.14 && !still) {
      const k = Math.sin((tk / 0.14) * Math.PI);
      sq.sx *= 1 + k * 0.08;
      sq.sy *= 1 - k * 0.1;
    }
    const wt = t - v.wiggleAt;
    if (wt >= 0 && wt < 0.3 && !still) sq.rot = (sq.rot ?? 0) + Math.sin(wt * 38) * 0.12 * (1 - wt / 0.3);
    drawHead(
      ctx,
      p.species,
      hx,
      hy,
      r,
      {
        look: dir,
        hat: look.hat,
        neck: look.neck,
        face: look.face,
        sleeping: sleepy,
        blink: !sleepy && this.blinking(t, v.phase),
        hidden,
      },
      this.dpr,
      sq,
    );

    // Sleepy bubble with how many families must go home first.
    if (sleepy) {
      const left = g.sleepLeft(p.id);
      const bx = hx + r * 0.9;
      const by = hy - r * 1.2 + (this.idleOn() ? Math.sin(t * 2) * 1.5 : 0);
      ctx.fillStyle = PAPER_HI;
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
        if (t < v.hopT0) continue;
        // Hop from the meadow edge (or straight up when lifted) to the pad.
        const to = this.spotCenter(v.spot);
        const from = this.exitPoint(p, v);
        const k = easeOutCubic(clamp01((t - v.hopT0) / Math.max(0.001, v.hopT1 - v.hopT0)));
        const x = lerp(from.x, to.x, k);
        const y = lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * this.spotW * 0.8;
        this.drawParked(t, p, v, x, y, v.load, lerp(0.9, 1, k), 1);
        continue;
      }
      if (v.mode === 'parked' && !(v.leaveAt > 0 && t >= v.leaveAt)) {
        const c = this.spotCenter(v.spot);
        this.drawParked(t, p, v, c.x, c.y, v.load, 1, 1);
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

  /**
   * A parent sitting on a pad: head on top, a cart with seats below, its name under the cart.
   * `cartOnly` leaves everyone out (the family just stepped off and the empty cart is fading).
   */
  private drawParked(t: number, p: ParentDef, v: ParentVis, x: number, y: number, load: number, scale: number, alpha: number, cartOnly = false): void {
    const ctx = this.ctx;
    const sw = this.spotW * scale;
    const sl = SPECIES_LOOK[p.species];
    const look = this.lookOf(p.species);
    ctx.save();
    ctx.globalAlpha *= alpha;
    // A happy bounce each time a baby lands.
    const lk = t - v.landAt;
    if (lk >= 0 && lk < 0.28 && !reduced() && !cartOnly) {
      const k = Math.sin((lk / 0.28) * Math.PI);
      const ay = y + sw * 0.5;
      ctx.translate(x, ay);
      ctx.scale(1 + k * 0.05, 1 - k * 0.07);
      ctx.translate(-x, -ay);
    }
    // Cart.
    const cw = sw * 0.9;
    const ch = sw * 0.34;
    const cy = y + sw * 0.32;
    ctx.fillStyle = sl.light;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2, cy - ch / 2, cw, ch, ch * 0.45);
    ctx.fill();
    paintCartPattern(ctx, look.cart, x - cw / 2, cy - ch / 2, cw, ch, ch * 0.45, sl);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2, cy - ch / 2, cw, ch, ch * 0.45);
    ctx.stroke();
    const seat0 = this.spotCenter(0).x;
    for (let i = 0; i < p.len; i++) {
      const s = this.seatPos(0, i, p.len);
      const sx = x + (s.x - seat0) * scale;
      if (i < load && !cartOnly) drawHead(ctx, p.species, sx, cy + 1, sw * 0.12, { baby: true, look: 2, neck: look.neck }, this.dpr);
      else {
        ctx.fillStyle = sl.body;
        ctx.globalAlpha *= 0.5;
        ctx.beginPath();
        ctx.arc(sx, cy, sw * 0.07, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha /= 0.5;
      }
    }
    if (!cartOnly) {
      drawHead(
        ctx,
        p.species,
        x,
        y - sw * 0.12,
        sw * 0.27,
        { hat: look.hat, neck: look.neck, face: look.face, look: 2, blink: this.blinking(t, v.phase) },
        this.dpr,
        { ...this.breath(t, v.phase), rot: this.tilt(t, v.phase + 1.3) },
      );
      if (look.tag) {
        if (look.name) this.nameTag(look.tag, look.name, x, y + sw * 0.6, sw * 1.08, 10);
        else paintTagCharm(ctx, look.tag, x + cw / 2 - sw * 0.1, cy - ch / 2, sw * 0.2);
      }
    }
    ctx.restore();
  }

  /** A name label that shrinks to fit `maxW`. */
  private nameTag(style: string, name: string, x: number, y: number, maxW: number, px: number): void {
    const ctx = this.ctx;
    ctx.font = `800 ${px}px Nunito, sans-serif`;
    const w = ctx.measureText(name).width + px * 2.3;
    const size = w > maxW ? Math.max(7, (px * maxW) / w) : px;
    paintNameTag(ctx, style, x, y, size, name);
  }

  /** Families walking home together: off the pad, babies hopping out behind, toward the nearer edge. */
  private drawWalkers(t: number, g: Game): void {
    const ctx = this.ctx;
    const walk = this.walkTime();
    for (const v of this.pv) {
      if (!(v.leaveAt > 0 && t >= v.leaveAt && t < v.leaveAt + walk)) continue;
      const p = g.def.parents[v.pid];
      const look = this.lookOf(p.species);
      const c = this.spotCenter(v.spot);
      const el = t - v.leaveAt;
      if (reduced()) {
        // A gentle fade where they sat.
        this.drawParked(t, p, v, c.x, c.y, p.len, 1, 1 - clamp01(el / walk));
        continue;
      }
      // The empty cart fades on the pad.
      this.drawParked(t, p, v, c.x, c.y, 0, 1, 1 - clamp01(el / 0.25), true);

      const sw = this.spotW;
      const side = v.walkSide;
      const heading: 1 | 3 = side > 0 ? 1 : 3;
      const r = sw * 0.2;
      const br = r * 0.66;
      const gap = br * 2.4;
      // They walk along the rim of the clearing, below the pads.
      const ground = this.gy - 5;
      const lineLen = r * 1.4 + p.len * gap;
      const edge = side < 0 ? -r * 1.2 : this.W + r * 1.2;
      const need = Math.abs(edge - c.x) + lineLen;
      const go = Math.max(0, el - 0.14);
      const dist = (need * go) / (WALK - 0.14);
      const px = c.x + side * dist;

      // Babies first (they're behind), hopping out of the cart one after another.
      for (let i = p.len - 1; i >= 0; i--) {
        const seat = this.seatPos(v.spot, i, p.len);
        const kb = clamp01((el - 0.04 - i * 0.05) / 0.2);
        const tx = px - side * (r * 1.4 + i * gap);
        const bx = lerp(seat.x, tx, easeOut(kb));
        const by = lerp(seat.y + br * 1.66, ground, kb) - Math.sin(kb * Math.PI) * br * 1.8;
        drawCritter(ctx, p.species, bx, by, br, { baby: true, heading, look: heading, neck: look.neck }, this.dpr, kb < 1 ? null : dist / (br * 0.5) + i * 1.3);
      }
      // The parent steps down off the pad and leads the way.
      const k0 = easeOut(clamp01(el / 0.16));
      const pr = lerp(sw * 0.27, r, k0);
      const py = lerp(c.y - sw * 0.12 + sw * 0.27 * 1.66, ground, k0) - Math.sin(k0 * Math.PI) * r * 0.7;
      drawCritter(
        ctx,
        p.species,
        px,
        py,
        pr,
        { heading, look: heading, hat: look.hat, neck: look.neck, face: look.face },
        this.dpr,
        k0 < 1 ? null : dist / (r * 0.5),
      );
      // Its name floats above them as they go.
      if (look.tag && look.name) {
        ctx.save();
        ctx.globalAlpha = 1 - clamp01((el - 0.75) / 0.3);
        this.nameTag(look.tag, look.name, Math.max(44, Math.min(this.W - 44, px)), py - pr * 4.4, 120, 11);
        ctx.restore();
      }
      // The family's trail puffs up behind the last baby.
      if (look.trail && t >= v.trailNext && go > 0) {
        v.trailNext = t + 0.085;
        const tailX = px - side * (r * 1.4 + (p.len - 1) * gap + br);
        this.trail.push({
          kind: look.trail,
          x: tailX,
          y: ground - br * (1.2 + Math.random() * 1.2),
          vx: -side * (12 + Math.random() * 16),
          vy: -18 - Math.random() * 22,
          rot: (Math.random() - 0.5) * 1.2,
          vr: (Math.random() - 0.5) * 3,
          size: br * (0.5 + Math.random() * 0.3),
          t0: t,
          life: 0.6 + Math.random() * 0.25,
        });
      }
    }
  }

  private drawTrail(t: number): void {
    const ctx = this.ctx;
    this.trail = this.trail.filter((b) => t - b.t0 < b.life);
    for (const b of this.trail) {
      const dt = t - b.t0;
      const k = dt / b.life;
      ctx.save();
      ctx.globalAlpha = 1 - k * k;
      paintTrailBit(ctx, b.kind, b.x + b.vx * dt, b.y + b.vy * dt, b.size * (0.8 + k * 0.4), b.rot + b.vr * dt);
      ctx.restore();
    }
  }

  // ───────── the baby line ─────────

  private drawQueue(t: number, g: Game, dt: number): void {
    const ctx = this.ctx;
    const q0 = this.vfront;
    const max = this.perRow * 2 - 1;
    const total = g.s.queue.length;
    const r = this.babyR;
    const idle = this.idleOn();
    for (let q = Math.min(total - 1, q0 + max - 1); q >= q0; q--) {
      const target = q - q0;
      // Newcomers walk in from the end of the path.
      const cur = Math.min(this.shown[q] ?? target, max);
      // Babies further back react a touch later, so moving up ripples down the line.
      const rate = reduced() ? 60 : 13 / (1 + 0.07 * target);
      const next = cur + (target - cur) * (1 - Math.exp(-dt * rate));
      this.shown[q] = Math.abs(next - target) < 0.01 ? target : next;
      const f = this.shown[q];
      const moving = Math.abs(f - target) > 0.02;
      const pos = this.slotPosF(f);
      const ph = (q * 1.618) % 6.283;
      if (!g.babyVisible(q)) {
        const rustle = idle && (t + q * 1.3) % 5 < 0.35 ? Math.sin(t * 30) * 1.2 : 0;
        this.drawBush(pos.x + rustle, pos.y - r * 0.85, r * 1.15);
        continue;
      }
      const sp = g.s.queue[q];
      const look = this.lookOf(sp);
      const heading = this.laneHeading(f);
      const front = q === q0 && !moving;
      const lookAround = idle && (t + ph * 3) % 9 < 0.9;
      // The baby at the front faces the pads and bounces, ready to hop.
      const ready = front && idle ? -Math.pow(Math.max(0, Math.sin(t * 3.1)), 6) * r * 0.35 : 0;
      drawCritter(
        ctx,
        sp,
        pos.x,
        pos.y + ready,
        r,
        { baby: true, heading, look: front || lookAround ? 2 : heading, neck: look.neck, blink: this.blinking(t, ph) },
        this.dpr,
        moving ? f * Math.PI * 2.2 : null,
        moving ? undefined : this.breath(t, ph, 0.03),
      );
    }
    const more = total - (q0 + max);
    if (more > 0) {
      const p = this.slotPos(max);
      const label = `+${more}`;
      const px = Math.round(r * 1.05);
      ctx.font = `700 ${px}px ${FONT_DISPLAY}, sans-serif`;
      const w = ctx.measureText(label).width + px * 1.1;
      const cy = p.y - r * 1.1;
      ctx.fillStyle = PAPER_HI;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, cy - px * 0.8, w, px * 1.6, px * 0.8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, cy + 1);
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

  /** A baby hopping from the front of the line into its family's cart. */
  private drawHops(t: number, g: Game): void {
    for (const h of this.hops) {
      if (t < h.t0) continue;
      if (!h.from) h.from = this.slotPos(0);
      const p = g.def.parents[h.pid];
      const look = this.lookOf(p.species);
      const to = this.seatPos(h.spot, h.seat, p.len);
      const k = easeOutCubic(clamp01((t - h.t0) / (h.t1 - h.t0)));
      const seatR = this.spotW * 0.12;
      const r = lerp(this.babyR, seatR, k);
      const x = lerp(h.from.x, to.x, k);
      const arc = Math.sin(k * Math.PI) * this.babyStep * 0.9;
      if (k < 0.7) {
        // Still a whole little animal mid-hop; its feet aim where its head will sit.
        const y = lerp(h.from.y, to.y + seatR * 1.66, k) - arc;
        drawCritter(this.ctx, h.species, x, y, r, { baby: true, heading: 3, look: 2, neck: look.neck }, this.dpr, null);
      } else {
        const y = lerp(h.from.y - this.babyR * 1.66, to.y, k) - arc;
        drawHead(this.ctx, h.species, x, y, r, { baby: true, look: 2, neck: look.neck }, this.dpr);
      }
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
      ctx.strokeStyle = PAPER_HI;
      ctx.strokeText(x.text, 0, 0);
      ctx.fillStyle = x.color;
      ctx.fillText(x.text, 0, 0);
      ctx.restore();
    }
  }
}
