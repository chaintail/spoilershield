import { FIXTURE_META, FEED, CHAT_SCRIPT, PERSONAS, AUTOPILOT_A } from './fixture.js';
import { BroadcastClock } from './scheduler.js';
import { ReplayFeedSource } from './source.js';
import { Viewer } from './viewer.js';

const RAIL_SPAN = 245; // broadcast seconds shown on the rail (FT + B's tail)

// ── Match-minute mapping ─────────────────────────────────────────────────────
// The compressed broadcast carries (t, minute) pairs; interpolate between
// them so every screen shows a smoothly advancing match clock.
const minutePoints = FEED.map((m) => [m.t, m.tx.Clock.Seconds / 60]);
function minuteAt(pos) {
  if (pos < minutePoints[0][0]) return null;
  for (let i = minutePoints.length - 1; i >= 0; i -= 1) {
    if (pos >= minutePoints[i][0]) {
      const [t0, m0] = minutePoints[i];
      const next = minutePoints[i + 1];
      if (!next) return m0;
      const [t1, m1] = next;
      return Math.floor(m0 + ((pos - t0) / (t1 - t0)) * (m1 - m0));
    }
  }
  return null;
}

// ── Core wiring ──────────────────────────────────────────────────────────────
const clock = new BroadcastClock();
const source = new ReplayFeedSource(FEED, clock);

// Something is only a SPOILER if a reveal-worthy event sits between where
// your screen is and the moment the item talks about. Kickoff notices and
// pre-match banter arriving early are harmless; goals, cards and VAR are not.
const SPOILER_ACTIONS = new Set(['goal', 'yellow_card', 'red_card', 'var']);
const spoilerBetween = (screenPos, stamp) =>
  FEED.some((m) => SPOILER_ACTIONS.has(m.tx.Action) && m.t > screenPos && m.t <= stamp);

const viewersRoot = document.getElementById('viewers');

function makeViewer(key, personaKey, situation, badge, delayActual) {
  return new Viewer({
    key,
    persona: PERSONAS[personaKey],
    situation,
    badge,
    delayActual,
    clock,
    meta: FIXTURE_META,
    minuteAt,
    spoilerBetween,
    root: viewersRoot,
    onCalibrate: handleCalibrate,
    onSend: handleSend,
    onReact: handleReact,
  });
}

const A = makeViewer('a', 'maya', 'At the stadium · fast feed', 'FAST FEED +0s', 0);
const B = makeViewer('b', 'sam', 'Streaming at home · screen runs 45s behind', 'STREAM +45s', 45);
const viewers = [A, B];

// Maya's feed IS ground truth — she is calibrated at zero by construction.
A.scheduler.offset = 0;
A.renderShield();

// Every headline event fans out to each viewer's scheduler, stamped with its
// match-clock moment. The scheduler decides when each viewer's phone shows it.
source.start((msg) => {
  if (msg.kind !== 'headline') return;
  for (const v of viewers) {
    v.scheduler.schedule(msg.t, (info) => {
      v.showNotification(msg, info);
      v.renderShield();
    });
  }
  narrator.onHeadline(msg);
});

// ── Chat ─────────────────────────────────────────────────────────────────────
// Chat lives on the match clock too: a message is stamped with the moment its
// sender was watching, and lands for each reader at THEIR version of that
// moment. Nobody's group chat runs ahead of their screen.
function fanOutChat(entry, sender) {
  for (const v of viewers) {
    v.scheduler.schedule(entry.stamp, (info) => v.showChat(entry, sender, info));
  }
}

function fanOutReaction(stamp, emoji) {
  for (const v of viewers) {
    v.scheduler.schedule(stamp, () => v.showReaction(emoji));
  }
}

let chatCursor = 0;
function pumpScriptedChat(now) {
  while (chatCursor < CHAT_SCRIPT.length && CHAT_SCRIPT[chatCursor].stamp <= now) {
    const entry = CHAT_SCRIPT[chatCursor];
    fanOutChat(entry, PERSONAS[entry.from]);
    chatCursor += 1;
  }
}

function handleSend(viewer, text) {
  fanOutChat({ stamp: viewer.scheduler.streamPosition(), text }, viewer.persona);
}

function handleReact(viewer, emoji) {
  fanOutReaction(viewer.scheduler.streamPosition(), emoji);
}

// ── One-tap calibration ──────────────────────────────────────────────────────
// The spoiling notification itself is the sync affordance: "this just
// happened on my screen" anchors the tap to that goal's match-clock stamp.
function handleCalibrate(viewer, msg, btn) {
  const offset = viewer.scheduler.calibrate(msg.t);
  viewer.renderShield();
  btn.textContent = `🛡 Synced — you're +${offset.toFixed(0)}s`;
  btn.disabled = true;
  narrator.onCalibrated(viewer, offset);
}

// ── Auto-pilot ───────────────────────────────────────────────────────────────
// Guided mode: Maya chats and reacts on script, and Sam taps the sync button
// moments after his screen finally shows the first goal. Switch it off to
// drive both panes yourself.
const autopilotToggle = document.getElementById('autopilot');
let apCursor = 0;
let apCalibrated = false;

