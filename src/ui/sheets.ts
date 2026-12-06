import { h } from './dom';

interface Open {
  wrap: HTMLElement;
  panel: HTMLElement;
  content: HTMLElement;
  dismissible: boolean;
  onClose?: () => void;
  key?: string;
}

export interface SheetOptions {
  /** 'sheet' slides up from the bottom; 'dialog' is a centered card. */
  kind?: 'sheet' | 'dialog';
  /** Tap outside / Escape closes it. */
  dismissible?: boolean;
  onClose?: () => void;
  label?: string;
  /** Names the sheet, so `show` can re-render it in place instead of opening it again. */
  key?: string;
}

/** Bottom sheets and dialogs. One at a time; opening a new one replaces the old. */
export class Sheets {
  private current: Open | null = null;

  constructor(private root: HTMLElement) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.current?.dismissible) void this.close();
    });
  }

  get isOpen(): boolean {
    return this.current !== null;
  }

  open(content: HTMLElement, opts: SheetOptions = {}): void {
    if (this.current) this.removeNow(this.current);
    const kind = opts.kind ?? 'sheet';
    const backdrop = h('div', { class: 'backdrop' });
    const panel = h('div', {
      class: `panel panel-${kind}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': opts.label ?? '',
    });
    if (kind === 'sheet') panel.append(h('div', { class: 'grabber', 'aria-hidden': 'true' }));
    panel.append(content);
    const wrap = h('div', { class: `layer layer-${kind}` }, backdrop, panel);
    const open: Open = { wrap, panel, content, dismissible: opts.dismissible ?? true, onClose: opts.onClose, key: opts.key };
    backdrop.addEventListener('click', () => {
      if (open.dismissible) void this.close();
    });
    this.root.append(wrap);
    this.current = open;
    // Next frame so the entering transition runs.
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('is-open')));
    const first = panel.querySelector<HTMLElement>('[data-autofocus], button');
    first?.focus({ preventScroll: true });
  }

  /**
   * Swaps the open sheet's content without closing it. Keeps the scroll position unless `top`,
   * so buying something doesn't jump back to the top of a long list.
   */
  update(content: HTMLElement, top = false): void {
    const cur = this.current;
    if (!cur) return;
    const scroll = cur.panel.scrollTop;
    cur.content.replaceWith(content);
    cur.content = content;
    cur.panel.scrollTop = top ? 0 : scroll;
  }

  /** Re-renders the sheet named `opts.key` in place when it's open, else opens it. */
  show(content: HTMLElement, opts: SheetOptions & { key: string }, top = false): void {
    if (this.current && this.current.key === opts.key && !this.current.wrap.classList.contains('is-closing')) this.update(content, top);
    else this.open(content, opts);
  }

  close(): Promise<void> {
    const cur = this.current;
    if (!cur) return Promise.resolve();
    this.current = null;
    cur.wrap.classList.remove('is-open');
    cur.wrap.classList.add('is-closing');
    return new Promise((resolve) => {
      window.setTimeout(() => {
        cur.wrap.remove();
        cur.onClose?.();
        resolve();
      }, 260);
    });
  }

  private removeNow(o: Open): void {
    o.wrap.remove();
    this.current = null;
  }
}

/** Queued toasts at the top of the screen so they never overlap. */
export class Toasts {
  private queue: { html: string }[] = [];
  private busy = false;

  constructor(private el: HTMLElement) {}

  show(html: string): void {
    this.queue.push({ html });
    if (!this.busy) this.next();
  }

  private next(): void {
    const item = this.queue.shift();
    if (!item) {
      this.busy = false;
      return;
    }
    this.busy = true;
    this.el.innerHTML = item.html;
    this.el.classList.add('is-visible');
    window.setTimeout(() => {
      this.el.classList.remove('is-visible');
      window.setTimeout(() => this.next(), 280);
    }, 1900);
  }
}
