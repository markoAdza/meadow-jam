/**
 * The controller: home screen, level flow, helpers, rewards and all the sheets.
 * Rules live in game/, drawing in render/; this file wires them together and saves after every move.
 */
import { music } from './audio/music';
import { sfx } from './audio/sfx';
import { GREETINGS, HER_NAME, NOTES } from './config/personal';
import { INK, SPECIES_LOOK, themeLook } from './config/theme';
import { ACHIEVEMENTS, CATEGORY_LABEL, collect, isComplete, metricValue, ready, rewardText, type Category } from './game/achievements';
import { DECOR, NAME_IDEAS, SHELVES, SLOTS, THEMES, type Item, type Slot } from './game/cosmetics';
import { dateKey, goalText, visibleDayStreak, type DailyGoal } from './game/daily';
import { HELPER_INFO, HELPER_KINDS, HELPER_PRICE, type HelperKind } from './game/economy';
import { Game, type ActionResult } from './game/game';
import { generateLevel, nextPlanMove } from './game/generator';
import { isHardLevel, type Mechanic } from './game/level';
import { NAME_MAX, applyWin, buyHelper, buyItem, ensureDaily, equip, equipAll, owns, setFamilyName, type WinReport } from './game/meta';
import type { FamilyLook, Profile } from './game/profile';
import { SPECIES } from './game/species';
import { hapticTap, setHaptics } from './haptics';
import { HomeView, paintDecor } from './render/home';
import { paintCartPattern, paintNameTag, paintTagCharm, paintTrailBit } from './render/outfits';
import { drawCritter, paintHead } from './render/sprites';
import { BoardView } from './render/view';
import { loadProfile, requestPersistence, saveProfile } from './storage';
import { confetti } from './ui/confetti';
import { $, HELPER_ICON, bump, fmt, h, icon } from './ui/dom';
import { Sheets, Toasts } from './ui/sheets';

const INTRO: Record<Mechanic, { title: string; text: string } | null> = {
  tap: null,
  blocked: null,
  match: null,
  facing: null,
  rocks: { title: 'Rocks', text: 'Rocks never move. Find a way around them.' },
  hard: {
    title: 'Hard level',
    text: 'You only have so many taps. Bumping into someone uses one too, so look before you tap. Hard levels pay double acorns.',
  },
  hidden: { title: 'Shy parents', text: 'Some parents hide who they are. They show their family once their way out is clear.' },
  sleepy: { title: 'Sleepy parents', text: "A sleepy parent won't budge until enough families have gone home. The bubble shows how many." },
  bushes: { title: 'Babies in the bushes', text: "Some babies hide in bushes until they're close to the front of the line." },
  ice: { title: 'Frozen parents', text: 'Tap once to crack the ice, then tap again to set off. Both taps count.' },
};

const COACH: Record<number, string> = {
  1: 'Tap a parent to send it out. Its babies hop into the cart.',
  2: "Blocked parents can't get out. Free their way first.",
  3: "Babies only ride with their own family. Check who's at the front of the line.",
  4: 'Parents only walk the way they face. A blocked one just bumps.',
};

type ShopTab = 'helpers' | 'dress' | 'themes' | 'decor';

const SLOT_LABEL: Record<Slot, string> = { hat: 'Hats', neck: 'Neckwear', face: 'Faces', cart: 'Carts', tag: 'Name tag', trail: 'Trails' };
const NONE_LABEL: Record<Slot, string> = { hat: 'No hat', neck: 'Nothing', face: 'Nothing', cart: 'Plain', tag: 'No tag', trail: 'No trail' };

const PRAISE = ['Everyone is home!', 'Lovely!', 'All tucked in!', 'Happy families!', 'Well herded!', 'Cozy and home!'];

export class App {
  private p: Profile = loadProfile();
  private game: Game | null = null;
  private view: BoardView;
  private home: HomeView;
  private sheets = new Sheets($('#sheets'));
  private toasts = new Toasts($('#toast'));
  private liftArmed = false;
  private ending = false;
  private coachTaps = 0;
  private screen: 'home' | 'play' = 'home';
  /** Which family and slot the dress-up tab shows. */
  private dressSp = 0;
  private dressSlot: Slot = 'hat';

  constructor() {
    this.view = new BoardView($<HTMLCanvasElement>('#board'), {
      onTapParent: (pid) => this.onTapParent(pid),
      onTapEmpty: () => {
        if (this.liftArmed) this.armLift(false);
      },
      onLand: (seat) => sfx.hop(seat),
      onHome: (combo) => sfx.home(combo),
    });
    this.home = new HomeView($<HTMLCanvasElement>('#meadow'), {
      onTapDecor: (id, owned) => {
        if (!owned) this.openShop('decor', id);
      },
      onTapFamily: (sp) => sfx.chirp(sp),
    });
  }

