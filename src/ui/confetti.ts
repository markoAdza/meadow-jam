import { SPECIES_LOOK } from '../config/theme';

/** A short, soft confetti burst for big moments. About one second, then it cleans up. */
export function confetti(): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  document.body.append(canvas);
  const w = window.innerWidth;
  const hgt = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = hgt * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const colors = SPECIES_LOOK.map((s) => s.body);
  const bits = Array.from({ length: 70 }, () => ({
    x: w * (0.15 + Math.random() * 0.7),
    y: hgt * 0.28 + (Math.random() - 0.5) * 40,
    vx: (Math.random() - 0.5) * 520,
    vy: -260 - Math.random() * 420,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 12,
    s: 5 + Math.random() * 5,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now();
  let last = t0;
  const life = 1500;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - t0) / life;
    ctx.clearRect(0, 0, w, hgt);
    for (const b of bits) {
      b.vy += 900 * dt;
      b.vx *= 1 - 1.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 0.6) / 0.4);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.roundRect(-b.s / 2, -b.s * 0.35, b.s, b.s * 0.7, 2);
      ctx.fill();
      ctx.restore();
    }
    if (t < 1) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
