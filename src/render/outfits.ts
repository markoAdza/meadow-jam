/**
 * Everything a family can wear, drawn in code in the same gouache-and-ink style as the animals.
 * Painters work at the origin of a head of radius `r` (see sprites.ts), except carts, tags and trails,
 * which take their own box. Each is a switch on the item id from game/cosmetics.ts.
 */
import { INK, type SpeciesLook } from '../config/theme';

type G = CanvasRenderingContext2D;

// ───────── shared little shapes ─────────

export function blob(g: G, x: number, y: number, rx: number, ry: number, fill: string, stroke = true): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) g.stroke();
}

export function dot(g: G, x: number, y: number, r: number, fill: string, alpha = 1): void {
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

export function tri(g: G, a: number[], b: number[], c: number[], fill: string, stroke = true, alpha = 1): void {
  g.save();
  g.globalAlpha *= alpha;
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

/** Heart path centered on (x, y), about 2s wide. */
export function heartPath(g: G, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.4, x, y - s * 0.4);
  g.bezierCurveTo(x + s * 0.6, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
  g.closePath();
}

/** Star path with `n` points. */
export function starPath(g: G, x: number, y: number, outer: number, inner = outer * 0.48, n = 5, rot = -Math.PI / 2): void {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = rot + (i / (n * 2)) * Math.PI * 2;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function flower(g: G, x: number, y: number, s: number, petal: string, center = '#F6CF4E'): void {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    dot(g, x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.5, petal);
  }
  dot(g, x, y, s * 0.36, center);
}

// ───────── hats ─────────

/** Hats sit on the crown of the head. */
export function paintHat(g: G, hat: string, r: number): void {
  g.save();
  g.lineWidth = Math.max(1.2, r * 0.075);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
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
    case 'cherry': {
      g.translate(r * 0.5, -r * 0.8);
      g.strokeStyle = '#4F7F3A';
      g.beginPath();
      g.moveTo(-r * 0.14, r * 0.14);
      g.quadraticCurveTo(-r * 0.06, -r * 0.18, r * 0.04, -r * 0.3);
      g.moveTo(r * 0.18, r * 0.12);
      g.quadraticCurveTo(r * 0.14, -r * 0.14, r * 0.04, -r * 0.3);
      g.stroke();
      g.strokeStyle = INK;
      g.save();
      g.translate(r * 0.14, -r * 0.3);
      g.rotate(-0.5);
      blob(g, r * 0.1, 0, r * 0.13, r * 0.06, '#7FB65E');
      g.restore();
      blob(g, -r * 0.14, r * 0.2, r * 0.14, r * 0.14, '#D9506E');
      blob(g, r * 0.18, r * 0.18, r * 0.14, r * 0.14, '#D9506E');
      dot(g, -r * 0.19, r * 0.15, r * 0.04, '#FFFFFF', 0.8);
      dot(g, r * 0.13, r * 0.13, r * 0.04, '#FFFFFF', 0.8);
      break;
    }
    case 'beret': {
      g.translate(-r * 0.08, -r * 0.8);
      g.rotate(-0.16);
      blob(g, 0, 0, r * 0.9, r * 0.3, '#B8475E');
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.ellipse(-r * 0.1, -r * 0.06, r * 0.55, r * 0.14, 0, Math.PI * 1.1, Math.PI * 1.7);
      g.stroke();
      g.strokeStyle = INK;
      blob(g, r * 0.05, -r * 0.3, r * 0.07, r * 0.09, '#B8475E');
      break;
    }
    case 'sailor': {
      g.translate(0, -r * 0.76);
      g.beginPath();
      g.moveTo(-r * 0.66, 0);
      g.bezierCurveTo(-r * 0.7, -r * 0.6, r * 0.7, -r * 0.6, r * 0.66, 0);
      g.closePath();
      g.fillStyle = '#FBF8EC';
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(-r * 0.7, -r * 0.08, r * 1.4, r * 0.22, r * 0.1);
      g.fillStyle = '#4B79B0';
      g.fill();
      g.stroke();
      dot(g, 0, r * 0.03, r * 0.06, '#F6CF4E');
      break;
    }
    case 'mushroom': {
      g.translate(0, -r * 0.7);
      g.beginPath();
      g.ellipse(0, 0, r * 0.98, r * 0.66, 0, Math.PI, 0);
      g.closePath();
      g.fillStyle = '#D9506E';
      g.fill();
      g.stroke();
      for (const [x, y, s] of [
        [-0.5, -0.24, 0.12],
        [0.08, -0.46, 0.13],
        [0.52, -0.2, 0.1],
        [-0.12, -0.14, 0.07],
      ])
        dot(g, x * r, y * r, s * r, '#FFFFFF');
      break;
    }
    case 'chef': {
      g.translate(0, -r * 0.8);
      blob(g, -r * 0.34, -r * 0.34, r * 0.3, r * 0.3, '#FFFFFF');
      blob(g, r * 0.34, -r * 0.34, r * 0.3, r * 0.3, '#FFFFFF');
      blob(g, 0, -r * 0.52, r * 0.36, r * 0.36, '#FFFFFF');
      g.beginPath();
      g.roundRect(-r * 0.52, -r * 0.12, r * 1.04, r * 0.3, r * 0.06);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.stroke();
      break;
    }
    case 'cowboy': {
      g.translate(0, -r * 0.74);
      g.beginPath();
      g.moveTo(-r * 0.52, -r * 0.02);
      g.lineTo(-r * 0.48, -r * 0.6);
      g.quadraticCurveTo(0, -r * 0.4, r * 0.48, -r * 0.6);
      g.lineTo(r * 0.52, -r * 0.02);
      g.closePath();
      g.fillStyle = '#C48A5A';
      g.fill();
      g.stroke();
      g.fillStyle = '#7D573C';
      g.fillRect(-r * 0.51, -r * 0.2, r * 1.02, r * 0.12);
      g.beginPath();
      g.moveTo(-r * 1.18, -r * 0.18);
      g.quadraticCurveTo(0, r * 0.26, r * 1.18, -r * 0.18);
      g.quadraticCurveTo(0, r * 0.04, -r * 1.18, -r * 0.18);
      g.closePath();
      g.fillStyle = '#B07A4F';
      g.fill();
      g.stroke();
      break;
    }
    case 'tophat': {
      g.translate(r * 0.06, -r * 0.8);
      g.rotate(0.08);
      g.beginPath();
      g.roundRect(-r * 0.44, -r * 0.86, r * 0.88, r * 0.86, r * 0.06);
      g.fillStyle = '#3B4659';
      g.fill();
      g.stroke();
      g.fillStyle = '#C9546C';
      g.fillRect(-r * 0.43, -r * 0.3, r * 0.86, r * 0.15);
      blob(g, 0, 0, r * 0.76, r * 0.14, '#3B4659');
      break;
    }
    case 'santa': {
      g.translate(0, -r * 0.78);
      g.beginPath();
      g.moveTo(-r * 0.72, 0);
      g.bezierCurveTo(-r * 0.62, -r * 1.02, r * 0.42, -r * 1.08, r * 0.98, -r * 0.42);
      g.quadraticCurveTo(r * 0.5, -r * 0.5, r * 0.72, 0);
      g.closePath();
      g.fillStyle = '#D9506E';
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(-r * 0.8, -r * 0.12, r * 1.6, r * 0.28, r * 0.14);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.stroke();
      blob(g, r * 1.0, -r * 0.42, r * 0.17, r * 0.17, '#FFFFFF');
      break;
    }
    case 'headphones': {
      g.beginPath();
      g.ellipse(0, -r * 0.05, r * 1.0, r * 1.04, 0, Math.PI * 1.06, Math.PI * 1.94);
      g.lineWidth = r * 0.16;
      g.stroke();
      g.strokeStyle = '#A994D8';
      g.lineWidth = r * 0.08;
      g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = Math.max(1.2, r * 0.075);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.roundRect(s * r * 0.98 - r * 0.17, -r * 0.3, r * 0.34, r * 0.52, r * 0.15);
        g.fillStyle = '#A994D8';
        g.fill();
        g.stroke();
        dot(g, s * r * 0.98, -r * 0.04, r * 0.08, '#F3A6BC');
      }
      break;
    }
    case 'antlers': {
      const branch = () => {
        for (const s of [-1, 1]) {
          g.moveTo(s * r * 0.38, -r * 0.72);
          g.lineTo(s * r * 0.56, -r * 1.36);
          g.moveTo(s * r * 0.49, -r * 1.1);
          g.lineTo(s * r * 0.84, -r * 1.22);
          g.moveTo(s * r * 0.54, -r * 1.28);
          g.lineTo(s * r * 0.38, -r * 1.52);
        }
      };
      g.beginPath();
      branch();
      g.lineWidth = r * 0.2;
      g.stroke();
      g.beginPath();
      branch();
      g.strokeStyle = '#B07A4F';
      g.lineWidth = r * 0.11;
      g.stroke();
      break;
    }
    case 'wizard': {
      g.translate(r * 0.12, -r * 0.78);
      g.rotate(0.12);
      g.beginPath();
      g.moveTo(-r * 0.5, -r * 0.02);
      g.quadraticCurveTo(-r * 0.1, -r * 0.7, r * 0.12, -r * 1.34);
      g.quadraticCurveTo(r * 0.2, -r * 0.6, r * 0.5, -r * 0.02);
      g.closePath();
      g.fillStyle = '#8F7BC8';
      g.fill();
      g.stroke();
      blob(g, 0, 0, r * 0.82, r * 0.16, '#7E68B5');
      g.fillStyle = '#F6CF4E';
      starPath(g, -r * 0.02, -r * 0.48, r * 0.13);
      g.fill();
      starPath(g, r * 0.12, -r * 0.88, r * 0.08);
      g.fill();
      break;
    }
    case 'halo': {
      g.translate(0, -r * 1.3);
      g.beginPath();
      g.ellipse(0, 0, r * 0.6, r * 0.16, 0, 0, Math.PI * 2);
      g.lineWidth = r * 0.14;
      g.stroke();
      g.strokeStyle = '#F6CF4E';
      g.lineWidth = r * 0.075;
      g.stroke();
      break;
    }
  }
  g.restore();
}

