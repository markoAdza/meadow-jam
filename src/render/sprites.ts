/**
 * The animals, drawn in code: gouache-flat fills with a Prussian-ink outline.
 * Every family has its own color *and* silhouette (ears, beak, spikes…), so they read without color too.
 * Heads stay upright; the eyes look where the parent is heading.
 * Drawn once per (species, size, options) into an offscreen canvas and reused.
 */
import { INK, SPECIES_LOOK } from '../config/theme';
import type { Dir } from '../game/grid';

export interface HeadOpts {
  baby?: boolean;
  look?: Dir | null;
  hat?: string | null;
  sleeping?: boolean;
  hidden?: boolean;
}

const BLUSH = 'rgba(233, 110, 135, 0.42)';
const LX = [0, 1, 0, -1];
const LY = [-1, 0, 1, 0];

const cache = new Map<string, HTMLCanvasElement>();

/** Draws a cached head centered on (cx, cy). `r` is the head radius in CSS pixels. */
export function drawHead(ctx: CanvasRenderingContext2D, species: number, cx: number, cy: number, r: number, o: HeadOpts = {}, dpr = 2): void {
  const rr = Math.max(4, Math.round(r * 2) / 2);
  const key = `${species}|${rr}|${o.baby ? 1 : 0}|${o.look ?? '-'}|${o.hat ?? '-'}|${o.sleeping ? 1 : 0}|${o.hidden ? 1 : 0}|${dpr}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 600) cache.clear();
    const size = Math.ceil(rr * 3.4);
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
  ctx.drawImage(c, cx - size / 2, cy - size * 0.56, size, size);
}

/** Paints a head at the origin. Exposed for the home scene and intro cards. */
export function paintHead(g: CanvasRenderingContext2D, species: number, r: number, o: HeadOpts = {}): void {
  const look = SPECIES_LOOK[species] ?? SPECIES_LOOK[0];
  const lw = Math.max(1.4, r * 0.085);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = lw;
  g.strokeStyle = INK;

  if (o.hidden) {
    blob(g, 0, 0, r, r * 0.94, '#DCD5BF');
    g.fillStyle = INK;
    g.font = `700 ${Math.round(r * 1.1)}px Grandstander, Nunito, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 0, r * 0.06);
    if (o.hat) paintHat(g, o.hat, r);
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
    if (o.sleeping) {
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
  g.fillStyle = BLUSH;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(s * r * (id === 4 ? 0.66 : 0.6), r * (id === 4 ? 0.18 : 0.26), r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Beak, noses, mouths, whiskers.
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
      break;
    }
    case 4: {
      g.beginPath();
      g.arc(0, r * 0.12, r * 0.42, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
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

  if (o.hat) paintHat(g, o.hat, r);
}

function blob(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, stroke = true): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) g.stroke();
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, alpha = 1): void {
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

function tri(g: CanvasRenderingContext2D, a: number[], b: number[], c: number[], fill: string, stroke = true, alpha = 1): void {
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.quadraticCurveTo((a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.08, (a[1] + b[1]) / 2, b[0], b[1]);
  g.quadraticCurveTo((b[0] + c[0]) / 2, (b[1] + c[1]) / 2 - (c[0] - b[0]) * 0.08, c[0], c[1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) g.stroke();
  g.restore();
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

/** Hats sit on the crown of the head, a little to one side. */
export function paintHat(g: CanvasRenderingContext2D, hat: string, r: number): void {
  g.save();
  g.lineWidth = Math.max(1.2, r * 0.075);
  g.strokeStyle = INK;
  switch (hat) {
    case 'flower': {
      g.translate(r * 0.46, -r * 0.78);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        blob(g, Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, r * 0.15, r * 0.15, '#FFFFFF');
      }
      blob(g, 0, 0, r * 0.13, r * 0.13, '#F6CF4E');
      break;
    }
    case 'bow': {
      g.translate(r * 0.42, -r * 0.8);
      g.rotate(0.3);
      tri(g, [0, 0], [-r * 0.42, -r * 0.24], [-r * 0.42, r * 0.24], '#D9506E');
      tri(g, [0, 0], [r * 0.42, -r * 0.24], [r * 0.42, r * 0.24], '#D9506E');
      blob(g, 0, 0, r * 0.11, r * 0.13, '#B23C58');
      break;
    }
    case 'leaf': {
      g.translate(r * 0.1, -r * 0.92);
      g.rotate(-0.5);
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(r * 0.36, -r * 0.3, 0, -r * 0.78);
      g.quadraticCurveTo(-r * 0.36, -r * 0.3, 0, 0);
      g.fillStyle = '#6FAF57';
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, r * 0.1);
      g.lineTo(0, -r * 0.6);
      g.stroke();
      break;
    }
    case 'beanie': {
      g.beginPath();
      g.moveTo(-r * 0.9, -r * 0.38);
      g.bezierCurveTo(-r * 0.92, -r * 1.25, r * 0.92, -r * 1.25, r * 0.9, -r * 0.38);
      g.closePath();
      g.fillStyle = '#5FA8C9';
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(-r * 0.96, -r * 0.52, r * 1.92, r * 0.26, r * 0.12);
      g.fillStyle = '#4B8FB0';
      g.fill();
      g.stroke();
      blob(g, 0, -r * 1.12, r * 0.18, r * 0.18, '#FBF8EC');
      break;
    }
    case 'straw': {
      blob(g, 0, -r * 0.7, r * 1.22, r * 0.24, '#E9C46A');
      g.beginPath();
      g.moveTo(-r * 0.56, -r * 0.72);
      g.bezierCurveTo(-r * 0.56, -r * 1.3, r * 0.56, -r * 1.3, r * 0.56, -r * 0.72);
      g.closePath();
      g.fillStyle = '#F2D488';
      g.fill();
      g.stroke();
      g.fillStyle = '#D9506E';
      g.fillRect(-r * 0.55, -r * 0.86, r * 1.1, r * 0.13);
      break;
    }
    case 'party': {
      g.translate(r * 0.22, -r * 0.78);
      g.rotate(0.28);
      g.beginPath();
      g.moveTo(-r * 0.36, 0);
      g.lineTo(0, -r * 0.92);
      g.lineTo(r * 0.36, 0);
      g.closePath();
      g.fillStyle = '#A994D8';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#F6CF4E';
      for (let i = 0; i < 3; i++) g.fillRect(-r, -r * (0.2 + i * 0.3), r * 2, r * 0.1);
      g.restore();
      g.stroke();
      blob(g, 0, -r * 0.94, r * 0.13, r * 0.13, '#F3A6BC');
      break;
    }
    case 'crown': {
      g.translate(0, -r * 0.8);
      g.beginPath();
      g.moveTo(-r * 0.5, 0);
      g.lineTo(-r * 0.56, -r * 0.5);
      g.lineTo(-r * 0.25, -r * 0.24);
      g.lineTo(0, -r * 0.6);
      g.lineTo(r * 0.25, -r * 0.24);
      g.lineTo(r * 0.56, -r * 0.5);
      g.lineTo(r * 0.5, 0);
      g.closePath();
      g.fillStyle = '#F3C343';
      g.fill();
      g.stroke();
      dot(g, 0, -r * 0.18, r * 0.08, '#D9506E');
      break;
    }
    case 'wreath': {
      const colors = ['#F3A6BC', '#FFFFFF', '#F6CF4E', '#A994D8', '#F3A6BC'];
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (1.15 + (i / 4) * 0.7);
        const x = Math.cos(a) * r * 0.86;
        const y = Math.sin(a) * r * 0.8 - r * 0.06;
        blob(g, x, y, r * 0.17, r * 0.17, colors[i]);
        dot(g, x, y, r * 0.06, '#E9A23B');
      }
      break;
    }
  }
  g.restore();
}