  start(): void {
    const today = dateKey();
    ensureDaily(this.p, today);
    sfx.enabled = this.p.settings.sound;
    setHaptics(this.p.settings.haptics);
    requestPersistence();
    void music.init(`${import.meta.env.BASE_URL}audio/music.mp3`);

    const unlock = () => {
      sfx.unlock();
      if (this.p.settings.music) music.play();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.save();
        sfx.suspend();
        music.pauseForHidden();
      } else {
        sfx.resume();
        music.resumeIfWanted();
        ensureDaily(this.p, dateKey());
        if (this.screen === 'home') this.renderHome();
      }
    });

    $('#btn-play').addEventListener('click', () => this.play());
    $('#btn-settings').innerHTML = icon('gear');
    $('#btn-settings').addEventListener('click', () => this.openSettings());
    $('#home-acorns').addEventListener('click', () => this.openShop('helpers'));
    $('#btn-pause').innerHTML = icon('pause');
    $('#btn-pause').addEventListener('click', () => this.openPause());
    $('#nav-achievements').addEventListener('click', () => this.openAchievements());
    $('#nav-shop').addEventListener('click', () => this.openShop('helpers'));
    $('#nav-album').addEventListener('click', () => this.openAlbum());
    $('#nav-notes').addEventListener('click', () => this.openNotes());
    this.buildHelpers();

    if (import.meta.env.DEV || new URLSearchParams(location.search).has('e2e')) {
      (window as unknown as { __meadow: App }).__meadow = this;
    }

    this.show('home');
  }

  // ───────── screens ─────────

  private show(which: 'home' | 'play'): void {
    this.screen = which;
    $('#home').classList.toggle('is-active', which === 'home');
    $('#play').classList.toggle('is-active', which === 'play');
    this.home.show(which === 'home');
    this.view.setActive(which === 'play');
    if (which === 'home') this.renderHome();
  }

  private renderHome(): void {
    const p = this.p;
    ensureDaily(p, dateKey());
    $('#home-acorns').innerHTML = `${icon('acorn')}<span class="num">${fmt(p.acorns)}</span>`;
    const greet = GREETINGS[(p.stats.levelsWon + new Date().getDate()) % GREETINGS.length].replace('{name}', HER_NAME);
    $('#greeting').textContent = p.stats.levelsWon === 0 ? `Hi ${HER_NAME}! The families need a hand.` : greet;

    const hard = isHardLevel(p.level);
    const resume = p.game && p.game.level === p.level;
    $('#btn-play').innerHTML = `<span>${resume ? 'Continue' : 'Play'} level ${fmt(p.level)}</span>${
      hard ? `<span class="paw">${icon('paw')}Hard</span>` : ''
    }`;

    // Daily goals.
    const daily = p.daily!;
    const goals = $('#goals');
    goals.replaceChildren(...daily.goals.map((g) => this.goalItem(g)));
    const streak = visibleDayStreak(p.days, dateKey());
    const left = daily.goals.filter((g) => !g.done).length;
    $('#daily-meta').textContent =
      left === 0 ? (streak > 1 ? `Day streak ${streak}` : 'All done today') : streak > 0 ? `Day streak ${streak}` : `${left} to go`;

    const readyN = ready(p).length;
    const unseen = p.notes.unlocked.filter((id) => !p.notes.seen.includes(id)).length;
    $('#nav-achievements').innerHTML = `${icon('trophy')}<span>Goals</span>${readyN ? `<span class="badge">${readyN}</span>` : ''}`;
    $('#nav-achievements').setAttribute('aria-label', readyN ? `Achievements, ${readyN} ready to collect` : 'Achievements');
    $('#nav-shop').innerHTML = `${icon('shop')}<span>Shop</span>`;
    $('#nav-album').innerHTML = `${icon('album')}<span>Families</span>`;
    $('#nav-notes').innerHTML = `${icon('envelope')}<span>Notes</span>${unseen ? `<span class="badge">${unseen}</span>` : ''}`;

    this.home.set(p.theme, p.owned.decor, p.looks, p.stats.rescued);
    document.body.style.background = themeLook(p.theme).dark ? '#1E2A3E' : '';
  }

  private goalItem(g: DailyGoal): HTMLElement {
    const reward = 'helper' in g.reward ? `${icon(HELPER_ICON[g.reward.helper])}${HELPER_INFO[g.reward.helper].name}` : `${icon('acorn')}${g.reward.acorns}`;
    const pct = Math.round((g.progress / g.target) * 100);
    return h(
      'li',
      { class: `goal${g.done ? ' is-done' : ''}` },
      h('span', { class: 'goal-check', html: g.done ? icon('check') : '' }),
      h(
        'span',
        { class: 'goal-text' },
        goalText(g),
        g.done || g.target === 1 ? null : h('span', { class: 'bar', html: `<span style="width:${pct}%"></span>` }),
      ),
      h('span', { class: 'goal-reward', html: reward }),
    );
  }

  // ───────── level flow ─────────

  play(): void {
    const p = this.p;
    const resume = p.game && p.game.level === p.level ? p.game : null;
    this.startLevel(p.level, resume);
  }

  startLevel(level: number, resume: Profile['game'] = null): void {
    const def = generateLevel(level);
    this.game = new Game(def, resume);
    this.ending = false;
    this.coachTaps = 0;
    this.armLift(false);
    this.p.game = this.game.toData();
    this.save();
    this.show('play');
    this.view.setGame(this.game, this.p.theme, this.p.looks, this.p.owned.decor);
    // Tutorial levels keep room under the meadow for the coach's tip.
    this.view.setBottomInset(COACH[level] ? 78 : 0);
    $('#play').style.background = themeLook(this.p.theme).bgTop;
    $('#play').classList.toggle('is-dark', themeLook(this.p.theme).dark);
    this.renderHud();
    this.renderHelpers();
    this.updateCoach();
    if (!resume) this.showIntros(def.intro, def.newSpecies);
    else if (this.game.s.status !== 'play') this.afterAction();
  }

  private showIntros(mechs: Mechanic[], species: number[]): void {
    const cards: (() => HTMLElement)[] = [];
    for (const m of mechs) {
      const info = INTRO[m];
      if (!info || this.p.seen.includes(m)) continue;
      this.p.seen.push(m);
      cards.push(() =>
        h('div', { class: 'sheet-body' }, h('h2', { class: 'sheet-title', text: info.title }), h('p', { class: 'sheet-text', text: info.text })),
      );
    }
    for (const sp of species) {
      const key = `sp:${sp}`;
      if (this.p.seen.includes(key)) continue;
      this.p.seen.push(key);
      const s = SPECIES[sp];
      cards.push(() =>
        h(
          'div',
          { class: 'sheet-body' },
          this.familyArt(sp, 150, 96),
          h('h2', { class: 'sheet-title', text: `New family: ${s.plural.toLowerCase()}` }),
          h('p', { class: 'sheet-text', text: `Say hello to the ${s.babies}! They ride with their own family, like everyone else.` }),
        ),
      );
    }
    this.save();
    const next = () => {
      const card = cards.shift();
      if (!card) return;
      const body = card();
      body.append(h('div', { class: 'sheet-actions' }, h('button', { class: 'btn btn-primary btn-block', text: 'Got it', onclick: () => void this.sheets.close() })));
      this.sheets.open(body, { kind: 'dialog', onClose: next, label: 'New in this level' });
    };
    next();
  }

  private onTapParent(pid: number): void {
    const g = this.game;
    if (!g || this.sheets.isOpen || this.ending) return;
    if (this.liftArmed) {
      if (!g.canLift()) return;
      this.useHelper('lift', pid);
      return;
    }
    const r = g.tap(pid);
    if (r.events.length === 0) return;
    const first = r.events[0];
    if (first.kind === 'exit') {
      sfx.exit();
      hapticTap();
    } else if (first.kind === 'bump') sfx.bump();
    else if (first.kind === 'crack') sfx.crack();
    else if (first.kind === 'sleepy') sfx.sleepy();
    this.view.play(r);
    if (first.kind !== 'sleepy') this.coachTaps++;
    this.afterMove(r);
  }

  private afterMove(r: ActionResult): void {
    this.p.game = this.game!.toData();
    this.save();
    this.renderHud();
    this.renderHelpers();
    this.updateCoach();
    if (r.status !== 'play') this.afterAction();
  }

  /** Wait for the animations, then react to a win, a stuck row of spots or running out of taps. */
  private afterAction(): void {
    const g = this.game!;
    const status = g.s.status;
    if (status === 'play') return;
    this.ending = status === 'won';
    const wait = () => {
      if (this.game !== g || g.s.status !== status) return;
      if (this.view.busy) {
        window.setTimeout(wait, 120);
        return;
      }
      if (status === 'won') this.onWin();
      else if (status === 'stuck') this.openStuck();
      else if (status === 'outOfTaps') this.openOutOfTaps();
    };
    window.setTimeout(wait, status === 'won' ? 250 : 450);
  }

  private onWin(): void {
    const g = this.game!;
    const report = applyWin(this.p, g, dateKey());
    this.save();
    sfx.win();
    this.view.celebrate();
    if (report.level % 10 === 0 || report.notes.length) confetti();
    window.setTimeout(() => this.openWin(report), 650);
  }

  private retry(): void {
    void this.sheets.close();
    if (!this.game) return;
    this.p.game = null;
    this.startLevel(this.game.def.level, null);
  }

  private goHome(): void {
    void this.sheets.close();
    this.armLift(false);
    this.view.setHint(null);
    this.show('home');
  }

  // ───────── HUD & helpers ─────────

  private renderHud(): void {
    const g = this.game!;
    $('#hud-level').textContent = `Level ${fmt(g.def.level)}`;
    const tag = $('#hud-tag');
    tag.hidden = !g.def.hard;
    tag.innerHTML = `${icon('paw')}Hard`;
    const right = $('#hud-right');
    if (g.def.tapLimit !== null) {
      const left = g.tapsLeft ?? 0;
      const el = right.querySelector<HTMLElement>('.taps') ?? h('div', { class: 'taps', 'aria-live': 'polite' });
      el.innerHTML = `<span class="num">${left}</span><small>taps</small>`;
      el.classList.toggle('is-low', left <= 3);
      el.setAttribute('aria-label', `${left} taps left`);
      if (!el.isConnected) right.replaceChildren(el);
    } else {
      right.innerHTML = `<div class="taps" aria-label="Acorns">${icon('acorn')}<span class="num">${fmt(this.p.acorns)}</span></div>`;
    }
  }

  private buildHelpers(): void {
    const bar = $('#helpers');
    for (const k of HELPER_KINDS) {
      const b = h('button', { class: 'helper', 'data-helper': k, onclick: () => this.onHelper(k) });
      bar.append(b);
    }
  }

  private renderHelpers(): void {
    const g = this.game;
    for (const k of HELPER_KINDS) {
      const b = document.querySelector<HTMLButtonElement>(`[data-helper="${k}"]`)!;
      const n = this.p.helpers[k];
      const can = !!g && this.helperUsable(k);
      b.disabled = !can;
      b.classList.toggle('is-armed', k === 'lift' && this.liftArmed);
      const count = n > 0 ? `<span class="count">${n}</span>` : `<span class="count is-buy">${icon('acorn')}${HELPER_PRICE[k]}</span>`;
      b.innerHTML = `<span class="helper-disc">${icon(HELPER_ICON[k])}</span><span class="helper-label">${HELPER_INFO[k].name}</span>${count}`;
      b.setAttribute('aria-label', `${HELPER_INFO[k].name}, ${n > 0 ? `${n} left` : `${HELPER_PRICE[k]} acorns`}`);
    }
  }

  private helperUsable(k: HelperKind): boolean {
    const g = this.game;
    if (!g || g.s.status === 'won') return false;
    switch (k) {
      case 'undo':
        return g.history.length > 0;
      case 'spot':
        return g.canAddSpot();
      case 'shuffle':
        return g.canShuffle();
      case 'lift':
        return g.canLift() || this.liftArmed;
    }
  }

  private onHelper(k: HelperKind): void {
    if (!this.game || this.ending) return;
    if (k === 'lift') {
      this.armLift(!this.liftArmed);
      return;
    }
    this.useHelper(k);
  }

  /** Pays for a helper with a charge, or with acorns when out of charges. */
  private payHelper(k: HelperKind): boolean {
    if (this.p.helpers[k] > 0) {
      this.p.helpers[k]--;
      return true;
    }
    if (this.p.acorns >= HELPER_PRICE[k]) {
      this.p.acorns -= HELPER_PRICE[k];
      sfx.coins(2);
      return true;
    }
    this.toasts.show(`${icon('acorn')} Not enough acorns for ${HELPER_INFO[k].name}`);
    return false;
  }

  private useHelper(k: HelperKind, pid?: number): void {
    const g = this.game!;
    if (!this.helperUsable(k)) return;
    if (!this.payHelper(k)) return;
    switch (k) {
      case 'undo':
        g.undo();
        sfx.undo();
        this.view.sync();
        this.ending = false;
        break;
      case 'spot':
        g.addSpot();
        sfx.whoosh();
        this.view.refresh();
        break;
      case 'shuffle': {
        const r = g.shuffle();
        sfx.whoosh();
        this.view.sync();
        this.view.play({ ...r, events: r.events.filter((e) => e.kind !== 'board' && e.kind !== 'depart') });
        this.view.sync();
        break;
      }
      case 'lift': {
        if (pid === undefined) return;
        const r = g.lift(pid);
        sfx.lift();
        this.armLift(false);
        this.view.play(r);
        this.afterMove(r);
        this.popHelper(k);
        return;
      }
    }
    this.p.game = g.toData();
    this.save();
    this.renderHud();
    this.renderHelpers();
    this.popHelper(k);
    this.updateCoach();
    if (g.s.status !== 'play') this.afterAction();
  }

  /** The helper's icon gives a little pop when used. */
  private popHelper(k: HelperKind): void {
    const disc = document.querySelector<HTMLElement>(`[data-helper="${k}"] .helper-disc`);
    if (disc) bump(disc, 1.16);
  }

  private armLift(on: boolean): void {
    this.liftArmed = on;
    this.view.setLiftMode(on);
    this.view.kick();
    this.renderHelpers();
    this.updateCoach();
  }

  private updateCoach(): void {
    const coach = $('#coach');
    const pointer = $('#pointer');
    const g = this.game;
    let text: string | null = null;
    pointer.hidden = true;
    this.view.setHint(null);
    if (this.liftArmed) text = 'Tap any parent to lift it out.';
    else if (g && g.s.status === 'play' && COACH[g.def.level] && this.coachTaps < 3) {
      text = COACH[g.def.level];
      const pid = this.suggestion();
      if (pid !== null && g.def.level <= 2 && this.coachTaps < 2) {
        this.view.setHint(pid);
        this.view.kick();
        requestAnimationFrame(() => {
          const c = this.view.parentCenter(pid);
          pointer.innerHTML = icon('hand');
          pointer.style.left = `${c.x}px`;
          pointer.style.top = `${c.y}px`;
          pointer.hidden = false;
        });
      }
    }
    coach.hidden = !text;
    if (text) coach.textContent = text;
  }

  /** A sensible next parent for the tutorial pointer: one that can leave now. */
  private suggestion(): number | null {
    const g = this.game!;
    const occ = g.occupancy();
    const front = g.s.queue[g.s.qi];
    const free = g.def.parents.filter((p) => g.s.inJam[p.id] && !g.asleep(p.id) && occ.pathClear(p, p.dir));
    const match = free.find((p) => p.species === front);
    if (match) return match.id;
    return free.length ? free[0].id : null;
  }

  // ───────── sheets ─────────

  private openPause(): void {
    if (!this.game) return;
    this.armLift(false);
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Paused' }),
      h(
        'div',
        { class: 'sheet-actions' },
        h('button', { class: 'btn btn-primary btn-block', text: 'Keep playing', onclick: () => void this.sheets.close() }),
        h('button', { class: 'btn btn-block', html: `${icon('restart')}Start the level over`, onclick: () => this.retry() }),
        h('button', { class: 'btn btn-block', html: `${icon('home')}Home`, onclick: () => this.goHome() }),
        h('button', { class: 'btn btn-quiet', text: 'Settings', onclick: () => this.openSettings() }),
      ),
    );
    this.sheets.open(body, { label: 'Paused' });
  }

  private openStuck(): void {
    sfx.stuck();
    const g = this.game!;
    const actions: HTMLElement[] = [];
    for (const k of ['undo', 'spot', 'shuffle'] as HelperKind[]) {
      if (!this.helperUsable(k)) continue;
      const n = this.p.helpers[k];
      const label = n > 0 ? `${HELPER_INFO[k].name} (${n} left)` : `${HELPER_INFO[k].name} for ${HELPER_PRICE[k]} acorns`;
      actions.push(
        h('button', {
          class: `btn btn-block ${actions.length === 0 ? 'btn-primary' : ''}`,
          html: `${icon(HELPER_ICON[k])}${label}`,
          disabled: n === 0 && this.p.acorns < HELPER_PRICE[k],
          onclick: () => {
            void this.sheets.close();
            this.useHelper(k);
          },
        }),
      );
    }
    const front = g.s.queue[g.s.qi];
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'No room left' }),
      h('p', {
        class: 'sheet-text',
        text: `Every spot is taken, and the ${g.babyVisible(g.s.qi) ? SPECIES[front].baby : 'baby'} at the front has no parent waiting. Use a helper or start over.`,
      }),
      h(
        'div',
        { class: 'sheet-actions' },
        ...actions,
        h('button', { class: `btn btn-block ${actions.length === 0 ? 'btn-primary' : ''}`, html: `${icon('restart')}Start the level over`, onclick: () => this.retry() }),
        h('button', { class: 'btn btn-quiet', text: 'Home', onclick: () => this.goHome() }),
      ),
    );
    this.sheets.open(body, { kind: 'dialog', dismissible: false, label: 'No room left' });
  }

  private openOutOfTaps(): void {
    sfx.stuck();
    const n = this.p.helpers.undo;
    const canUndo = this.game!.history.length > 0 && (n > 0 || this.p.acorns >= HELPER_PRICE.undo);
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Out of taps' }),
      h('p', { class: 'sheet-text', text: 'Undo gives a tap back. Or start over with a fresh plan.' }),
      h(
        'div',
        { class: 'sheet-actions' },
        canUndo
          ? h('button', {
              class: 'btn btn-primary btn-block',
              html: `${icon('undo')}${n > 0 ? `Undo (${n} left)` : `Undo for ${HELPER_PRICE.undo} acorns`}`,
              onclick: () => {
                void this.sheets.close();
                this.useHelper('undo');
              },
            })
          : null,
        h('button', { class: `btn btn-block ${canUndo ? '' : 'btn-primary'}`, html: `${icon('restart')}Start the level over`, onclick: () => this.retry() }),
        h('button', { class: 'btn btn-quiet', text: 'Home', onclick: () => this.goHome() }),
      ),
    );
    this.sheets.open(body, { kind: 'dialog', dismissible: false, label: 'Out of taps' });
  }

  private openWin(r: WinReport): void {
    const rows: HTMLElement[] = [h('div', { class: 'tally-row' }, h('span', { text: 'Level reward' }), h('span', { text: `+${r.reward.base}` }))];
    if (r.reward.combo) rows.push(h('div', { class: 'tally-row' }, h('span', { text: 'Family chains' }), h('span', { text: `+${r.reward.combo}` })));
    if (r.reward.hard) rows.push(h('div', { class: 'tally-row' }, h('span', { text: 'Hard level bonus' }), h('span', { text: `+${r.reward.hard}` })));
    if (r.reward.spare) rows.push(h('div', { class: 'tally-row' }, h('span', { text: 'Taps to spare' }), h('span', { text: `+${r.reward.spare}` })));
    rows.push(h('div', { class: 'tally-row total' }, h('span', { text: 'Acorns' }), h('span', { html: `${icon('acorn')} +${r.reward.total}` })));

    const unlocks: HTMLElement[] = [];
    if (r.notes.length)
      unlocks.push(h('div', { class: 'unlock' }, h('span', { html: icon('envelope') }), h('span', {}, 'A note for you', h('small', { text: 'You can read it again under Notes' }))));
    for (const a of r.achievements)
      unlocks.push(h('div', { class: 'unlock' }, h('span', { html: icon('trophy') }), h('span', {}, a.title, h('small', { text: `Ready to collect: ${rewardText(a.reward)}` }))));
    for (const d of r.dailyDone)
      unlocks.push(h('div', { class: 'unlock' }, h('span', { html: icon('check') }), h('span', {}, 'Daily goal done', h('small', { text: goalText(d) }))));
    if (r.dailyBonus)
      unlocks.push(h('div', { class: 'unlock' }, h('span', { html: icon('sparkle') }), h('span', {}, 'All of today’s goals', h('small', { text: `Bonus +${r.dailyBonus} acorns` }))));
    if (unlocks.length) window.setTimeout(() => sfx.goal(), 500);

    const note = r.notes[0];
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: PRAISE[r.level % PRAISE.length] }),
      h('p', { class: 'sheet-text', text: `Level ${fmt(r.level)} done. ${fmt(r.babies)} babies are home.` }),
      h('div', { class: 'tally' }, ...rows),
      ...unlocks,
      h(
        'div',
        { class: 'sheet-actions' },
        note
          ? h('button', {
              class: 'btn btn-primary btn-block',
              html: `${icon('envelopeOpen')}Read your note`,
              onclick: () => {
                this.openNote(note.id, () => this.startLevel(this.p.level));
              },
            })
          : null,
        h('button', {
          class: `btn btn-block ${note ? '' : 'btn-primary'}`,
          text: `Play level ${fmt(this.p.level)}`,
          onclick: () => {
            void this.sheets.close();
            this.startLevel(this.p.level);
          },
        }),
        h('button', { class: 'btn btn-quiet', text: 'Home', onclick: () => this.goHome() }),
      ),
    );
    this.sheets.open(body, { kind: 'dialog', dismissible: false, label: 'Level done' });
    sfx.coins(4);
  }

  // Achievements.
  private openAchievements(tab: Category = 'milestone'): void {
    const p = this.p;
    const cats: Category[] = ['milestone', 'skill', 'daily', 'collection'];
    const readyIn = (c: Category) => ACHIEVEMENTS.filter((a) => a.cat === c && !p.collected.includes(a.id) && isComplete(p, a)).length;
    const tabs = h(
      'div',
      { class: 'tabs', role: 'tablist' },
      ...cats.map((c) =>
        h('button', {
          class: `tab${c === tab ? ' is-active' : ''}`,
          role: 'tab',
          'aria-selected': c === tab ? 'true' : 'false',
          html: readyIn(c) ? `${CATEGORY_LABEL[c]}<span class="dot">${readyIn(c)}</span>` : CATEGORY_LABEL[c],
          onclick: () => this.openAchievements(c),
        }),
      ),
    );
    const list = ACHIEVEMENTS.filter((a) => a.cat === tab).sort((a, b) => {
      const rank = (x: typeof a) => (p.collected.includes(x.id) ? 2 : isComplete(p, x) ? 0 : 1);
      return rank(a) - rank(b);
    });
    const done = ACHIEVEMENTS.filter((a) => p.collected.includes(a.id)).length;
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Achievements' }),
      h('p', { class: 'sheet-text', text: `${done} of ${ACHIEVEMENTS.length} collected` }),
      tabs,
      h(
        'ul',
        { class: 'list' },
        ...list.map((a) => {
          const got = p.collected.includes(a.id);
          const complete = isComplete(p, a);
          const val = Math.min(a.target, metricValue(p, a.metric));
          const side = got
            ? h('span', { class: 'row-side', html: icon('check') })
            : complete
              ? h('button', {
                  class: 'btn btn-primary btn-small',
                  text: 'Collect',
                  onclick: () => {
                    const res = collect(p, a.id);
                    if (!res) return;
                    this.save();
                    sfx.coins(5);
                    this.toasts.show(`${icon('sparkle')} Collected: ${rewardText(a.reward)}`);
                    this.openAchievements(tab);
                    this.renderHome();
                  },
                })
              : h('span', { class: 'row-side num', text: `${fmt(val)} / ${fmt(a.target)}` });
          return h(
            'li',
            { class: `row${complete && !got ? ' is-ready' : ''}${got ? ' is-done' : ''}` },
            h(
              'div',
              {},
              h('div', { class: 'row-title', text: a.title }),
              h('div', { class: 'row-text', text: a.text }),
              h('div', { class: 'row-reward', html: `${icon('sparkle')}${rewardText(a.reward)}` }),
            ),
            side,
          );
        }),
      ),
    );
    this.sheets.open(body, { label: 'Achievements' });
  }

  // Shop.
  private openShop(tab: ShopTab, focus?: string, top = true): void {
    const p = this.p;
    const tabNames: Record<ShopTab, string> = { helpers: 'Helpers', dress: 'Dress up', themes: 'Meadows', decor: 'Home' };
    const tabs = h(
      'div',
      { class: 'tabs', role: 'tablist' },
      ...(Object.keys(tabNames) as ShopTab[]).map((t) =>
        h('button', { class: `tab${t === tab ? ' is-active' : ''}`, role: 'tab', 'aria-selected': t === tab ? 'true' : 'false', text: tabNames[t], onclick: () => this.openShop(t) }),
      ),
    );
    const refresh = () => {
      this.save();
      this.openShop(tab, focus, false);
      this.renderHome();
      if (this.game && this.screen === 'play') {
        this.renderHelpers();
        this.renderHud();
      }
    };
    const buyMsg = (res: string, name: string) => {
      if (res === 'ok') {
        sfx.coins(3);
        this.toasts.show(`${icon('sparkle')} ${name}`);
      } else if (res === 'poor') this.toasts.show(`${icon('acorn')} Not enough acorns yet`);
      else if (res === 'full') this.toasts.show('Your pocket is full');
    };
    let content: HTMLElement;
    if (tab === 'helpers') {
      content = h(
        'div',
        { class: 'list' },
        ...HELPER_KINDS.map((k) =>
          h(
            'div',
            { class: 'helper-row' },
            h('span', { class: 'glyph', 'data-helper': k, html: icon(HELPER_ICON[k]) }),
            h('div', {}, h('div', { class: 'row-title', text: `${HELPER_INFO[k].name} (${p.helpers[k]})` }), h('div', { class: 'row-text', text: HELPER_INFO[k].text })),
            h('button', {
              class: 'btn btn-small btn-primary',
              html: `${icon('acorn')}${HELPER_PRICE[k]}`,
              'aria-label': `Buy ${HELPER_INFO[k].name} for ${HELPER_PRICE[k]} acorns`,
              onclick: () => {
                buyMsg(buyHelper(p, k), HELPER_INFO[k].name);
                refresh();
              },
            }),
          ),
        ),
      );
    } else if (tab === 'dress') {
      content = this.dressUp(refresh, buyMsg);
    } else if (tab === 'themes') {
      content = h(
        'div',
        { class: 'grid' },
        ...THEMES.map((t) => {
          const owned = p.owned.themes.includes(t.id);
          const on = p.theme === t.id;
          const L = themeLook(t.id);
          const swatch = h('span', {
            style: `display:block;width:100%;height:54px;border-radius:12px;border:2px solid var(--ink);background:linear-gradient(180deg, ${L.sky} 0 22%, ${L.bgTop} 22% 45%, ${L.ground} 45% 100%)`,
          });
          const sub = on ? 'In use' : owned ? 'Tap to use' : t.price === null ? 'From an achievement' : `${icon('acorn')}${t.price}`;
          return h(
            'button',
            {
              class: `tile${on ? ' is-on' : ''}`,
              onclick: () => {
                if (owned) {
                  p.theme = t.id;
                  sfx.toggle(true);
                  this.applyTheme();
                  refresh();
                } else if (t.price !== null) {
                  const res = buyItem(p, 'theme', t.id);
                  buyMsg(res, t.name);
                  if (res === 'ok') this.applyTheme();
                  refresh();
                } else this.toasts.show(`${icon('trophy')} Earned in Goals`);
              },
            },
            swatch,
            h('span', { class: 'tile-name', text: t.name }),
            h('span', { class: 'tile-sub', html: sub }),
          );
        }),
      );
    } else {
      content = h(
        'div',
        { class: 'grid' },
        ...DECOR.map((d) => {
          const owned = p.owned.decor.includes(d.id);
          const sub = owned ? 'At home' : d.price === null ? 'From an achievement' : `${icon('acorn')}${d.price}`;
          const art = this.decorArt(d.id, 96, 64);
          return h(
            'button',
            {
              class: `tile${owned ? ' is-on' : ''}${focus === d.id ? ' is-focus' : ''}`,
              onclick: () => {
                if (owned) return;
                if (d.price === null) {
                  this.toasts.show(`${icon('trophy')} Earned in Goals`);
                  return;
                }
                const res = buyItem(p, 'decor', d.id);
                buyMsg(res, d.name);
                if (res === 'ok') this.view.refresh(undefined, undefined, p.owned.decor);
                refresh();
              },
            },
            art,
            h('span', { class: 'tile-name', text: d.name }),
            h('span', { class: 'tile-sub', html: sub }),
          );
        }),
      );
    }
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Shop' }),
      h('p', { class: 'sheet-text', html: `You have ${icon('acorn')} <span class="num">${fmt(p.acorns)}</span> acorns` }),
      tabs,
      content,
    );
    this.sheets.show(body, { label: 'Shop', key: 'shop' }, top);
    if (focus && top) requestAnimationFrame(() => document.querySelector('.tile.is-focus')?.scrollIntoView({ block: 'center' }));
  }

  /** Repaints both canvases after the meadow theme changes. */
  private applyTheme(): void {
    const L = themeLook(this.p.theme);
    this.view.refresh(this.p.theme);
    $('#play').style.background = L.bgTop;
    $('#play').classList.toggle('is-dark', L.dark);
  }

  /** Opens the shop's dress-up tab, optionally on one family and one slot. */
  private openDressUp(species?: number, slot?: Slot): void {
    if (species !== undefined) this.dressSp = species;
    if (slot) this.dressSlot = slot;
    this.openShop('dress');
  }

  /** A family has arrived once its level is reached or one of its babies came home. */
  private familyMet(sp: number): boolean {
    return (this.p.stats.rescued[sp] ?? 0) > 0 || SPECIES[sp].unlock <= this.p.level;
  }

  /**
   * Dress up: pick a family, see it dressed, pick a slot, tap an item to wear it (buying it first
   * if needed). Every family keeps its own look; one button copies this slot to every family.
   */
  private dressUp(refresh: () => void, buyMsg: (res: string, name: string) => void): HTMLElement {
    const p = this.p;
    if (!this.familyMet(this.dressSp)) this.dressSp = Math.max(0, SPECIES.findIndex((_, i) => this.familyMet(i)));
    const sp = this.dressSp;
    const slot = this.dressSlot;
    const look = p.looks[sp];
    const s = SPECIES[sp];
    const rerender = () => this.openShop('dress', undefined, false);

    const picker = h(
      'div',
      { class: 'fam-picker', role: 'tablist', 'aria-label': 'Families' },
      ...SPECIES.map((f, i) =>
        this.familyMet(i)
          ? h(
              'button',
              {
                class: `fam-pick${i === sp ? ' is-on' : ''}`,
                role: 'tab',
                'aria-selected': i === sp ? 'true' : 'false',
                'aria-label': p.looks[i].tag && p.looks[i].name ? `${p.looks[i].name}, the ${f.plural.toLowerCase()}` : f.plural,
                onclick: () => {
                  if (i === sp) return;
                  this.dressSp = i;
                  sfx.chirp(i);
                  rerender();
                },
              },
              this.lookArt(i, p.looks[i], 44),
            )
          : h('span', { class: 'fam-pick is-locked', title: `Arrives at level ${f.unlock}`, 'aria-label': `Arrives at level ${f.unlock}`, html: icon('lock') }),
      ),
    );

    let stage = this.dressStage(sp, 300, 128);
    const named = look.tag && look.name;
    const caption = h('p', { class: 'dress-caption', text: named ? `${look.name}, the ${s.name.toLowerCase()} family` : `The ${s.name.toLowerCase()} family` });

    const chips = h(
      'div',
      { class: 'chips', role: 'tablist', 'aria-label': 'What to wear' },
      ...SLOTS.map((sl) =>
        h('button', {
          class: `chip${sl === slot ? ' is-on' : ''}`,
          role: 'tab',
          'aria-selected': sl === slot ? 'true' : 'false',
          text: SLOT_LABEL[sl],
          onclick: () => {
            if (sl === slot) return;
            this.dressSlot = sl;
            rerender();
          },
        }),
      ),
    );

    // Naming, on the name-tag slot.
    let nameRow: HTMLElement | null = null;
    if (slot === 'tag') {
      const input = h('input', {
        class: 'name-input',
        type: 'text',
        value: look.name,
        maxlength: String(NAME_MAX),
        placeholder: look.tag ? 'Name this family' : 'Pick a tag first',
        'aria-label': `Name for the ${s.name.toLowerCase()} family`,
        autocomplete: 'off',
        autocapitalize: 'words',
        spellcheck: 'false',
        enterkeyhint: 'done',
        disabled: !look.tag,
      });
      input.addEventListener('input', () => {
        setFamilyName(p, sp, input.value);
        this.save();
        const next = this.dressStage(sp, 300, 128);
        stage.replaceWith(next);
        stage = next;
        caption.textContent = look.name ? `${look.name}, the ${s.name.toLowerCase()} family` : `The ${s.name.toLowerCase()} family`;
      });
      input.addEventListener('change', () => {
        input.value = look.name;
        this.view.refresh(undefined, p.looks);
        this.renderHome();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
      });
      nameRow = h(
        'div',
        { class: 'name-row' },
        input,
        h('button', {
          class: 'btn btn-small',
          text: 'Surprise me',
          disabled: !look.tag,
          onclick: () => {
            const ideas = NAME_IDEAS[sp].filter((n) => n !== look.name);
            setFamilyName(p, sp, ideas[Math.floor(Math.random() * ideas.length)]);
            sfx.chirp(sp);
            this.view.refresh(undefined, p.looks);
            refresh();
          },
        }),
      );
    }

    const same = p.looks.every((l) => l[slot] === look[slot]);
    const bar = h(
      'div',
      { class: 'dress-bar' },
      h('span', { class: 'dress-hint', text: slot === 'tag' ? 'Names show on the cart, at home and on the way home' : 'Each family keeps its own look' }),
      h('button', {
        class: 'link-btn',
        text: 'Same for every family',
        disabled: same,
        onclick: () => {
          equipAll(p, slot, look[slot]);
          sfx.toggle(true);
          this.toasts.show(`${icon('sparkle')} Every family matches`);
          this.view.refresh(undefined, p.looks);
          refresh();
        },
      }),
    );

    const items: Item[] = [{ id: '', name: NONE_LABEL[slot], price: 0 }, ...SHELVES[slot].items];
    const tiles = items.map((item) => {
      const id = item.id === '' ? null : item.id;
      const owned = id === null || owns(p, slot, id);
      const on = look[slot] === id;
      const sub = on ? 'Wearing' : owned ? 'Tap to wear' : item.price === null ? 'From Goals' : `${icon('acorn')}${item.price}`;
      return h(
        'button',
        {
          class: `tile tile-sm${on ? ' is-on' : ''}${!owned && item.price === null ? ' is-locked' : ''}`,
          'aria-pressed': on ? 'true' : 'false',
          onclick: () => {
            if (on) return;
            if (owned) {
              equip(p, sp, slot, id);
              sfx.toggle(true);
              this.view.refresh(undefined, p.looks);
              refresh();
            } else if (item.price !== null && id) {
              const res = buyItem(p, slot, id);
              if (res === 'ok') {
                equip(p, sp, slot, id);
                this.view.refresh(undefined, p.looks);
              }
              buyMsg(res, item.name);
              refresh();
            } else this.toasts.show(`${icon('trophy')} Earned in Goals`);
          },
        },
        this.itemArt(sp, slot, id, 84, 62),
        h('span', { class: 'tile-name', text: item.name }),
        h('span', { class: 'tile-sub', html: sub }),
      );
    });

    return h('div', { class: 'dress' }, picker, h('div', { class: 'dress-stage' }, stage), caption, chips, nameRow, bar, h('div', { class: 'grid grid-3' }, ...tiles));
  }

  private openAlbum(): void {
    const p = this.p;
    const tiles = SPECIES.map((s, i) => {
      const n = p.stats.rescued[i] ?? 0;
      const met = n > 0;
      const look = p.looks[i];
      const name = look.tag && look.name ? look.name : s.plural;
      if (!met)
        return h(
          'div',
          { class: 'tile is-locked' },
          h('span', { style: 'display:grid;place-items:center;width:120px;height:70px;font:700 34px var(--font-display);color:var(--ink-faint)', text: '?' }),
          h('span', { class: 'tile-name', text: 'Not met yet' }),
          h('span', { class: 'tile-sub', text: `Arrives at level ${s.unlock}` }),
        );
      return h(
        'button',
        { class: 'tile', 'aria-label': `${name}, ${fmt(n)} home. Dress up`, onclick: () => this.openDressUp(i) },
        this.familyArt(i, 120, 70),
        h('span', { class: 'tile-name', text: name }),
        h('span', { class: 'tile-sub', text: `${fmt(n)} ${n === 1 ? s.baby : s.babies} home` }),
      );
    });
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Families' }),
      h('p', { class: 'sheet-text', text: `${fmt(p.stats.babies)} babies home so far. Tap a family to dress it up.` }),
      h('div', { class: 'grid' }, ...tiles),
    );
    this.sheets.open(body, { label: 'Families' });
  }

  private openNotes(): void {
    const p = this.p;
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Notes' }),
      h('p', { class: 'sheet-text', text: `Little notes for ${HER_NAME}, found along the way.` }),
      h(
        'ul',
        { class: 'list' },
        ...NOTES.map((n) => {
          const open = p.notes.unlocked.includes(n.id);
          const fresh = open && !p.notes.seen.includes(n.id);
          return h(
            'li',
            { class: `row note-row${open ? '' : ' is-locked'}${fresh ? ' is-ready' : ''}` },
            h('div', {}, h('div', { class: 'row-title', text: open ? n.title : 'Sealed' }), h('div', { class: 'row-text', text: open ? (fresh ? 'New' : 'Read') : `Win ${n.wins} ${n.wins === 1 ? 'level' : 'levels'}` })),
            open
              ? h('button', { class: 'btn btn-small', html: icon('envelopeOpen'), 'aria-label': `Open ${n.title}`, onclick: () => this.openNote(n.id, () => this.openNotes()) })
              : h('span', { class: 'row-side', html: icon('lock') }),
          );
        }),
      ),
    );
    this.sheets.open(body, { label: 'Notes' });
  }

  private openNote(id: string, after?: () => void): void {
    const n = NOTES.find((x) => x.id === id);
    if (!n) return;
    if (!this.p.notes.seen.includes(id)) this.p.notes.seen.push(id);
    this.save();
    sfx.found();
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: n.title }),
      h('div', { class: 'note-card', text: n.body }),
      h(
        'div',
        { class: 'sheet-actions' },
        h('button', {
          class: 'btn btn-primary btn-block',
          text: after ? 'Continue' : 'Close',
          onclick: () => {
            void this.sheets.close().then(() => after?.());
          },
        }),
      ),
    );
    this.sheets.open(body, { kind: 'dialog', dismissible: false, label: n.title });
  }

  private openSettings(): void {
    const s = this.p.settings;
    const sw = (label: string, ic: Parameters<typeof icon>[0], key: keyof typeof s, apply: (on: boolean) => void) => {
      const btn = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(s[key]), 'aria-label': label });
      btn.addEventListener('click', () => {
        s[key] = !s[key];
        btn.setAttribute('aria-checked', String(s[key]));
        apply(s[key]);
        sfx.toggle(s[key]);
        this.save();
      });
      return h('div', { class: 'setting' }, h('span', { html: `${icon(ic)}${label}` }), btn);
    };
    const rows = [
      sw('Sound effects', 'speaker', 'sound', (on) => (sfx.enabled = on)),
      music.available ? sw('Music', 'music', 'music', (on) => (on ? music.play() : music.stop())) : null,
      sw('Vibration', 'vibrate', 'haptics', (on) => setHaptics(on)),
    ];
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Settings' }),
      h('div', {}, ...rows.filter(Boolean)),
      h('button', { class: 'btn btn-block', html: `${icon('question')}How to play`, onclick: () => this.openHelp() }),
      h('p', { class: 'sheet-text', text: `Made with love for ${HER_NAME}.` }),
    );
    this.sheets.open(body, { label: 'Settings' });
  }

  private openHelp(): void {
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'How to play' }),
      h('p', { class: 'sheet-text', text: 'Tap a parent to send it out of the meadow. It waits on a spot until its babies hop into the cart, then the whole family walks home.' }),
      h('p', { class: 'sheet-text', text: "Parents only walk the way they face, and a blocked one just bumps. Babies only ride with their own family, so send out the parents the line needs next. If every spot fills up, you're stuck." }),
      h('p', { class: 'sheet-text', text: 'Hard levels give you a set number of taps. Send families home in a row for bonus acorns.' }),
      h('div', { class: 'sheet-actions' }, h('button', { class: 'btn btn-primary btn-block', text: 'Got it', onclick: () => void this.sheets.close() })),
    );
    this.sheets.open(body, { label: 'How to play' });
  }

  // ───────── little canvases for sheets ─────────

  private canvas(w: number, hgt: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const c = h('canvas', { class: 'sheet-art', width: String(Math.round(w * dpr)), height: String(Math.round(hgt * dpr)), 'aria-hidden': 'true' });
    c.style.width = `${w}px`;
    c.style.height = `${hgt}px`;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    paint(g);
    return c;
  }

  private dpr(): number {
    return Math.min(window.devicePixelRatio || 1, 3);
  }

  /** A family standing together in its own look: parent and one baby. */
  private familyArt(sp: number, w: number, hgt: number): HTMLCanvasElement {
    const look = this.p.looks[sp];
    return this.canvas(w, hgt, (g) => {
      const r = hgt * 0.23;
      drawCritter(g, sp, w * 0.38, hgt * 0.94, r, { heading: 1, look: 1, hat: look.hat, neck: look.neck, face: look.face }, this.dpr());
      drawCritter(g, sp, w * 0.74, hgt * 0.94, r * 0.62, { baby: true, heading: 1, look: 1, neck: look.neck }, this.dpr());
    });
  }

  /** A family's head as it's dressed now (the family picker). */
  private lookArt(sp: number, look: FamilyLook, size: number): HTMLCanvasElement {
    return this.canvas(size, size, (g) => {
      g.translate(size / 2, size * 0.62);
      paintHead(g, sp, size * 0.3, { hat: look.hat, neck: look.neck, face: look.face, look: 2 });
    });
  }

  /** One dress-up item, shown on the chosen family where it makes sense. */
  private itemArt(sp: number, slot: Slot, id: string | null, w: number, hgt: number): HTMLCanvasElement {
    const look = { ...this.p.looks[sp], [slot]: id };
    const sl = SPECIES_LOOK[sp];
    const empty = (g: CanvasRenderingContext2D) => {
      g.strokeStyle = 'rgba(46, 58, 75, 0.25)';
      g.lineWidth = 2;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.roundRect(w * 0.24, hgt * 0.3, w * 0.52, hgt * 0.4, hgt * 0.2);
      g.stroke();
      g.setLineDash([]);
    };
    return this.canvas(w, hgt, (g) => {
      switch (slot) {
        case 'hat':
        case 'neck':
        case 'face':
          g.translate(w / 2, hgt * (slot === 'hat' ? 0.66 : 0.56));
          paintHead(g, sp, hgt * (slot === 'hat' ? 0.27 : 0.32), { hat: look.hat, neck: look.neck, face: look.face, look: 2 });
          break;
        case 'cart': {
          const cw = w * 0.78;
          const ch = hgt * 0.46;
          const x = (w - cw) / 2;
          const y = (hgt - ch) / 2;
          g.fillStyle = sl.light;
          g.beginPath();
          g.roundRect(x, y, cw, ch, ch * 0.4);
          g.fill();
          paintCartPattern(g, id, x, y, cw, ch, ch * 0.4, sl);
          g.strokeStyle = INK;
          g.lineWidth = 2;
          g.beginPath();
          g.roundRect(x, y, cw, ch, ch * 0.4);
          g.stroke();
          break;
        }
        case 'tag':
          if (id) {
            const name = this.p.looks[sp].name || SPECIES[sp].name;
            g.font = '800 11px Nunito, sans-serif';
            const need = g.measureText(name).width + 11 * 2.3;
            paintNameTag(g, id, w / 2, hgt / 2, need > w - 4 ? Math.max(7, (11 * (w - 4)) / need) : 11, name);
          } else empty(g);
          break;
        case 'trail':
          if (!id) empty(g);
          else
            for (const [fx, fy, fs, rot] of [
              [0.22, 0.68, 0.1, -0.3],
              [0.4, 0.42, 0.13, 0.2],
              [0.6, 0.62, 0.11, -0.1],
              [0.78, 0.36, 0.09, 0.35],
            ])
              paintTrailBit(g, id, w * fx, hgt * fy, hgt * fs, rot);
          break;
      }
    });
  }

  /** The dress-up stage: the parent in its look beside its cart, babies aboard, name and trail. */
  private dressStage(sp: number, w: number, hgt: number): HTMLCanvasElement {
    const look = this.p.looks[sp];
    const sl = SPECIES_LOOK[sp];
    return this.canvas(w, hgt, (g) => {
      const ground = hgt * 0.8;
      // Cart, with two babies riding.
      const cw = w * 0.4;
      const ch = hgt * 0.26;
      const cx = w * 0.47;
      const cy = ground - ch - hgt * 0.04;
      g.fillStyle = 'rgba(46, 58, 75, 0.12)';
      g.beginPath();
      g.ellipse(cx + cw / 2, ground, cw * 0.55, hgt * 0.035, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = sl.light;
      g.beginPath();
      g.roundRect(cx, cy, cw, ch, ch * 0.42);
      g.fill();
      paintCartPattern(g, look.cart, cx, cy, cw, ch, ch * 0.42, sl);
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(cx, cy, cw, ch, ch * 0.42);
      g.stroke();
      for (const k of [0.3, 0.7]) {
        g.save();
        g.translate(cx + cw * k, cy + ch * 0.2);
        paintHead(g, sp, hgt * 0.13, { baby: true, look: 3, neck: look.neck });
        g.restore();
      }
      if (look.tag) {
        if (look.name) paintNameTag(g, look.tag, cx + cw / 2, ground + hgt * 0.1, 12, look.name);
        else paintTagCharm(g, look.tag, cx + cw - ch * 0.4, cy, ch * 0.7);
      }
      // The parent, facing its cart.
      drawCritter(g, sp, w * 0.3, ground, hgt * 0.19, { heading: 1, look: 1, hat: look.hat, neck: look.neck, face: look.face }, this.dpr());
      // A puff of its trail.
      if (look.trail)
        for (const [fx, fy, fs, rot] of [
          [0.1, 0.62, 0.07, -0.3],
          [0.15, 0.4, 0.09, 0.2],
          [0.07, 0.26, 0.06, 0.4],
        ])
          paintTrailBit(g, look.trail, w * fx, hgt * fy, hgt * fs, rot);
    });
  }

  private decorArt(id: string, w: number, hgt: number): HTMLCanvasElement {
    return this.canvas(w, hgt, (g) => {
      if (id === 'rainbow') {
        const cols = ['#F3A6BC', '#F6CF4E', '#8CC46E', '#86A9D8', '#A994D8'];
        g.lineWidth = 5;
        cols.forEach((c, i) => {
          g.strokeStyle = c;
          g.beginPath();
          g.arc(w / 2, hgt * 0.95, hgt * 0.75 - i * 5, Math.PI, 0);
          g.stroke();
        });
        return;
      }
      const U: Record<string, number> = { fence: 0.36, lanterns: 0.62, swing: 0.62, cottage: 0.62, birdhouse: 0.82, scarecrow: 0.82, well: 0.86, kite: 0.78, balloon: 0.85 };
      const Y: Record<string, number> = { pond: 0.72, picnic: 0.85, kite: 0.3, balloon: 0.58 };
      const u = hgt * (U[id] ?? 0.9);
      const x = id === 'swing' ? w * 0.4 : w / 2;
      const y = hgt * (Y[id] ?? 0.95);
      paintDecor(g, id, x, y, u);
    });
  }

  // ───────── misc ─────────

  private save(): void {
    saveProfile(this.p);
  }

  /** e2e helpers: play the next move of the level's own plan. */
  autoStep(): boolean {
    const g = this.game;
    if (!g || g.s.status !== 'play') return false;
    const pid = nextPlanMove(g);
    if (pid === null) return false;
    if (g.asleep(pid)) return false;
    this.onTapParent(pid);
    return true;
  }

  get state() {
    return {
      screen: this.screen,
      level: this.p.level,
      acorns: this.p.acorns,
      status: this.game?.s.status ?? null,
      busy: this.view.busy,
      sheet: this.sheets.isOpen,
      ready: ready(this.p).length,
    };
  }

  /** e2e/dev: jump the profile around. */
  debug(patch: Partial<Profile>): void {
    Object.assign(this.p, patch);
    this.save();
    this.renderHome();
  }
}