// ───────── neckwear ─────────

/** Sits under the chin, overlapping the bottom of the head. */
export function paintNeck(g: G, id: string, r: number): void {
  g.save();
  g.lineWidth = Math.max(1.1, r * 0.07);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  switch (id) {
    case 'bowtie':
      g.translate(0, r * 0.94);
      tri(g, [0, 0], [-r * 0.38, -r * 0.2], [-r * 0.38, r * 0.2], '#D9506E');
      tri(g, [0, 0], [r * 0.38, -r * 0.2], [r * 0.38, r * 0.2], '#D9506E');
      blob(g, 0, 0, r * 0.1, r * 0.12, '#B23C58');
      break;
    case 'bandana':
      g.translate(0, r * 0.76);
      g.beginPath();
      g.moveTo(-r * 0.66, 0);
      g.quadraticCurveTo(0, r * 0.18, r * 0.66, 0);
      g.lineTo(0, r * 0.58);
      g.closePath();
      g.fillStyle = '#D9506E';
      g.fill();
      g.stroke();
      for (const [x, y] of [
        [-0.24, 0.16],
        [0.22, 0.15],
        [0, 0.34],
      ])
        dot(g, x * r, y * r, r * 0.05, '#FFFFFF', 0.9);
      break;
    case 'scarf': {
      g.translate(0, r * 0.88);
      const col = '#E58A6B';
      g.save();
      g.translate(r * 0.3, r * 0.1);
      g.rotate(0.18);
      g.beginPath();
      g.roundRect(-r * 0.12, 0, r * 0.26, r * 0.56, r * 0.08);
      g.fillStyle = col;
      g.fill();
      g.stroke();
      g.restore();
      g.beginPath();
      g.roundRect(-r * 0.74, -r * 0.15, r * 1.48, r * 0.3, r * 0.15);
      g.fillStyle = col;
      g.fill();
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      for (const x of [-0.42, -0.1, 0.22, 0.5]) {
        g.beginPath();
        g.moveTo(x * r, -r * 0.1);
        g.lineTo(x * r, r * 0.1);
        g.stroke();
      }
      break;
    }
    case 'bell':
      g.translate(0, r * 0.86);
      g.beginPath();
      g.roundRect(-r * 0.64, -r * 0.09, r * 1.28, r * 0.18, r * 0.09);
      g.fillStyle = '#C9546C';
      g.fill();
      g.stroke();
      blob(g, 0, r * 0.2, r * 0.16, r * 0.15, '#F3C343');
      g.beginPath();
      g.moveTo(-r * 0.08, r * 0.24);
      g.lineTo(r * 0.08, r * 0.24);
      g.stroke();
      dot(g, -r * 0.05, r * 0.14, r * 0.035, '#FFFFFF', 0.85);
      break;
    case 'sailorcollar':
      g.translate(0, r * 0.8);
      g.beginPath();
      g.moveTo(-r * 0.74, -r * 0.04);
      g.lineTo(r * 0.74, -r * 0.04);
      g.lineTo(r * 0.44, r * 0.38);
      g.lineTo(0, r * 0.14);
      g.lineTo(-r * 0.44, r * 0.38);
      g.closePath();
      g.fillStyle = '#4B79B0';
      g.fill();
      g.stroke();
      g.strokeStyle = '#FFFFFF';
      g.beginPath();
      g.moveTo(-r * 0.58, r * 0.04);
      g.lineTo(-r * 0.4, r * 0.27);
      g.moveTo(r * 0.58, r * 0.04);
      g.lineTo(r * 0.4, r * 0.27);
      g.stroke();
      g.strokeStyle = INK;
      tri(g, [0, r * 0.12], [-r * 0.14, r * 0.36], [r * 0.14, r * 0.36], '#D9506E');
      break;
    case 'lei': {
      const cols = ['#F3A6BC', '#FFFFFF', '#F6CF4E', '#C8B6EC'];
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.1 + (i / 6) * 0.8);
        const x = Math.cos(a) * r * 0.7;
        const y = r * 0.7 + Math.sin(a) * r * 0.34;
        blob(g, x, y, r * 0.13, r * 0.13, cols[i % cols.length]);
        dot(g, x, y, r * 0.045, '#E9A23B');
      }
      break;
    }
    case 'locket':
      g.strokeStyle = '#C9A23A';
      g.beginPath();
      g.moveTo(-r * 0.52, r * 0.76);
      g.quadraticCurveTo(0, r * 1.2, r * 0.52, r * 0.76);
      g.stroke();
      g.strokeStyle = INK;
      heartPath(g, 0, r * 1.02, r * 0.13);
      g.fillStyle = '#F3C343';
      g.fill();
      g.stroke();
      break;
    case 'pearls':
      g.lineWidth = Math.max(0.8, r * 0.04);
      for (let i = 0; i <= 8; i++) {
        const x = -r * 0.58 + i * ((r * 1.16) / 8);
        const y = r * 0.8 + Math.sin((i / 8) * Math.PI) * r * 0.24;
        blob(g, x, y, r * 0.085, r * 0.085, '#FBF8EC');
      }
      break;
  }
  g.restore();
}

