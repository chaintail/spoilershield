// ─────────────────────────────────────────────────────────────────────────────
// SYNTHETIC FIXTURE — recorded, TxLINE-shaped match feed.
//
// This is NOT live TxODDS data (no live credentials in this build). It is a
// deterministic recording whose per-message `tx` payload follows the real
// TxLINE scores-stream schema, as documented and as observed in captured
// samples from our earlier TxLINE integration work:
//
//   {"FixtureId":…,"Action":"goal","Seq":592,"Ts":…,"StatusId":4,
//    "Confirmed":false,"Clock":{"Running":true,"Seconds":2980},
//    "Score":{"Participant1":{"Total":{"Goals":1},…},…},"Stats":{"1001":0,…}}
//
// Faithful details kept here:
//   • snake_case Action vocabulary (goal, yellow_card, var, shot, comment…)
//   • StatusId phase codes 1–5 (NS, H1, HT, H2, F) per the soccer-feed docs
//   • Clock.Seconds — TxLINE carries the running match clock in-band,
//     which is exactly what makes match-clock stamping possible
//   • Confirmed flag on goals (the VAR flow)
//   • cumulative numeric Stats keys (periodPrefix + baseKey → decoder.js)
//
// Presentation fields (kind/icon/title/text/score) are the demo's rendering
// layer. `t` is the message's position on the compressed broadcast clock —
// a 90-minute match replayed in ~190s so a visitor sees the full arc.
// The live adapter (source.js → TxLineLiveSource) feeds the same internal
// shape from the real SSE stream; nothing downstream knows the difference.
// ─────────────────────────────────────────────────────────────────────────────

export const FIXTURE_META = {
  fixtureId: 20260719,
  label: 'Brazil v France — World Cup quarter-final',
  home: { name: 'Brazil', short: 'BRA', flag: '🇧🇷' },
  away: { name: 'France', short: 'FRA', flag: '🇫🇷' },
  kickoffTs: 1784480400000,
  broadcastLength: 190, // seconds of compressed broadcast, kickoff → FT
  dataNotice: 'SYNTHETIC FIXTURE — recorded TxLINE-shaped feed, time-compressed. Live SSE adapter: js/source.js',
};

const KO = FIXTURE_META.kickoffTs;
const FX = FIXTURE_META.fixtureId;

// Build a TxLINE-shaped scores message. `minute` drives Clock.Seconds.
function tx(seq, t, minute, statusId, action, extra = {}) {
  return {
    FixtureId: FX,
    Seq: seq,
    Id: 500 + seq,
    Ts: KO + t * 1000,
    Type: 'Soccer',
    GameState: statusId === 1 ? 'scheduled' : 'inplay',
    StatusId: statusId,
    Action: action,
    Clock: { Running: statusId === 2 || statusId === 4, Seconds: minute * 60 },
    Data: {},
    Stats: {},
    ...extra,
  };
}

