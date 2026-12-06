/**
 * The controller: home screen, level flow, helpers, rewards and all the sheets.
 * Rules live in game/, drawing in render/; this file wires them together and saves after every move.
 */
import { music } from './audio/music';
import { sfx } from './audio/sfx';
import { GREETINGS, HER_NAME, NOTES } from './config/personal';
import { themeLook } from './config/theme';
import { ACHIEVEMENTS, CATEGORY_LABEL, collect, isComplete, metricValue, ready, rewardText, type Category } from './game/achievements';
import { DECOR, HATS, THEMES } from './game/cosmetics';
import { dateKey, goalText, visibleDayStreak, type DailyGoal } from './game/daily';
import { HELPER_INFO, HELPER_KINDS, HELPER_PRICE, type HelperKind } from './game/economy';
import { Game, type ActionResult } from './game/game';
import { generateLevel, nextPlanMove } from './game/generator';
import { isHardLevel, type Mechanic } from './game/level';
import { applyWin, buyHelper, buyItem, ensureDaily, equipAll, type WinReport } from './game/meta';
import type { Profile } from './game/profile';
import { SPECIES } from './game/species';
import { hapticTap, setHaptics } from './haptics';
import { HomeView, paintDecor } from './render/home';
import { paintHead } from './render/sprites';
import { BoardView } from './render/view';
import { loadProfile, requestPersistence, saveProfile } from './storage';
import { confetti } from './ui/confetti';
import { $, HELPER_ICON, fmt, h, icon } from './ui/dom';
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

    this.home.set(p.theme, p.owned.decor, p.looks[0].hat, p.stats.rescued);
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
          h('h2', { class: 'sheet-title', text: `New family: ${s.name.toLowerCase()}s` }),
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
      b.innerHTML = `${icon(HELPER_ICON[k])}<span>${HELPER_INFO[k].name}</span>${count}`;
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
        return;
      }
    }
    this.p.game = g.toData();
    this.save();
    this.renderHud();
    this.renderHelpers();
    this.updateCoach();
    if (g.s.status !== 'play') this.afterAction();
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
  private openShop(tab: 'helpers' | 'hats' | 'themes' | 'decor', focus?: string): void {
    const p = this.p;
    const tabNames = { helpers: 'Helpers', hats: 'Hats', themes: 'Meadows', decor: 'Home' };
    const tabs = h(
      'div',
      { class: 'tabs', role: 'tablist' },
      ...(Object.keys(tabNames) as (keyof typeof tabNames)[]).map((t) =>
        h('button', { class: `tab${t === tab ? ' is-active' : ''}`, role: 'tab', 'aria-selected': t === tab ? 'true' : 'false', text: tabNames[t], onclick: () => this.openShop(t) }),
      ),
    );
    const refresh = () => {
      this.save();
      this.openShop(tab, focus);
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
            h('span', { class: 'glyph', html: icon(HELPER_ICON[k]) }),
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
    } else if (tab === 'hats') {
      const tiles = [{ id: null as string | null, name: 'No hat', price: 0 as number | null }, ...HATS].map((hat) => {
        const owned = hat.id === null || p.owned.hats.includes(hat.id);
        const wearing = p.looks[0].hat === hat.id;
        const art = this.headArt(0, hat.id, 72);
        const sub = wearing ? 'Wearing' : owned ? 'Tap to wear' : hat.price === null ? 'From an achievement' : `${icon('acorn')}${hat.price}`;
        return h(
          'button',
          {
            class: `tile${wearing ? ' is-on' : ''}`,
            onclick: () => {
              if (owned) {
                equipAll(p, 'hat', hat.id);
                sfx.toggle(true);
                this.view.refresh(undefined, p.looks);
                refresh();
              } else if (hat.price !== null && hat.id) {
                const res = buyItem(p, 'hat', hat.id);
                if (res === 'ok') equipAll(p, 'hat', hat.id);
                if (res === 'ok') this.view.refresh(undefined, p.looks);
                buyMsg(res, hat.name);
                refresh();
              }
            },
          },
          art,
          h('span', { class: 'tile-name', text: hat.name }),
          h('span', { class: 'tile-sub', html: sub }),
        );
      });
      content = h('div', { class: 'grid' }, ...tiles);
    } else if (tab === 'themes') {
      content = h(
        'div',
        { class: 'grid' },
        ...THEMES.map((t) => {
          const owned = p.owned.themes.includes(t.id);
          const on = p.theme === t.id;
          const L = themeLook(t.id);
          const swatch = h('span', {
            style: `display:block;width:100%;height:54px;border-radius:12px;border:2px solid var(--ink);background:linear-gradient(180deg, ${L.bgTop} 0 45%, ${L.ground} 45% 100%)`,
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
                  this.view.refresh(t.id);
                  $('#play').style.background = themeLook(t.id).bgTop;
                  $('#play').classList.toggle('is-dark', themeLook(t.id).dark);
                  refresh();
                } else if (t.price !== null) {
                  const res = buyItem(p, 'theme', t.id);
                  buyMsg(res, t.name);
                  if (res === 'ok') this.view.refresh(t.id);
                  refresh();
                }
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
                if (owned || d.price === null) return;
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
    this.sheets.open(body, { label: 'Shop' });
    if (focus) requestAnimationFrame(() => document.querySelector('.tile.is-focus')?.scrollIntoView({ block: 'center' }));
  }

  private openAlbum(): void {
    const p = this.p;
    const tiles = SPECIES.map((s, i) => {
      const n = p.stats.rescued[i] ?? 0;
      const met = n > 0;
      return h(
        'div',
        { class: `tile${met ? '' : ''}` },
        met ? this.familyArt(i, 120, 70) : h('span', { style: 'display:grid;place-items:center;width:120px;height:70px;font:700 34px var(--font-display);color:var(--ink-faint)', text: '?' }),
        h('span', { class: 'tile-name', text: met ? `${s.name}s` : 'Not met yet' }),
        h('span', { class: 'tile-sub', text: met ? `${fmt(n)} ${n === 1 ? s.baby : s.babies} home` : `Arrives at level ${s.unlock}` }),
      );
    });
    const body = h(
      'div',
      { class: 'sheet-body' },
      h('h2', { class: 'sheet-title', text: 'Families' }),
      h('p', { class: 'sheet-text', text: `${fmt(p.stats.babies)} babies home so far` }),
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

  private familyArt(sp: number, w: number, hgt: number): HTMLCanvasElement {
    return this.canvas(w, hgt, (g) => {
      const r = hgt * 0.27;
      g.save();
      g.translate(w * 0.36, hgt * 0.58);
      paintHead(g, sp, r, { look: 1, hat: this.p.looks[sp].hat });
      g.restore();
      g.save();
      g.translate(w * 0.74, hgt * 0.7);
      paintHead(g, sp, r * 0.55, { baby: true, look: 3 });
      g.restore();
    });
  }

  private headArt(sp: number, hat: string | null, size: number): HTMLCanvasElement {
    return this.canvas(size, size, (g) => {
      g.translate(size / 2, size * 0.6);
      paintHead(g, sp, size * 0.27, { hat, look: 2 });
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
      const u = id === 'fence' ? hgt * 0.36 : id === 'lanterns' || id === 'swing' || id === 'cottage' ? hgt * 0.62 : id === 'pond' ? hgt * 0.9 : hgt * 0.9;
      const x = id === 'swing' ? w * 0.4 : w / 2;
      const y = id === 'pond' ? hgt * 0.72 : hgt * 0.95;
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