// ───────── faces ─────────

/** Where the face features are on this head (from sprites.ts). */
export interface FaceAnchors {
  eyeX: number;
  eyeY: number;
  /** Eye radius. */
  er: number;
  cheekX: number;
  cheekY: number;
  /** Just under the nose or bill. */
  mouthY: number;
}

export function paintFace(g: G, id: string, r: number, a: FaceAnchors): void {
  g.save();
  g.lineWidth = Math.max(1.1, r * 0.06);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const lens = Math.max(a.er * 2.3, r * 0.24);
  switch (id) {
    case 'freckles':
      for (const s of [-1, 1])
        for (const [dx, dy] of [
          [-0.08, 0],
          [0.06, -0.04],
          [0.04, 0.07],
        ])
          dot(g, s * a.cheekX + dx * r, a.cheekY - r * 0.04 + dy * r, r * 0.032, '#A86B45', 0.75);
      break;
    case 'starcheeks':
      g.lineWidth = Math.max(0.8, r * 0.035);
      for (const s of [-1, 1]) {
        starPath(g, s * a.cheekX, a.cheekY, r * 0.13);
        g.fillStyle = '#F6CF4E';
        g.fill();
        g.stroke();
      }
      break;
    case 'round':
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(s * a.eyeX, a.eyeY, lens, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fill();
        g.stroke();
      }
      g.beginPath();
      g.moveTo(-a.eyeX + lens, a.eyeY);
      g.quadraticCurveTo(0, a.eyeY - lens * 0.4, a.eyeX - lens, a.eyeY);
      g.stroke();
      break;
    case 'sunnies':
      for (const s of [-1, 1]) {
        g.beginPath();
        g.roundRect(s * a.eyeX - lens * 1.05, a.eyeY - lens * 0.7, lens * 2.1, lens * 1.4, lens * 0.55);
        g.fillStyle = '#3B4659';
        g.fill();
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.6)';
        g.beginPath();
        g.moveTo(s * a.eyeX - lens * 0.55, a.eyeY - lens * 0.3);
        g.lineTo(s * a.eyeX - lens * 0.15, a.eyeY - lens * 0.42);
        g.stroke();
        g.strokeStyle = INK;
      }
      g.beginPath();
      g.moveTo(-a.eyeX + lens, a.eyeY - lens * 0.2);
      g.lineTo(a.eyeX - lens, a.eyeY - lens * 0.2);
      g.stroke();
      break;
    case 'heartshades':
      for (const s of [-1, 1]) {
        heartPath(g, s * a.eyeX, a.eyeY - lens * 0.05, lens * 0.78);
        g.fillStyle = '#E0607F';
        g.fill();
        g.stroke();
        dot(g, s * a.eyeX - lens * 0.35, a.eyeY - lens * 0.35, lens * 0.16, '#FFFFFF', 0.7);
      }
      g.beginPath();
      g.moveTo(-a.eyeX + lens * 0.9, a.eyeY - lens * 0.2);
      g.lineTo(a.eyeX - lens * 0.9, a.eyeY - lens * 0.2);
      g.stroke();
      break;
    case 'monocle':
      g.beginPath();
      g.arc(a.eyeX, a.eyeY, lens * 1.05, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fill();
      g.lineWidth = Math.max(1.6, r * 0.09);
      g.stroke();
      g.strokeStyle = '#E2B53C';
      g.lineWidth = Math.max(0.8, r * 0.045);
      g.stroke();
      g.beginPath();
      g.moveTo(a.eyeX + lens * 0.8, a.eyeY + lens * 0.7);
      g.quadraticCurveTo(a.eyeX + lens * 1.4, a.eyeY + r * 0.4, a.eyeX + lens * 0.6, a.eyeY + r * 0.75);
      g.stroke();
      break;
    case 'mustache': {
      const y = a.mouthY;
      g.fillStyle = '#5A4636';
      g.beginPath();
      for (const s of [-1, 1]) {
        g.moveTo(0, y);
        g.bezierCurveTo(s * -r * 0.02, y - r * 0.1, s * r * 0.3, y - r * 0.08, s * r * 0.36, y + r * 0.02);
        g.bezierCurveTo(s * r * 0.3, y - r * 0.01, s * r * 0.12, y + r * 0.1, 0, y + r * 0.04);
      }
      g.fill();
      break;
    }
  }
  g.restore();
}