function pumpAutopilot(now) {
  if (!autopilotToggle.checked) return;
  while (apCursor < AUTOPILOT_A.length && AUTOPILOT_A[apCursor].stamp <= now) {
    const act = AUTOPILOT_A[apCursor];
    if (act.type === 'chat') fanOutChat({ stamp: act.stamp, text: act.text }, A.persona);
    else fanOutReaction(act.stamp, act.emoji);
    apCursor += 1;
  }
  // Sam's screen shows the first goal at truth = 25 + 45 = 70. He finds the
  // sync button on the notification that spoiled him and taps it.
  const firstGoal = FEED.find((m) => m.tx.Action === 'goal');
  if (!apCalibrated && !B.scheduler.calibrated && B.tvPosition() >= firstGoal.t + 0.8) {
    apCalibrated = true;
    const btn = B.dom.notifs.querySelector('.sync-btn');
    if (btn) {
      btn.classList.add('auto-tap');
      setTimeout(() => handleCalibrate(B, firstGoal, btn), 250);
    } else {
      handleCalibrate(B, firstGoal, { textContent: '', disabled: false });
    }
  }
}

// ── Narrator ─────────────────────────────────────────────────────────────────
// A thin demo-lens strip that tells the story as the state machine hits its
// beats. Product-independent: it reads state, never drives it.
const narratorEl = document.getElementById('narrator');
const narrator = {
  said: new Set(),
  say(key, text) {
    if (this.said.has(key)) return;
    this.said.add(key);
    narratorEl.textContent = text;
    narratorEl.classList.remove('pulse');
    void narratorEl.offsetWidth;
    narratorEl.classList.add('pulse');
  },
  onHeadline(msg) {
    if (msg.tx.Action === 'goal' && !B.scheduler.calibrated) {
      this.say('spoiled', `⚠ That goal notification just reached Sam — his screen still shows ${B.tvScore[0]}–${B.tvScore[1]}. This is the problem every fan knows.`);
    }
  },
  onCalibrated(viewer, offset) {
    this.say('calibrated', `🛡 One tap on the spoiler itself. SpoilerShield measured ${viewer.persona.name}'s real delay — +${offset.toFixed(0)}s — and locked it. Watch what happens to the next goal.`);
  },
  onHold() {
    this.say('holding', '🛡 TxLINE knows. Sam\'s phone knows. Sam\'s screen doesn\'t — so SpoilerShield holds everything for his moment.');
  },
  onHeldDelivery() {
    this.say('payoff', '⚽ Same goal, both screens, zero spoilers — delivered exactly at each fan\'s own moment. That\'s SpoilerShield.');
  },
  tick() {
    if (B.scheduler.calibrated && B.scheduler.heldCount() >= 2) this.onHold();
    if (this.said.has('holding') && B.tvScore[0] >= 2) this.onHeldDelivery();
    if (B.tvStatus === 5) this.say('done', '🏁 Full match, four goals, one tap — every event, reaction and message synced to each viewer\'s own delay. Restart to run it again, or switch off auto-pilot and drive it yourself.');
  },
  reset() {
    this.said.clear();
    narratorEl.textContent = 'Two fans, one match. Maya\'s feed is instant — Sam\'s stream is 45 seconds behind, and his phone doesn\'t know that. Yet.';
  },
};

// ── Timeline rail ────────────────────────────────────────────────────────────
const railEl = document.getElementById('rail-track');
const headsEl = {
  truth: document.getElementById('head-truth'),
  a: document.getElementById('head-a'),
  b: document.getElementById('head-b'),
};
const heldLayer = document.getElementById('rail-held');
const pct = (t) => `${Math.min(100, Math.max(0, (t / RAIL_SPAN) * 100))}%`;

for (const msg of FEED.filter((m) => m.kind === 'headline')) {
  const dot = document.createElement('span');
  dot.className = 'rail-marker' + (msg.tx.Action === 'goal' ? ' goal' : '');
  dot.style.left = pct(msg.t);
  dot.title = `${Math.floor(msg.tx.Clock.Seconds / 60)}′ ${msg.title}`;
  railEl.appendChild(dot);
}

function renderRail() {
  headsEl.truth.style.left = pct(clock.position);
  headsEl.a.style.left = pct(A.tvPosition());
  headsEl.b.style.left = pct(B.tvPosition());
  heldLayer.replaceChildren();
  for (const item of B.scheduler.heldItems()) {
    const dot = document.createElement('span');
    dot.className = 'held-dot';
    dot.style.left = pct(item.stamp);
    heldLayer.appendChild(dot);
  }
}

// ── Frame loop ───────────────────────────────────────────────────────────────
clock.subscribe((now) => {
  for (const v of viewers) v.renderStream(FEED);
  pumpScriptedChat(now);
  pumpAutopilot(now);
  renderRail();
  narrator.tick();
  B.renderShield();
});

// ── Controls ─────────────────────────────────────────────────────────────────
const speedBtns = [...document.querySelectorAll('[data-speed]')];
for (const btn of speedBtns) {
  btn.addEventListener('click', () => {
    clock.speed = Number(btn.dataset.speed);
    for (const b of speedBtns) b.classList.toggle('active', b === btn);
  });
}

document.getElementById('restart').addEventListener('click', () => {
  clock.reset();
  source.reset();
  chatCursor = 0;
  apCursor = 0;
  apCalibrated = false;
  for (const v of viewers) v.reset();
  A.scheduler.offset = 0;
  A.renderShield();
  narrator.reset();
});

document.getElementById('fixture-label').textContent = FIXTURE_META.label;
document.getElementById('data-notice').textContent = FIXTURE_META.dataNotice;
narrator.reset();
clock.start();

// Test/demo-driver hook: lets integration tooling wait on exact broadcast
// positions instead of guessing with sleeps.
window.__spoilershield = { clock, viewers: { A, B } };
