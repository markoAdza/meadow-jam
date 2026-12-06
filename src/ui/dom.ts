import gearIcon from '@phosphor-icons/core/fill/gear-six-fill.svg?raw';
import pauseIcon from '@phosphor-icons/core/fill/pause-fill.svg?raw';
import playIcon from '@phosphor-icons/core/fill/play-fill.svg?raw';
import houseIcon from '@phosphor-icons/core/fill/house-fill.svg?raw';
import xIcon from '@phosphor-icons/core/fill/x-fill.svg?raw';
import speakerIcon from '@phosphor-icons/core/fill/speaker-high-fill.svg?raw';
import musicIcon from '@phosphor-icons/core/fill/music-notes-fill.svg?raw';
import vibrateIcon from '@phosphor-icons/core/fill/vibrate-fill.svg?raw';
import restartIcon from '@phosphor-icons/core/fill/arrow-counter-clockwise-fill.svg?raw';
import undoIcon from '@phosphor-icons/core/fill/arrow-u-up-left-fill.svg?raw';
import spotIcon from '@phosphor-icons/core/fill/plus-circle-fill.svg?raw';
import shuffleIcon from '@phosphor-icons/core/fill/shuffle-fill.svg?raw';
import liftIcon from '@phosphor-icons/core/fill/hand-grabbing-fill.svg?raw';
import trophyIcon from '@phosphor-icons/core/fill/trophy-fill.svg?raw';
import shopIcon from '@phosphor-icons/core/fill/storefront-fill.svg?raw';
import albumIcon from '@phosphor-icons/core/fill/book-open-text-fill.svg?raw';
import envelopeIcon from '@phosphor-icons/core/fill/envelope-simple-fill.svg?raw';
import envelopeOpenIcon from '@phosphor-icons/core/fill/envelope-open-fill.svg?raw';
import lockIcon from '@phosphor-icons/core/fill/lock-simple-fill.svg?raw';
import checkIcon from '@phosphor-icons/core/fill/check-fat-fill.svg?raw';
import sparkleIcon from '@phosphor-icons/core/fill/sparkle-fill.svg?raw';
import handIcon from '@phosphor-icons/core/fill/hand-pointing-fill.svg?raw';
import acornIcon from '@phosphor-icons/core/fill/acorn-fill.svg?raw';
import pawIcon from '@phosphor-icons/core/fill/paw-print-fill.svg?raw';
import heartIcon from '@phosphor-icons/core/fill/heart-fill.svg?raw';
import questionIcon from '@phosphor-icons/core/fill/question-fill.svg?raw';
import crownIcon from '@phosphor-icons/core/fill/crown-simple-fill.svg?raw';
import shirtIcon from '@phosphor-icons/core/fill/t-shirt-fill.svg?raw';
import homeIcon from '@phosphor-icons/core/fill/house-line-fill.svg?raw';
import flowerIcon from '@phosphor-icons/core/fill/flower-tulip-fill.svg?raw';
import paletteIcon from '@phosphor-icons/core/fill/palette-fill.svg?raw';
import tapIcon from '@phosphor-icons/core/fill/hand-tap-fill.svg?raw';
import type { HelperKind } from '../game/economy';

const ICONS = {
  gear: gearIcon,
  pause: pauseIcon,
  play: playIcon,
  house: houseIcon,
  x: xIcon,
  speaker: speakerIcon,
  music: musicIcon,
  vibrate: vibrateIcon,
  restart: restartIcon,
  undo: undoIcon,
  spot: spotIcon,
  shuffle: shuffleIcon,
  lift: liftIcon,
  trophy: trophyIcon,
  shop: shopIcon,
  album: albumIcon,
  envelope: envelopeIcon,
  envelopeOpen: envelopeOpenIcon,
  lock: lockIcon,
  check: checkIcon,
  sparkle: sparkleIcon,
  hand: handIcon,
  acorn: acornIcon,
  paw: pawIcon,
  heart: heartIcon,
  question: questionIcon,
  crown: crownIcon,
  shirt: shirtIcon,
  home: homeIcon,
  flower: flowerIcon,
  palette: paletteIcon,
  tap: tapIcon,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = 'icon'): string {
  return ICONS[name].replace('<svg ', `<svg class="${cls}" aria-hidden="true" focusable="false" `);
}

export const HELPER_ICON: Record<HelperKind, IconName> = { undo: 'undo', spot: 'spot', shuffle: 'shuffle', lift: 'lift' };

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & { class?: string; text?: string; html?: string };

/** Tiny element builder: h('button', { class: 'btn', onclick: fn }, 'Play'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function $<T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Missing element: ${sel}`);
  return el;
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Rolls a number up from its current value. */
export function rollNumber(el: HTMLElement, to: number, ms = 420): void {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = String(to);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (from === to || reduced) {
    el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const token = String(t0);
  el.dataset.roll = token;
  const tick = (now: number) => {
    if (el.dataset.roll !== token) return;
    const t = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function bump(el: HTMLElement, scale = 1.08): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration: 240, easing: EASE_OUT });
}

export function shake(el: HTMLElement): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(-2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 260, easing: 'ease-out' },
  );
}