// ───────── carts ─────────

/** Pattern over the family's own cart color, clipped to the cart. */
export function paintCartPattern(g: G, style: string | null, x: number, y: number, w: number, h: number, radius: number, look: SpeciesLook): void {
  if (!style) return;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.clip();
  const u = Math.min(w, h);
  switch (style) {
    case 'stripes': {
      g.strokeStyle = look.body;
      g.globalAlpha *= 0.5;
      g.lineWidth = u * 0.14;
      const step = u * 0.36;
      g.beginPath();
      for (let k = -h; k < w + h; k += step) {
        g.moveTo(x + k, y + h);
        g.lineTo(x + k + h, y);
      }
      g.stroke();
      break;
    }
    case 'dots': {
      const step = u * 0.34;
      for (let yy = y + step * 0.5, row = 0; yy < y + h; yy += step, row++)
        for (let xx = x + step * (row % 2 ? 0.5 : 0.1); xx < x + w; xx += step) dot(g, xx, yy, u * 0.065, look.body, 0.9);
      break;
    }
    case 'gingham': {
      const step = u * 0.28;
      g.fillStyle = look.body;
      g.globalAlpha *= 0.28;
      for (let xx = x; xx < x + w; xx += step * 2) g.fillRect(xx, y, step, h);
      for (let yy = y; yy < y + h; yy += step * 2) g.fillRect(x, yy, w, step);
      break;
    }
    case 'flowers': {
      const step = u * 0.46;
      for (let yy = y + step * 0.45, row = 0; yy < y + h; yy += step, row++)
        for (let xx = x + step * (row % 2 ? 0.75 : 0.3); xx < x + w; xx += step) flower(g, xx, yy, u * 0.08, look.body, '#FFFFFF');
      break;
    }
    case 'stars': {
      const step = u * 0.42;
      g.fillStyle = look.body;
      g.globalAlpha *= 0.9;
      for (let yy = y + step * 0.45, row = 0; yy < y + h; yy += step, row++)
        for (let xx = x + step * (row % 2 ? 0.7 : 0.25); xx < x + w; xx += step) {
          starPath(g, xx, yy, u * 0.1);
          g.fill();
        }
      break;
    }
    case 'hearts': {
      const step = u * 0.42;
      g.fillStyle = look.accent;
      g.globalAlpha *= 0.8;
      for (let yy = y + step * 0.5, row = 0; yy < y + h; yy += step, row++)
        for (let xx = x + step * (row % 2 ? 0.7 : 0.25); xx < x + w; xx += step) {
          heartPath(g, xx, yy, u * 0.07);
          g.fill();
        }
      break;
    }
    case 'bunting': {
      const cols = ['#D9506E', '#F6CF4E', '#5FA8C9', '#8CC46E', '#A994D8'];
      const fw = u * 0.24;
      g.strokeStyle = INK;
      g.lineWidth = Math.max(0.8, u * 0.025);
      g.beginPath();
      g.moveTo(x, y + u * 0.08);
      g.lineTo(x + w, y + u * 0.08);
      g.stroke();
      for (let i = 0, xx = x + fw * 0.2; xx < x + w - fw * 0.5; xx += fw * 1.15, i++) {
        g.beginPath();
        g.moveTo(xx, y + u * 0.08);
        g.lineTo(xx + fw, y + u * 0.08);
        g.lineTo(xx + fw / 2, y + u * 0.32);
        g.closePath();
        g.fillStyle = cols[i % cols.length];
        g.fill();
      }
      break;
    }
    case 'rainbow': {
      const cols = ['#F3A6BC', '#F6CF4E', '#8CC46E', '#86A9D8', '#A994D8'];
      const band = u * 0.07;
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(x, y + h - band * (cols.length - i), w, band);
      });
      break;
    }
  }
  g.restore();
}

