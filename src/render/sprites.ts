/**
 * The animals, drawn in code: gouache-flat fills with a Prussian-ink outline.
 * Every family has its own color *and* silhouette (ears, beak, spikes…), so they read without color too.
 * Heads stay upright; the eyes look where the animal is heading.
 * Heads (with whatever the family wears) are drawn once per option set into an offscreen canvas and
 * reused; breathing and tilting are transforms on the cached image, so idle motion stays cheap.
 * `drawCritter` adds a small body with feet that step, for babies in line and families walking home.
 */
import { INK, SPECIES_LOOK } from '../config/theme';
import type { Dir } from '../game/grid';
import { blob, dot, paintFace, paintHat, paintNeck, tri, type FaceAnchors } from './outfits';

export { paintHat } from './outfits';

export interface HeadOpts {
  baby?: boolean;
  look?: Dir | null;
  hat?: string | null;
  neck?: string | null;
  face?: string | null;
  sleeping?: boolean;
  /** Eyes shut for a blink. */
  blink?: boolean;
  /** Shy parent: a plain "?" with no outfit. */
  hidden?: boolean;
}

/** Breathing, squash and tilt, anchored at the chin (or the feet for a critter). */
export interface Squash {
  sx: number;
  sy: number;
  rot?: number;
}

const BLUSH = 'rgba(233, 110, 135, 0.42)';
const LX = [0, 1, 0, -1];
const LY = [-1, 0, 1, 0];

const cache = new Map<string, HTMLCanvasElement>();