// Feed messages. score = [home, away] AFTER this message applies.
// kind: how the delivery layer treats it —
//   'headline' → push notification + stream moment
//   'moment'   → stream event line, no push
//   'ticker'   → ambient commentary on the stream only
export const FEED = [
  { t: 0, kind: 'moment', icon: '🏟', score: [0, 0],
    text: 'Teams in the tunnel. Floodlights on in Dallas.',
    tx: tx(1, 0, 0, 1, 'players_on_the_pitch') },
  { t: 4, kind: 'headline', icon: '🟢', score: [0, 0],
    title: 'Kick-off', text: 'We are underway — Brazil v France, quarter-final.',
    tx: tx(2, 4, 1, 2, 'kickoff') },
  { t: 12, kind: 'ticker', score: [0, 0],
    text: 'France pressing high, Brazil playing out of the back.',
    tx: tx(3, 12, 6, 2, 'attack_possession', { Participant: 2 }) },
  { t: 18, kind: 'moment', icon: '💨', score: [0, 0],
    text: 'Mbappé cuts inside — shot flashes wide.',
    tx: tx(4, 18, 8, 2, 'shot', { Participant: 2, Data: { Outcome: 'OffTarget' } }) },
  { t: 25, kind: 'headline', icon: '⚽', score: [1, 0],
    title: 'GOAL — Brazil', text: 'Vini Jr finishes low at the near post. 1–0.',
    tx: tx(5, 25, 12, 2, 'goal', {
      Participant: 1, Confirmed: true,
      Score: { Participant1: { H1: { Goals: 1 }, Total: { Goals: 1 } }, Participant2: {} },
      Stats: { 1: 1, 1001: 1 },
    }) },
  { t: 33, kind: 'ticker', score: [1, 0],
    text: 'Stadium is bouncing. France restart, tempo rising.',
    tx: tx(6, 33, 17, 2, 'danger_possession', { Participant: 2 }) },
  { t: 40, kind: 'headline', icon: '🟨', score: [1, 0],
    title: 'Yellow card — France', text: 'Tchouaméni booked for a late tackle on Vini Jr.',
    tx: tx(7, 40, 23, 2, 'yellow_card', { Participant: 2, Stats: { 1: 1, 1001: 1, 4: 1, 1004: 1 } }) },
  { t: 48, kind: 'ticker', score: [1, 0],
    text: 'Free kick France, edge of the box. Dangerous territory.',
    tx: tx(8, 48, 26, 2, 'free_kick', { Participant: 2, Data: { FreeKickType: 'Danger' } }) },
  { t: 55, kind: 'moment', icon: '🧤', score: [1, 0],
    text: 'Rodrygo forces a save — Maignan tips over.',
    tx: tx(9, 55, 28, 2, 'shot', { Participant: 1, Data: { Outcome: 'OnTarget' } }) },
  { t: 62, kind: 'ticker', score: [1, 0],
    text: 'Hydration break in the Dallas heat.',
    tx: tx(10, 62, 31, 2, 'comment', { Data: { Text: 'Water-drinking' } }) },
  { t: 70, kind: 'headline', icon: '⚽', score: [1, 1],
    title: 'GOAL — France', text: 'Mbappé equalises — clipped over Alisson from a through ball. 1–1.',
    tx: tx(11, 70, 34, 2, 'goal', {
      Participant: 2, Confirmed: true,
      Score: { Participant1: { H1: { Goals: 1 }, Total: { Goals: 1 } }, Participant2: { H1: { Goals: 1 }, Total: { Goals: 1 } } },
      Stats: { 1: 1, 1001: 1, 2: 1, 1002: 1, 4: 1, 1004: 1 },
    }) },
  { t: 78, kind: 'ticker', score: [1, 1],
    text: 'Game stretched now. Both benches up.',
    tx: tx(12, 78, 39, 2, 'possession') },
  { t: 85, kind: 'headline', icon: '⏸', score: [1, 1],
    title: 'Half-time', text: 'Brazil 1–1 France at the break.',
    tx: tx(13, 85, 45, 3, 'halftime_finalised') },
  { t: 95, kind: 'headline', icon: '🟢', score: [1, 1],
    title: 'Second half', text: 'Back underway in Dallas.',
    tx: tx(14, 95, 46, 4, 'kickoff') },
  { t: 104, kind: 'ticker', score: [1, 1],
    text: 'France with the first spell of pressure after the restart.',
    tx: tx(15, 104, 50, 4, 'attack_possession', { Participant: 2 }) },
  { t: 112, kind: 'moment', icon: '🌳', score: [1, 1],
    text: 'Griezmann rattles the bar from 20 yards.',
    tx: tx(16, 112, 55, 4, 'shot', { Participant: 2, Data: { Outcome: 'Woodwork' } }) },
  { t: 122, kind: 'headline', icon: '📺', score: [1, 1],
    title: 'VAR check', text: 'Possible goal Brazil — checking offside on Rodrygo…',
    tx: tx(17, 122, 58, 4, 'var', { Participant: 1, Data: { Checking: 'Goal' } }) },
  { t: 132, kind: 'headline', icon: '⚽', score: [2, 1],
    title: 'GOAL CONFIRMED — Brazil', text: 'VAR says onside. Rodrygo makes it 2–1.',
    tx: tx(18, 132, 58, 4, 'goal', {
      Participant: 1, Confirmed: true,
      Score: { Participant1: { H1: { Goals: 1 }, H2: { Goals: 1 }, Total: { Goals: 2 } }, Participant2: { H1: { Goals: 1 }, Total: { Goals: 1 } } },
      Stats: { 1: 2, 1001: 1, 3001: 1, 2: 1, 1002: 1, 4: 1, 1004: 1 },
    }) },
  { t: 142, kind: 'ticker', score: [2, 1],
    text: 'France chasing. Camavinga on for Rabiot.',
    tx: tx(19, 142, 64, 4, 'substitution', { Participant: 2 }) },
  { t: 150, kind: 'moment', icon: '🧤', score: [2, 1],
    text: 'Alisson saves from Mbappé at the near post.',
    tx: tx(20, 150, 70, 4, 'shot', { Participant: 2, Data: { Outcome: 'OnTarget' } }) },
  { t: 160, kind: 'headline', icon: '⚽', score: [3, 1],
    title: 'GOAL — Brazil', text: 'Endrick on the counter — slid under Maignan. 3–1.',
    tx: tx(21, 160, 76, 4, 'goal', {
      Participant: 1, Confirmed: true,
      Score: { Participant1: { H1: { Goals: 1 }, H2: { Goals: 2 }, Total: { Goals: 3 } }, Participant2: { H1: { Goals: 1 }, Total: { Goals: 1 } } },
      Stats: { 1: 3, 1001: 1, 3001: 2, 2: 1, 1002: 1, 4: 1, 1004: 1 },
    }) },
  { t: 170, kind: 'ticker', score: [3, 1],
    text: 'Brazil seeing it out. Olé from the far end.',
    tx: tx(22, 170, 83, 4, 'safe_possession', { Participant: 1 }) },
  { t: 178, kind: 'moment', icon: '💨', score: [3, 1],
    text: 'Kolo Muani header — just over.',
    tx: tx(23, 178, 89, 4, 'shot', { Participant: 2, Data: { Outcome: 'OffTarget' } }) },
  { t: 190, kind: 'headline', icon: '🏁', score: [3, 1],
    title: 'Full-time', text: 'Brazil 3–1 France. Brazil into the semi-finals.',
    tx: tx(24, 190, 94, 5, 'status') },
];