// ───────── name tags ─────────

const TAG_FILL: Record<string, string> = {
  paper: '#FBF8EC',
  heart: '#F6D9DE',
  star: '#FBE7B6',
  flower: '#DCEBC9',
  wood: '#D9A06E',
  gold: '#F3D36B',
};

/** A little tag charm hanging on a cart (no text). (x, y) is where its string hangs from. */
export function paintTagCharm(g: G, style: string, x: number, y: number, s: number): void {
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1, s * 0.12);
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y + s * 0.4);
  g.stroke();
  const cy = y + s * 0.85;
  tagShape(g, style, x, cy, s * 0.5);
  g.restore();
}

/** One tag shape of half-size `s` centered on (x, y). */
function tagShape(g: G, style: string, x: number, y: number, s: number): void {
  const fill = TAG_FILL[style] ?? TAG_FILL.paper;
  switch (style) {
    case 'heart':
      heartPath(g, x, y, s * 0.75);
      break;
    case 'star':
      starPath(g, x, y, s * 1.05);
      break;
    case 'flower':
      g.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        g.moveTo(x + Math.cos(a) * s * 0.5 + s * 0.42, y + Math.sin(a) * s * 0.5);
        g.arc(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5, s * 0.42, 0, Math.PI * 2);
      }
      break;
    default:
      g.beginPath();
      g.roundRect(x - s, y - s * 0.62, s * 2, s * 1.24, s * 0.3);
  }
  g.fillStyle = fill;
  g.fill();
  g.stroke();
  if (style === 'flower') dot(g, x, y, s * 0.3, '#F6CF4E');
  else if (style === 'paper' || style === 'gold' || style === 'wood') dot(g, x - s * 0.55, y, s * 0.16, INK, 0.8);
  if (style === 'gold') dot(g, x + s * 0.35, y - s * 0.2, s * 0.16, '#FFFFFF', 0.9);
}

