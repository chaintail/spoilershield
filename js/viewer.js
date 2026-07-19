// One viewer pane: the simulated "screen" (what this fan's TV/stream shows)
// plus their phone layer (notifications, group chat, reactions) fed through
// their personal DelayScheduler.
//
// Two clocks meet here and the whole product lives in the gap:
//   tvPosition      — where this viewer's SCREEN actually is (demo reality:
//                     ground truth minus their real stream delay)
//   streamPosition  — where SpoilerShield BELIEVES their screen is
//                     (scheduler offset, set by one-tap calibration)
// The "demo lens" tags compare the two to show spoilers honestly — that
// annotation layer knows the simulated reality; the product code does not.

import { DelayScheduler } from './scheduler.js';
import { STATUS_PHASES, applyStats } from './decoder.js';

const MAX_LIST = 40;

export class Viewer {
  constructor({ key, persona, situation, badge, delayActual, clock, meta, minuteAt, spoilerBetween, root, onCalibrate, onSend, onReact }) {
    this.key = key;
    this.persona = persona;
    this.situation = situation;
    this.badge = badge;
    this.delayActual = delayActual;
    this.clock = clock;
    this.meta = meta;
    this.minuteAt = minuteAt;
    this.spoilerBetween = spoilerBetween;
    this.onCalibrate = onCalibrate;
    this.onSend = onSend;
    this.onReact = onReact;

    this.scheduler = new DelayScheduler(clock);
    this.tvCursor = 0;
    this.tvScore = [0, 0];
    this.tvStatus = 1; // TxLINE StatusId: 1 = pre-match
    this.txStats = {}; // decoded cumulative stats (decoder.js)

    this.el = this.build(root);
    this.scheduler.start();
  }

  tvPosition() {
    return this.clock.position - this.delayActual;
  }

  build(root) {
    const el = document.createElement('section');
    el.className = `viewer viewer-${this.key}`;
    el.innerHTML = `
      <header class="viewer-head">
        <div class="who">
          <span class="who-emoji">${this.persona.emoji}</span>
          <div>
            <h2>${this.persona.name}</h2>
            <p class="situation">${this.situation}</p>
          </div>
        </div>
        <div class="shield-chip" data-role="shield"></div>
      </header>

      <div class="screen" data-role="screen">
        <div class="screen-top">
          <span class="feed-badge">${this.badge}</span>
          <span class="phase" data-role="phase">Pre-match</span>
        </div>
        <div class="scoreboard">
          <span class="team">${this.meta.home.flag} ${this.meta.home.short}</span>
          <span class="score" data-role="score">0–0</span>
          <span class="team">${this.meta.away.short} ${this.meta.away.flag}</span>
          <span class="minute" data-role="minute">—</span>
        </div>
        <p class="moment" data-role="moment">Build-up, anthems, flags. Any minute now.</p>
        <p class="tickerline" data-role="ticker"></p>
        <p class="statline" data-role="stats"></p>
        <div class="goal-flash" data-role="flash"></div>
        <div class="reaction-layer" data-role="reactions"></div>
      </div>

      <div class="phone">
        <div class="phone-col">
          <h3 class="phone-label">Notifications</h3>
          <ol class="notifs" data-role="notifs"></ol>
        </div>
        <div class="phone-col">
          <h3 class="phone-label">Matchday group chat</h3>
          <ol class="chat" data-role="chat"></ol>
          <form class="composer" data-role="composer">
            <input type="text" placeholder="Message the group…" aria-label="Message the group" maxlength="140" />
            <button type="submit">Send</button>
          </form>
          <div class="react-row" role="group" aria-label="Send a reaction">
            ${['🔥', '😱', '⚽', '🍿'].map((e) => `<button type="button" class="react" data-emoji="${e}">${e}</button>`).join('')}
          </div>
        </div>
      </div>`;

    el.querySelector('[data-role=composer]').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = ev.target.querySelector('input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      this.onSend(this, text);
    });
    for (const btn of el.querySelectorAll('.react')) {
      btn.addEventListener('click', () => this.onReact(this, btn.dataset.emoji));
    }