/** Draws a cached head centered on (cx, cy). `r` is the head radius in CSS pixels. */
export function drawHead(ctx: CanvasRenderingContext2D, species: number, cx: number, cy: number, r: number, o: HeadOpts = {}, dpr = 2, sq?: Squash): void {
  const rr = Math.max(4, Math.round(r * 2) / 2);
  const hidden = !!o.hidden;
  const key = `${species}|${rr}|${o.baby ? 1 : 0}|${o.look ?? '-'}|${hidden ? '-' : (o.hat ?? '-')}|${hidden ? '-' : (o.neck ?? '-')}|${
    hidden ? '-' : (o.face ?? '-')
  }|${o.sleeping ? 1 : 0}|${o.blink ? 1 : 0}|${hidden ? 1 : 0}|${dpr}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 900) cache.clear();
    const size = Math.ceil(rr * 3.6);
    c = document.createElement('canvas');
    c.width = Math.ceil(size * dpr);
    c.height = Math.ceil(size * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.translate(size / 2, size * 0.56);
    paintHead(g, species, rr, o);
    cache.set(key, c);
  }
  const size = c.width / dpr;
  if (sq && (sq.sx !== 1 || sq.sy !== 1 || sq.rot)) {
    const ay = cy + r * 0.9;
    ctx.save();
    ctx.translate(cx, ay);
    if (sq.rot) ctx.rotate(sq.rot);
    ctx.scale(sq.sx, sq.sy);
    ctx.drawImage(c, -size / 2, cy - ay - size * 0.56, size, size);
    ctx.restore();
    return;
  }
  ctx.drawImage(c, cx - size / 2, cy - size * 0.56, size, size);
}

/** Paints a head at the origin. Exposed for the home scene, intro cards and the dress-up preview. */
export function paintHead(g: CanvasRenderingContext2D, species: number, r: number, o: HeadOpts = {}): void {
  const look = SPECIES_LOOK[species] ?? SPECIES_LOOK[0];
  const lw = Math.max(1.4, r * 0.085);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = lw;
  g.strokeStyle = INK;

  if (o.hidden) {
    // A shy parent shows nothing that would give its family away, outfit included.
    blob(g, 0, 0, r, r * 0.94, '#DCD5BF');
    g.fillStyle = INK;
    g.font = `700 ${Math.round(r * 1.1)}px Grandstander, Nunito, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 0, r * 0.06);
    return;
  }

  const id = species;
  // Behind the head: ears, spikes.
  switch (id) {
    case 1: // bunny: long ears
      for (const s of [-1, 1]) {
        g.save();
        g.translate(s * r * 0.36, -r * 1.02);
        g.rotate(s * 0.16);
        blob(g, 0, 0, r * 0.25, r * (o.baby ? 0.5 : 0.64), look.body);
        g.fillStyle = look.accent;
        g.globalAlpha = 0.45;
        g.beginPath();
        g.ellipse(0, r * 0.06, r * 0.11, r * (o.baby ? 0.34 : 0.46), 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      break;
    case 2: // cat: triangle ears
      for (const s of [-1, 1]) {
        tri(g, [s * r * 0.92, -r * 0.3], [s * r * 0.78, -r * 1.22], [s * r * 0.2, -r * 0.82], look.body);
        tri(g, [s * r * 0.74, -r * 0.48], [s * r * 0.7, -r * 0.98], [s * r * 0.4, -r * 0.76], look.accent, false, 0.5);
      }
      break;
    case 3: // fox: tall pointy ears with dark tips
      for (const s of [-1, 1]) {
        tri(g, [s * r * 0.98, -r * 0.2], [s * r * 0.86, -r * 1.42], [s * r * 0.18, -r * 0.8], look.body);
        tri(g, [s * r * 0.92, -r * 1.02], [s * r * 0.86, -r * 1.42], [s * r * 0.62, -r * 1.12], look.accent, false, 0.9);
      }
      break;
    case 5: // bear: round ears
      for (const s of [-1, 1]) {
        blob(g, s * r * 0.68, -r * 0.7, r * 0.32, r * 0.32, look.body);
        dot(g, s * r * 0.68, -r * 0.7, r * 0.16, look.light);
      }
      break;
    case 6: {
      // hedgehog: a crown of spikes
      const n = 11;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = Math.PI + (i / n) * Math.PI;
        const out = i % 2 === 0 ? 1.28 : 0.92;
        const x = Math.cos(a) * r * out * 1.04;
        const y = Math.sin(a) * r * out + r * 0.08;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = look.deep;
      g.fill();
      g.stroke();
      break;
    }
    case 7: // mouse: big round ears
      for (const s of [-1, 1]) {
        blob(g, s * r * 0.74, -r * 0.62, r * 0.44, r * 0.44, look.body);
        dot(g, s * r * 0.74, -r * 0.62, r * 0.25, look.accent, 0.45);
      }
      break;
  }

  // Head.
  if (id === 4) blob(g, 0, r * 0.06, r * 1.1, r * 0.84, look.body); // frog: wide
  else blob(g, 0, 0, r, r * 0.94, look.body);

  // Face patches.
  if (id === 3) {
    // fox: white cheeks
    g.save();
    clipHead(g, r);
    g.fillStyle = look.light;
    g.beginPath();
    g.ellipse(-r * 0.42, r * 0.44, r * 0.6, r * 0.5, 0.3, 0, Math.PI * 2);
    g.ellipse(r * 0.42, r * 0.44, r * 0.6, r * 0.5, -0.3, 0, Math.PI * 2);
    g.fill();
    g.restore();
    outlineHead(g, r);
  } else if (id === 6) {
    // hedgehog: pale face
    g.save();
    clipHead(g, r);
    g.fillStyle = look.light;
    g.beginPath();
    g.ellipse(0, r * 0.32, r * 0.86, r * 0.72, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    outlineHead(g, r);
  } else if (id === 5 || id === 1) {
    blob(g, 0, r * 0.36, r * 0.42, r * 0.3, look.light, id === 5);
  }

  // Frog eye bumps sit on top of the head.
  const eyeY = id === 4 ? -r * 0.62 : o.baby ? r * 0.02 : -r * 0.06;
  const eyeX = id === 4 ? r * 0.5 : r * 0.34;
  if (id === 4) for (const s of [-1, 1]) blob(g, s * eyeX, eyeY, r * 0.36, r * 0.34, look.body);

  // Eyes.
  const er = r * (o.baby ? 0.15 : 0.12) * (id === 4 ? 1.25 : 1);
  const lx = o.look != null ? LX[o.look] * er * 0.45 : 0;
  const ly = o.look != null ? LY[o.look] * er * 0.45 : 0;
  for (const s of [-1, 1]) {
    const x = s * eyeX;
    if (o.sleeping || o.blink) {
      if (id === 4 && o.blink) dot(g, x, eyeY, er * 1.5, look.body);
      g.beginPath();
      g.arc(x, eyeY - er * 0.2, er * 0.95, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
    } else {
      if (id === 4) dot(g, x, eyeY, er * 1.5, '#FFFFFF');
      dot(g, x + lx, eyeY + ly, er, INK);
      dot(g, x + lx + er * 0.35, eyeY + ly - er * 0.38, er * 0.36, '#FFFFFF');
    }
  }

  // Cheeks.
  const cheekX = r * (id === 4 ? 0.66 : 0.6);
  const cheekY = r * (id === 4 ? 0.18 : 0.26);
  g.fillStyle = BLUSH;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(s * cheekX, cheekY, r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Beak, noses, mouths, whiskers.
  let mouthY = r * 0.42;
  switch (id) {
    case 0: {
      // duck: flat orange bill + a tuft
      blob(g, 0, r * 0.34, r * 0.42, r * 0.18, look.accent);
      g.beginPath();
      g.moveTo(-r * 0.05, -r * 0.92);
      g.quadraticCurveTo(r * 0.05, -r * 1.3, r * 0.26, -r * 1.12);
      g.moveTo(r * 0.04, -r * 0.92);
      g.quadraticCurveTo(r * 0.2, -r * 1.16, r * 0.4, -r * 1.0);
      g.stroke();
      mouthY = r * 0.56;
      break;
    }
    case 4: {
      g.beginPath();
      g.arc(0, r * 0.12, r * 0.42, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
      mouthY = r * 0.36;
      break;
    }
    default: {
      const ny = id === 5 || id === 1 ? r * 0.28 : r * 0.24;
      const nose = id === 3 || id === 5 || id === 6 ? INK : look.accent;
      blob(g, 0, ny, r * 0.1, r * 0.075, nose, false);
      g.beginPath();
      g.moveTo(-r * 0.14, ny + r * 0.16);
      g.quadraticCurveTo(-r * 0.07, ny + r * 0.24, 0, ny + r * 0.1);
      g.quadraticCurveTo(r * 0.07, ny + r * 0.24, r * 0.14, ny + r * 0.16);
      g.stroke();
      mouthY = ny + r * 0.11;
      if (id === 2 || id === 7) {
        g.lineWidth = lw * 0.6;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(s * r * 0.3, ny + r * 0.02);
          g.lineTo(s * r * 0.86, ny - r * 0.06);
          g.moveTo(s * r * 0.3, ny + r * 0.1);
          g.lineTo(s * r * 0.84, ny + r * 0.16);
          g.stroke();
        }
        g.lineWidth = lw;
      }
    }
  }

  const anchors: FaceAnchors = { eyeX, eyeY, er, cheekX, cheekY, mouthY };
  if (o.face) paintFace(g, o.face, r, anchors);
  if (o.neck) paintNeck(g, o.neck, r);
  if (o.hat) paintHat(g, o.hat, r);
}

function clipHead(g: CanvasRenderingContext2D, r: number): void {
  g.beginPath();
  g.ellipse(0, 0, r, r * 0.94, 0, 0, Math.PI * 2);
  g.clip();
}

function outlineHead(g: CanvasRenderingContext2D, r: number): void {
  g.beginPath();
  g.ellipse(0, 0, r, r * 0.94, 0, 0, Math.PI * 2);
  g.stroke();
}

// ───────── whole little animals ─────────

export interface CritterOpts extends HeadOpts {
  /** Which way the body points: 1 right, 3 left. */
  heading?: 1 | 3;
}

/**
 * A small whole animal standing with its feet at (x, y). `r` is the head radius.
 * `step` is the walk phase in radians: feet lift in turn and the body bobs.
 * `sq` squashes and stretches the whole animal from its feet.
 */
export function drawCritter(
  ctx: CanvasRenderingContext2D,
  species: number,
  x: number,
  y: number,
  r: number,
  o: CritterOpts = {},
  dpr = 2,
  step: number | null = null,
  sq?: Squash,
): void {
  const look = SPECIES_LOOK[species] ?? SPECIES_LOOK[0];
  const side = o.heading === 1 ? 1 : -1;
  const walking = step !== null;
  const bob = walking ? Math.abs(Math.sin(step)) * r * 0.12 : 0;
  ctx.save();
  ctx.translate(x, y);
  if (sq) {
    if (sq.rot) ctx.rotate(sq.rot);
    ctx.scale(sq.sx, sq.sy);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.1, r * 0.08);

  // Shadow.
  ctx.fillStyle = 'rgba(46, 58, 75, 0.13)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.04, r * 0.62, r * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Feet.
  const footCol = species === 0 ? look.accent : look.deep;
  for (const s of [-1, 1]) {
    const lift = walking ? Math.max(0, Math.sin(step + (s > 0 ? 0 : Math.PI))) * r * 0.2 : 0;
    blob(ctx, s * r * 0.26, -r * 0.06 - lift, r * 0.17, r * 0.1, footCol);
  }

  const by = -r * 0.52 - bob;
  // Tail, behind the body.
  paintTail(ctx, species, -side * r * 0.5, by - r * 0.04, r, look);
  // Body and belly.
  blob(ctx, 0, by, r * 0.64, r * 0.5, look.body);
  if (species !== 6) blob(ctx, side * r * 0.1, by + r * 0.1, r * 0.34, r * 0.28, look.light, false);
  else {
    // hedgehog: a few back spikes
    ctx.fillStyle = look.deep;
    for (let i = 0; i < 3; i++) {
      const bx = -side * r * (0.15 + i * 0.16);
      tri(ctx, [bx - r * 0.1, by - r * 0.3], [bx - side * r * 0.12, by - r * 0.62], [bx + r * 0.12, by - r * 0.34], look.deep);
    }
  }
  ctx.restore();

  // Head on top (cached, outfit included), riding the bob.
  const sx = sq?.sx ?? 1;
  const sy = sq?.sy ?? 1;
  const hy = y + (-r * 1.66 - bob) * sy;
  drawHead(ctx, species, x, hy, r * Math.min(sx, 1.04), o, dpr, sq?.rot ? { sx: 1, sy: 1, rot: sq.rot } : undefined);
}

function paintTail(g: CanvasRenderingContext2D, species: number, x: number, y: number, r: number, look: (typeof SPECIES_LOOK)[number]): void {
  const s = Math.sign(x) || 1;
  switch (species) {
    case 0: // duck: a perky tail
      tri(g, [x - s * r * 0.1, y - r * 0.1], [x + s * r * 0.3, y - r * 0.34], [x + s * r * 0.05, y + r * 0.12], look.body);
      break;
    case 1: // bunny: a cotton puff
      blob(g, x, y + r * 0.04, r * 0.2, r * 0.2, '#FFFFFF');
      break;
    case 2: // cat: a curly tail
    case 7: // mouse: a thin one
      g.save();
      g.strokeStyle = INK;
      g.lineWidth = species === 2 ? r * 0.22 : r * 0.12;
      g.beginPath();
      g.moveTo(x, y + r * 0.1);
      g.quadraticCurveTo(x + s * r * 0.5, y + r * 0.1, x + s * r * 0.45, y - r * 0.45);
      g.stroke();
      g.strokeStyle = species === 2 ? look.body : look.accent;
      g.lineWidth = species === 2 ? r * 0.12 : r * 0.05;
      g.stroke();
      g.restore();
      break;
    case 3: // fox: big brush with a white tip
      g.save();
      g.beginPath();
      g.ellipse(x + s * r * 0.22, y - r * 0.12, r * 0.38, r * 0.2, -s * 0.6, 0, Math.PI * 2);
      g.fillStyle = look.body;
      g.fill();
      g.stroke();
      g.restore();
      blob(g, x + s * r * 0.48, y - r * 0.32, r * 0.12, r * 0.1, look.light);
      break;
    case 5: // bear: a nub
      blob(g, x, y, r * 0.12, r * 0.12, look.body);
      break;
  }
}