/**
 * A name label in the tag's style, centered on (cx, cy). `px` is the font size.
 * Returns its width so callers can keep it on screen.
 */
export function paintNameTag(g: G, style: string, cx: number, cy: number, px: number, name: string): number {
  g.save();
  g.font = `800 ${px}px Nunito, sans-serif`;
  const tw = g.measureText(name).width;
  const icon = style !== 'paper' && style !== 'wood';
  const iw = icon ? px * 1.05 : 0;
  const w = tw + px * 1.25 + iw;
  const hgt = px * 1.65;
  const x0 = cx - w / 2;
  g.lineWidth = Math.max(1.2, px * 0.12);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.beginPath();
  g.roundRect(x0, cy - hgt / 2, w, hgt, style === 'wood' ? px * 0.3 : hgt / 2);
  g.fillStyle = TAG_FILL[style] ?? TAG_FILL.paper;
  g.fill();
  g.stroke();
  if (style === 'wood') {
    g.strokeStyle = 'rgba(58,47,42,0.35)';
    g.lineWidth = Math.max(0.8, px * 0.06);
    g.beginPath();
    g.moveTo(x0 + px * 0.4, cy + hgt * 0.22);
    g.lineTo(x0 + w * 0.45, cy + hgt * 0.22);
    g.stroke();
    g.strokeStyle = INK;
  }
  if (icon) {
    const ix = x0 + px * 0.55 + iw * 0.35;
    g.lineWidth = Math.max(0.8, px * 0.07);
    if (style === 'heart') {
      heartPath(g, ix, cy, px * 0.28);
      g.fillStyle = '#E0607F';
      g.fill();
    } else if (style === 'star' || style === 'gold') {
      starPath(g, ix, cy, px * 0.36);
      g.fillStyle = style === 'gold' ? '#FFFFFF' : '#EFB23A';
      g.fill();
    } else if (style === 'flower') flower(g, ix, cy, px * 0.24, '#FFFFFF', '#EFB23A');
  }
  g.fillStyle = style === 'wood' ? '#3A2F2A' : INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, cx + iw / 2, cy + px * 0.06);
  g.restore();
  return w;
}

