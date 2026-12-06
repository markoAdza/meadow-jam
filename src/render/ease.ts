export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function easeOutBack(t: number, overshoot = 1.5): number {
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
}

/** Evaluates a CSS cubic-bezier(x1, y1, x2, y2) so canvas and CSS share the same curves. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sx(t) - x;
      const d = dx(t);
      if (Math.abs(err) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sy(clamp01(t));
  };
}

/** Strong UI ease-out — matches --ease-out in CSS. */
export const easeOut = cubicBezier(0.23, 1, 0.32, 1);
/** iOS-sheet-like curve — matches --ease-drawer in CSS. */
export const easeDrawer = cubicBezier(0.32, 0.72, 0, 1);

/** Place pop: 0.86 → 1.06 → 1. */
export function popScale(t: number): number {
  if (t < 0.45) return lerp(0.86, 1.06, easeOutCubic(t / 0.45));
  return lerp(1.06, 1, easeInOutCubic((t - 0.45) / 0.55));
}