    root.appendChild(el);
    this.dom = {
      shield: el.querySelector('[data-role=shield]'),
      screen: el.querySelector('[data-role=screen]'),
      phase: el.querySelector('[data-role=phase]'),
      score: el.querySelector('[data-role=score]'),
      minute: el.querySelector('[data-role=minute]'),
      moment: el.querySelector('[data-role=moment]'),
      ticker: el.querySelector('[data-role=ticker]'),
      stats: el.querySelector('[data-role=stats]'),
      flash: el.querySelector('[data-role=flash]'),
      reactions: el.querySelector('[data-role=reactions]'),
      notifs: el.querySelector('[data-role=notifs]'),
      chat: el.querySelector('[data-role=chat]'),
    };
    this.renderShield();
    return el;
  }

  // ── The screen: plays the match at this viewer's real stream delay ────────
  renderStream(feed) {
    const pos = this.tvPosition();
    while (this.tvCursor < feed.length && feed[this.tvCursor].t <= pos) {
      this.applyToTv(feed[this.tvCursor]);
      this.tvCursor += 1;
    }
    const m = this.minuteAt(pos);
    this.dom.minute.textContent = m === null ? '—' : `${m}′`;
  }

  applyToTv(msg) {
    this.tvScore = msg.score;
    this.tvStatus = msg.tx.StatusId;
    this.dom.score.textContent = `${msg.score[0]}–${msg.score[1]}`;
    this.dom.phase.textContent = STATUS_PHASES[msg.tx.StatusId] ?? msg.tx.GameState;
    if (msg.kind === 'ticker') {
      this.dom.ticker.textContent = msg.text;
    } else {
      this.dom.moment.textContent = `${msg.icon} ${msg.title ? `${msg.title} — ` : ''}${msg.text}`;
    }
    if (Object.keys(msg.tx.Stats).length) {
      this.txStats = applyStats(this.txStats, msg.tx.Stats);
      this.renderStats();
    }
    if (msg.tx.Action === 'goal') {
      this.dom.flash.textContent = 'GOAL';
      this.dom.flash.classList.remove('on');
      void this.dom.flash.offsetWidth; // restart the animation
      this.dom.flash.classList.add('on');
    }
  }

  renderStats() {
    const s = this.txStats;
    const pair = (period, stat) => `${s[period]?.p1?.[stat] ?? 0}–${s[period]?.p2?.[stat] ?? 0}`;
    this.dom.stats.textContent =
      `TxLINE stats · goals H1 ${pair('h1', 'goals')} H2 ${pair('h2', 'goals')} · yellows ${pair('game', 'yellowCards')}`;
  }

  // ── The phone: everything below arrives through the DelayScheduler ────────
  showNotification(msg, { held }) {
    const li = document.createElement('li');
    li.className = 'notif';
    const spoiled = this.spoilTag(msg.t, held);
    if (spoiled) li.classList.add('spoiled');
    if (held) li.classList.add('held-delivered');
    li.innerHTML = `
      <span class="n-icon">${msg.icon}</span>
      <div class="n-body">
        <strong>${msg.title}</strong>
        <span>${msg.text}</span>
        <span class="n-meta">${Math.floor(msg.tx.Clock.Seconds / 60)}′ · ${held ? '🛡 delivered at your moment' : 'delivered instantly'}${spoiled ?? ''}</span>
      </div>`;
    if (msg.tx.Action === 'goal') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sync-btn';
      btn.textContent = '📺 This just happened on my screen';
      btn.addEventListener('click', () => this.onCalibrate(this, msg, btn));
      li.querySelector('.n-body').appendChild(btn);
    }
    this.prepend(this.dom.notifs, li);
  }

  showChat(entry, sender, { held }) {
    const li = document.createElement('li');
    li.className = 'msg' + (sender === this.persona ? ' mine' : '');
    const spoiled = this.spoilTag(entry.stamp, held);
    if (spoiled) li.classList.add('spoiled');
    li.innerHTML = `
      <span class="m-who">${sender.emoji} ${sender.name}</span>
      <span class="m-text"></span>
      <span class="m-meta">${held ? '🛡 synced' : 'instant'}${spoiled ?? ''}</span>`;
    li.querySelector('.m-text').textContent = entry.text;
    this.prepend(this.dom.chat, li);
  }

  showReaction(emoji) {
    const span = document.createElement('span');
    span.className = 'burst';
    span.textContent = emoji;
    span.style.left = `${15 + Math.floor(70 * ((this.dom.reactions.childElementCount * 37) % 100) / 100)}%`;
    this.dom.reactions.appendChild(span);
    setTimeout(() => span.remove(), 2600);
  }

  // Demo-lens honesty tag: was this delivered before this viewer's SCREEN got
  // there, AND does the gap actually contain something worth spoiling (a
  // goal, card or VAR call)? Uses simulated reality (delayActual) —
  // annotation only, the product never sees this value.
  spoilTag(stamp, held) {
    if (held) return null;
    const early = stamp - this.tvPosition();
    if (early <= 0.75) return null;
    if (!this.spoilerBetween(this.tvPosition(), stamp)) return null;
    return `<em class="spoil-tag">⚠ ${Math.round(early)}s before ${this.persona.name}'s screen — spoiled</em>`;
  }

  renderShield() {
    const s = this.scheduler;
    if (!s.calibrated) {
      this.dom.shield.className = 'shield-chip off';
      this.dom.shield.innerHTML = 'UNPROTECTED · spoilers possible';
    } else {
      const held = s.heldCount();
      this.dom.shield.className = 'shield-chip on';
      this.dom.shield.innerHTML = `🛡 SHIELDED +${s.offset.toFixed(0)}s${held ? ` · holding ${held}` : ''}`;
    }
  }

  prepend(list, li) {
    list.prepend(li);
    while (list.childElementCount > MAX_LIST) list.lastElementChild.remove();
  }

  reset() {
    this.tvCursor = 0;
    this.tvScore = [0, 0];
    this.tvStatus = 1;
    this.txStats = {};
    this.scheduler.reset();
    this.dom.notifs.replaceChildren();
    this.dom.chat.replaceChildren();
    this.dom.reactions.replaceChildren();
    this.dom.score.textContent = '0–0';
    this.dom.phase.textContent = 'Pre-match';
    this.dom.minute.textContent = '—';
    this.dom.moment.textContent = 'Build-up, anthems, flags. Any minute now.';
    this.dom.ticker.textContent = '';
    this.dom.stats.textContent = '';
    this.dom.flash.classList.remove('on');
    this.renderShield();
  }
}