// Scripted group-chat traffic from remote friends. Each message is stamped
// with the MATCH-CLOCK moment its author was watching when they sent it —
// the core SpoilerShield primitive. `from` keys into PERSONAS.
export const CHAT_SCRIPT = [
  { stamp: 2,   from: 'tio',     text: 'ok ok ok here we go 🇧🇷' },
  { stamp: 6,   from: 'camille', text: 'allez les bleus!! nervous already' },
  { stamp: 20,  from: 'tio',     text: 'mbappé is terrifying man' },
  { stamp: 26,  from: 'tio',     text: 'GOOOOOOOL VINI JR 🇧🇷🇧🇷🇧🇷' },
  { stamp: 27,  from: 'camille', text: 'noooo our defence is asleep' },
  { stamp: 42,  from: 'camille', text: 'that yellow was soft btw' },
  { stamp: 56,  from: 'tio',     text: 'maignan keeping france alive rn' },
  { stamp: 71,  from: 'camille', text: 'MBAPPÉÉÉÉ 🇫🇷🇫🇷 WHAT A FINISH' },
  { stamp: 72,  from: 'tio',     text: 'ok that was class, no complaints' },
  { stamp: 86,  from: 'camille', text: 'halftime. i need a drink' },
  { stamp: 123, from: 'tio',     text: 'VAR… i cannot breathe' },
  { stamp: 133, from: 'tio',     text: 'CONFIRMED!!! RODRYGO!!! 2-1 🎉' },
  { stamp: 134, from: 'camille', text: 'this VAR wait took years off my life' },
  { stamp: 161, from: 'tio',     text: 'ENDRICK. GAME OVER. SEMIS 😤' },
  { stamp: 180, from: 'camille', text: 'proud of the run anyway 🥲' },
  { stamp: 191, from: 'tio',     text: 'SEMIFINAL BABYYYY' },
];

export const PERSONAS = {
  tio:     { name: 'Tio Zé',   emoji: '🧉', side: 'remote' },
  camille: { name: 'Camille',  emoji: '🥐', side: 'remote' },
  maya:    { name: 'Maya',     emoji: '🏟', side: 'A' },
  sam:     { name: 'Sam',      emoji: '🛋', side: 'B' },
};

// Auto-pilot script: what Maya (viewer A) does during the guided demo,
// stamped against HER stream clock. Sam's one-tap calibration is triggered
// by the auto-pilot when HIS stream shows the first goal.
export const AUTOPILOT_A = [
  { stamp: 28,  type: 'chat',     text: 'IM AT THE STADIUM AND I AM LOSING IT ⚽🔥' },
  { stamp: 29,  type: 'reaction', emoji: '🔥' },
  { stamp: 73,  type: 'chat',     text: 'you could hear the french fans from space just now' },
  { stamp: 135, type: 'reaction', emoji: '😱' },
  { stamp: 136, type: 'chat',     text: 'the VAR screen moment in the stadium is pure theatre' },
  { stamp: 162, type: 'reaction', emoji: '🎉' },
  { stamp: 163, type: 'chat',     text: 'SEMIS!!! road trip anyone' },
];