// ───────── going-home trails ─────────

/** One trail particle of size `s` at (x, y). */
export function paintTrailBit(g: G, trail: string, x: number, y: number, s: number, rot = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  switch (trail) {
    case 'hearts':
      heartPath(g, 0, 0, s);
      g.fillStyle = '#E96E87';
      g.fill();
      break;
    case 'sparkles':
      starPath(g, 0, 0, s * 1.4, s * 0.38, 4, 0);
      g.fillStyle = '#F6CF4E';
      g.fill();
      break;
    case 'petals':
      g.beginPath();
      g.ellipse(0, 0, s * 1.1, s * 0.55, 0, 0, Math.PI * 2);
      g.fillStyle = '#F3A6BC';
      g.fill();
      break;
    case 'bubbles':
      g.beginPath();
      g.arc(0, 0, s, 0, Math.PI * 2);
      g.strokeStyle = '#7FB8D6';
      g.lineWidth = Math.max(1, s * 0.25);
      g.stroke();
      dot(g, -s * 0.35, -s * 0.35, s * 0.22, '#FFFFFF', 0.9);
      break;
    case 'leaves':
      g.beginPath();
      g.moveTo(-s * 1.1, 0);
      g.quadraticCurveTo(0, -s * 0.9, s * 1.1, 0);
      g.quadraticCurveTo(0, s * 0.9, -s * 1.1, 0);
      g.fillStyle = '#7FB65E';
      g.fill();
      break;
    case 'notes':
      g.fillStyle = '#8F7BC8';
      g.beginPath();
      g.ellipse(-s * 0.3, s * 0.5, s * 0.5, s * 0.38, -0.4, 0, Math.PI * 2);
      g.fill();
      g.fillRect(s * 0.1, -s * 1.1, s * 0.22, s * 1.6);
      g.beginPath();
      g.moveTo(s * 0.32, -s * 1.1);
      g.quadraticCurveTo(s * 1.0, -s * 0.8, s * 0.8, -s * 0.2);
      g.lineWidth = s * 0.22;
      g.strokeStyle = '#8F7BC8';
      g.stroke();
      break;
    case 'stars':
      starPath(g, 0, 0, s * 1.2);
      g.fillStyle = '#F6CF4E';
      g.fill();
      g.lineWidth = Math.max(0.8, s * 0.14);
      g.strokeStyle = INK;
      g.stroke();
      break;
  }
  g.restore();
}
